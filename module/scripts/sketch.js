// Touch Sketch: draw on the deck, see it on the table. Strokes become native Foundry Drawings
// (flagged as sketches, so undo/erase/clear only ever touch what the deck drew); a sketched line can
// become walls or a door for improvised rooms. The laser stroke deletes itself after a few seconds.
import { ActionError, sceneOrThrow } from "./errors.js";
import { absUrl } from "./compat.js";
import { MODULE_ID } from "./constants.js";
import { GeomError, cleanPoints, cleanColor, strokeToDrawing, strokeToWalls, hits, swipePoints } from "./sketch-geom.js";

const LASER_MS = 2500;
const UNDO_MAX = 30;
// Last sketch actions on this GM client, newest last: { sceneId, type: "Drawing" | "Wall", ids }.
const history = [];
// Bumped whenever something the Sketch tab shows changes on the viewed scene; decks reload on a new value.
let rev = 0;
export const sketchRev = () => rev;
export const bumpSketch = () => ++rev;

const geom = (fn) => { try { return fn(); } catch (e) { throw e instanceof GeomError ? new ActionError("BAD_PARAMS", e.message) : e; } };
const flags = () => ({ [MODULE_ID]: { sketch: true } });
export const isSketch = (d) => d.flags?.[MODULE_ID]?.sketch === true;
const levelIds = () => (canvas?.level?.id ? [canvas.level.id] : []);
const remember = (scene, type, ids) => {
  if (!ids.length) return;
  history.push({ sceneId: scene.id, type, ids });
  if (history.length > UNDO_MAX) history.shift();
};
const sketchesOn = (scene) => (scene.drawings?.contents ?? [...(scene.drawings ?? [])]).filter(isSketch);

/** The viewed level's background (v14 keeps it on the Level), else the scene's own, else its thumbnail. */
function backgroundOf(scene) {
  const lvl = canvas?.level ?? scene.initialLevel ?? scene.firstLevel;
  return lvl?.background?.src || scene.background?.src || scene.thumb || null;
}

const TOOLS = {
  pen: { alpha: 1, widthX: 1 },
  marker: { alpha: 0.4, widthX: 3 },
  laser: { alpha: 0.9, widthX: 1 },
};

export const SKETCH_ACTIONS = {
  /** What the deck needs to draw on: the map picture, where it sits on the canvas, and the tokens. */
  "sketch.map": () => {
    const scene = sceneOrThrow();
    const d = canvas.dimensions ?? {};
    const r = d.sceneRect ?? { x: 0, y: 0, width: d.width ?? 1, height: d.height ?? 1 };
    return {
      sceneId: scene.id, name: scene.navName || scene.name,
      src: absUrl(backgroundOf(scene)),
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      gridSize: canvas.grid?.size ?? 100,
      tokens: (canvas.tokens?.placeables ?? []).slice(0, 300).map((t) => ({
        id: t.id, name: t.name, img: absUrl(t.document.texture?.src ?? t.actor?.img),
        x: Math.round(t.center.x), y: Math.round(t.center.y), size: Math.round(t.w ?? canvas.grid?.size ?? 100),
        hidden: !!t.document.hidden,
      })),
      // The deck's own strokes, absolute scene coordinates, so the deck shows what's already drawn.
      strokes: sketchesOn(scene).slice(-300).map((d) => ({
        id: d.id, color: d.strokeColor?.css ?? String(d.strokeColor ?? "#ffffff"), width: d.strokeWidth, alpha: d.strokeAlpha,
        points: (d.shape?.points ?? []).map((v, i) => v + (i % 2 ? d.y : d.x)),
      })),
      // Walls the deck made, so the GM can see the improvised room they sketched.
      walls: (scene.walls?.contents ?? [...(scene.walls ?? [])]).filter(isSketch).slice(-400).map((w) => ({ id: w.id, c: [...w.c], door: w.door ?? 0 })),
      sketches: sketchesOn(scene).length,
      canUndo: history.some((h) => h.sceneId === scene.id && h.ids.some((id) => (h.type === "Wall" ? scene.walls : scene.drawings)?.get(id))),
    };
  },

  /** Draw one stroke. `tool`: pen | marker | laser (laser fades away for everyone). */
  "sketch.stroke": async ({ points, color, width = 6, tool = "pen" }) => {
    const scene = sceneOrThrow();
    const t = TOOLS[tool];
    if (!t) throw new ActionError("BAD_PARAMS", "tool must be pen, marker or laser");
    const data = geom(() => strokeToDrawing(cleanPoints(points), { color: cleanColor(color), width: Number(width) * t.widthX, alpha: t.alpha }));
    const [doc] = await scene.createEmbeddedDocuments("Drawing", [{ ...data, levels: levelIds(), flags: flags() }]);
    if (tool === "laser") {
      setTimeout(() => { if (scene.drawings.get(doc.id)) scene.deleteEmbeddedDocuments("Drawing", [doc.id]).catch(() => {}); }, LASER_MS);
      return { id: doc.id, temp: true };
    }
    remember(scene, "Drawing", [doc.id]);
    return { id: doc.id };
  },

  /**
   * Remove the deck's sketches the eraser touches: a circle at (x, y), or a whole swipe (`points`,
   * flat [x, y, …]) so a quick swipe across a line still catches it.
   */
  "sketch.erase": async ({ x, y, radius = 20, points }) => {
    const scene = sceneOrThrow();
    const pr = Number(radius);
    if (!Number.isFinite(pr) || pr <= 0 || pr > 2000) throw new ActionError("BAD_PARAMS", "radius must be a number");
    let path;
    if (points != null) path = swipePoints(geom(() => cleanPoints(points)), pr);
    else {
      path = [Number(x), Number(y)];
      if (!path.every(Number.isFinite)) throw new ActionError("BAD_PARAMS", "x and y must be numbers");
    }
    const touched = (d) => { for (let i = 0; i + 1 < path.length; i += 2) if (hits(d, path[i], path[i + 1], pr)) return true; return false; };
    const ids = sketchesOn(scene).filter(touched).map((d) => d.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Drawing", ids);
    return { removed: ids.length };
  },

  /** Undo the last sketch stroke or wall line drawn from the deck on this scene. */
  "sketch.undo": async () => {
    const scene = sceneOrThrow();
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (h.sceneId !== scene.id) continue;
      history.splice(i, 1);
      const coll = h.type === "Wall" ? scene.walls : scene.drawings;
      const ids = h.ids.filter((id) => coll.get(id));
      if (!ids.length) continue; // already gone (erased or deleted in Foundry): undo the one before
      await scene.deleteEmbeddedDocuments(h.type, ids);
      return { undone: h.type === "Wall" ? "walls" : "stroke", removed: ids.length };
    }
    return { undone: null, removed: 0 };
  },

  /** Wipe every sketch on the viewed scene (walls made from sketches stay). */
  "sketch.clear": async () => {
    const scene = sceneOrThrow();
    const ids = sketchesOn(scene).map((d) => d.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Drawing", ids);
    for (let i = history.length - 1; i >= 0; i--) if (history[i].sceneId === scene.id && history[i].type === "Drawing") history.splice(i, 1);
    return { removed: ids.length };
  },

  /** Turn a sketched line into walls (`kind`: wall | door | secret). */
  "sketch.walls": async ({ points, kind = "wall" }) => {
    const scene = sceneOrThrow();
    const door = { wall: CONST.WALL_DOOR_TYPES.NONE, door: CONST.WALL_DOOR_TYPES.DOOR, secret: CONST.WALL_DOOR_TYPES.SECRET }[kind];
    if (door === undefined) throw new ActionError("BAD_PARAMS", "kind must be wall, door or secret");
    const coords = geom(() => strokeToWalls(cleanPoints(points), canvas.grid?.size ?? 100));
    if (!coords.length) throw new ActionError("BAD_PARAMS", "Draw a longer line to make a wall");
    const docs = await scene.createEmbeddedDocuments("Wall", coords.map((c) => ({ c, door, levels: levelIds(), flags: flags() })));
    remember(scene, "Wall", docs.map((d) => d.id));
    return { walls: docs.length };
  },
};
