// Touch Sketch: draw on the deck, see it on the table. Strokes and stamps become native Foundry
// Drawings, spell areas become Regions (v14 merged measured templates into Regions), and sketched
// lines or rooms become Walls, and (with Trapwright) traps are placed as Trapwright regions. Everything is flagged as a sketch, so undo/erase/clear only ever touch
// what the deck made. The laser stroke deletes itself after a few seconds.
import { ActionError, sceneOrThrow } from "./errors.js";
import { absUrl } from "./compat.js";
import { MODULE_ID } from "./constants.js";
import {
  GeomError, cleanPoints, cleanColor, strokeToDrawing, strokeToWalls, hits, swipePoints,
  roomWalls, nearWall, splitForDoor, areaFromDrag, inArea, AREA_KINDS, trapBox,
} from "./sketch-geom.js";

const LASER_MS = 2500;
const UNDO_MAX = 30;
// Last sketch actions on this GM client, newest last:
// { sceneId, type: "Drawing" | "Wall" | "Region", ids, restore?: [wall data to put back], kind?: "trap" }.
const history = [];
// Bumped whenever something the Sketch tab shows changes on the viewed scene; decks reload on a new value.
let rev = 0;
export const sketchRev = () => rev;
export const bumpSketch = () => ++rev;

const geom = (fn) => { try { return fn(); } catch (e) { throw e instanceof GeomError ? new ActionError("BAD_PARAMS", e.message) : e; } };
const flags = (extra = {}) => ({ [MODULE_ID]: { sketch: true, ...extra } });
export const isSketch = (d) => d?.flags?.[MODULE_ID]?.sketch === true;
const levelIds = () => (canvas?.level?.id ? [canvas.level.id] : []);
const remember = (scene, type, ids, restore, kind) => {
  if (!ids.length && !restore?.length) return;
  history.push({ sceneId: scene.id, type, ids, ...(restore?.length ? { restore } : {}), ...(kind ? { kind } : {}) });
  if (history.length > UNDO_MAX) history.shift();
};
const list = (c) => c?.contents ?? [...(c ?? [])];
const collOf = (scene, type) => (type === "Wall" ? scene.walls : type === "Region" ? scene.regions : scene.drawings);
const sketchesOn = (scene) => list(scene.drawings).filter(isSketch);
const areasOn = (scene) => list(scene.regions).filter(isSketch);
const sketchWallsOn = (scene) => list(scene.walls).filter(isSketch);
const num = (v, name) => { const n = Number(v); if (!Number.isFinite(n)) throw new ActionError("BAD_PARAMS", `${name} must be a number`); return n; };
const gridOf = () => ({ size: canvas.grid?.size ?? canvas.dimensions?.size ?? 100, distance: canvas.grid?.distance ?? canvas.dimensions?.distance ?? 5, units: canvas.grid?.units ?? canvas.scene?.grid?.units ?? "ft" });
const setting = (key, fallback) => { try { return game.settings.get("core", key); } catch { return fallback; } };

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

// Stamps: a short text (number, X, !, ?, ★ or a label). Numbers and symbols sit in a filled circle.
const SYMBOLS = { x: "✕", bang: "!", ask: "?", star: "★" };
const STAMP_MAX = 40;
function stampData({ x, y, stamp, text, color, size }) {
  const grid = gridOf().size;
  const label = stamp === "text" ? String(text ?? "").trim().slice(0, STAMP_MAX) : /^\d{1,2}$/.test(String(stamp)) ? String(stamp) : SYMBOLS[stamp];
  if (!label) throw new ActionError("BAD_PARAMS", stamp === "text" ? "Type a label first" : "stamp must be a number, x, bang, ask, star or text");
  const col = geom(() => cleanColor(color));
  const k = Math.max(0.5, Math.min(3, Number(size) || 1));
  if (stamp === "text") {
    const fontSize = Math.round(Math.max(16, Math.min(160, grid * 0.45 * k)));
    const w = Math.round(Math.max(grid, label.length * fontSize * 0.62 + fontSize)), h = Math.round(fontSize * 1.6);
    return {
      x: Math.round(x - w / 2), y: Math.round(y - h / 2), shape: { type: "r", width: w, height: h },
      fillType: 1, fillColor: "#111111", fillAlpha: 0.55, strokeWidth: 0, strokeColor: col, strokeAlpha: 0,
      text: label, fontSize, textColor: col, textAlpha: 1, fontFamily: CONFIG?.defaultFontFamily ?? "Signika",
      _stamp: { label, round: false },
    };
  }
  const d = Math.round(grid * 0.7 * k);
  return {
    x: Math.round(x - d / 2), y: Math.round(y - d / 2), shape: { type: "e", width: d, height: d },
    fillType: 1, fillColor: col, fillAlpha: 0.9, strokeWidth: Math.max(2, Math.round(d / 16)), strokeColor: "#111111", strokeAlpha: 1,
    text: label, fontSize: Math.round(Math.max(12, Math.min(200, d * 0.6))), textColor: col === "#111111" || col === "#ffe14d" || col === "#ffffff" ? "#111111" : "#ffffff", textAlpha: 1,
    fontFamily: CONFIG?.defaultFontFamily ?? "Signika",
    _stamp: { label, round: true },
  };
}

// ---- Trapwright -------------------------------------------------------------------------------
// Traps are Trapwright's own regions, placed through its API so they work exactly like ones placed in
// Foundry. They aren't flagged as sketches: erasing or clearing sketches never removes a trap (undo does).
export const TRAP_TYPE = "trapwright.trap";
const trapApi = () => { const m = game.modules?.get?.("trapwright"); return m?.active && typeof m.api?.placeTrap === "function" ? m.api : null; };
const trapBehavior = (r) => list(r?.behaviors).find((b) => b?.type === TRAP_TYPE);
export const isTrapRegion = (r) => !!trapBehavior(r);
function trapView(r) {
  const s = r.shapes?.[0]; const b = trapBehavior(r);
  if (!s || s.type !== "rectangle" || !b) return null;
  return { id: r.id, name: b.name || r.name, x: s.x, y: s.y, w: s.width, h: s.height, state: b.system?.state ?? "hidden" };
}
/** The players' average character level (any system that keeps it in level or details.level), else 1. */
function partyLevel() {
  const lv = list(game.users).filter((u) => !u.isGM && u.character).map((u) => {
    const a = u.character; const v = a.level ?? a.system?.details?.level?.value ?? a.system?.details?.level;
    return Number(v);
  }).filter((v) => Number.isFinite(v) && v > 0);
  return lv.length ? Math.round(lv.reduce((x, y) => x + y, 0) / lv.length) : 1;
}

/** What the deck draws for one spell-area Region (its first shape). */
function areaView(r) {
  const s = r.shapes?.[0] ?? {};
  const kind = { circle: "circle", cone: "cone", line: "line" }[s.type];
  if (!kind) return null;
  const radius = s.radius ?? s.length ?? 0;
  return {
    id: r.id, kind, x: s.x, y: s.y, radius, rotation: s.rotation ?? 0, angle: s.angle ?? null,
    length: s.length ?? null, width: s.width ?? null,
    color: r.color?.css ?? String(r.color ?? "#ff4444"), hidden: r.visibility === CONST.REGION_VISIBILITY?.GAMEMASTER,
    label: r.flags?.[MODULE_ID]?.label ?? null,
  };
}

export const SKETCH_ACTIONS = {
  /** What the deck needs to draw on: the map picture, where it sits on the canvas, the tokens and the deck's own sketches. */
  "sketch.map": () => {
    const scene = sceneOrThrow();
    const d = canvas.dimensions ?? {};
    const r = d.sceneRect ?? { x: 0, y: 0, width: d.width ?? 1, height: d.height ?? 1 };
    const g = gridOf();
    const drawings = sketchesOn(scene).slice(-400);
    return {
      sceneId: scene.id, name: scene.navName || scene.name,
      src: absUrl(backgroundOf(scene)),
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      gridSize: g.size, gridDistance: g.distance, gridUnits: g.units,
      tokens: (canvas.tokens?.placeables ?? []).slice(0, 300).map((t) => ({
        id: t.id, name: t.name, img: absUrl(t.document.texture?.src ?? t.actor?.img),
        x: Math.round(t.center.x), y: Math.round(t.center.y), size: Math.round(t.w ?? g.size),
        hidden: !!t.document.hidden,
      })),
      // The deck's own strokes, absolute scene coordinates, so the deck shows what's already drawn.
      strokes: drawings.filter((dr) => !dr.text).map((dr) => ({
        id: dr.id, color: dr.strokeColor?.css ?? String(dr.strokeColor ?? "#ffffff"), width: dr.strokeWidth, alpha: dr.strokeAlpha,
        hidden: !!dr.hidden, points: (dr.shape?.points ?? []).map((v, i) => v + (i % 2 ? dr.y : dr.x)),
      })),
      stamps: drawings.filter((dr) => dr.text).map((dr) => ({
        id: dr.id, x: dr.x, y: dr.y, w: dr.shape?.width ?? 0, h: dr.shape?.height ?? 0, text: dr.text,
        round: dr.shape?.type === "e", color: dr.fillColor?.css ?? String(dr.fillColor ?? "#ffffff"),
        textColor: dr.textColor?.css ?? String(dr.textColor ?? "#ffffff"), hidden: !!dr.hidden,
      })),
      areas: areasOn(scene).slice(-100).map(areaView).filter(Boolean),
      // Walls the deck made, so the GM can see the improvised room they sketched.
      walls: sketchWallsOn(scene).slice(-400).map((w) => ({ id: w.id, c: [...w.c], door: w.door ?? 0 })),
      sketches: drawings.length,
      trapwright: !!trapApi(),
      traps: trapApi() ? list(scene.regions).filter(isTrapRegion).slice(-200).map(trapView).filter(Boolean) : [],
      canUndo: history.some((h) => h.sceneId === scene.id && (h.restore?.length || h.ids.some((id) => collOf(scene, h.type)?.get(id)))),
    };
  },

  /** Draw one stroke. `tool`: pen | marker | laser (laser fades away for everyone). `hidden`: only GMs see it. */
  "sketch.stroke": async ({ points, color, width = 6, tool = "pen", hidden = false }) => {
    const scene = sceneOrThrow();
    const t = TOOLS[tool];
    if (!t) throw new ActionError("BAD_PARAMS", "tool must be pen, marker or laser");
    const data = geom(() => strokeToDrawing(cleanPoints(points), { color: cleanColor(color), width: Number(width) * t.widthX, alpha: t.alpha }));
    const [doc] = await scene.createEmbeddedDocuments("Drawing", [{ ...data, hidden: !!hidden, levels: levelIds(), flags: flags() }]);
    if (tool === "laser") {
      setTimeout(() => { if (scene.drawings.get(doc.id)) scene.deleteEmbeddedDocuments("Drawing", [doc.id]).catch(() => {}); }, LASER_MS);
      return { id: doc.id, temp: true };
    }
    remember(scene, "Drawing", [doc.id]);
    return { id: doc.id };
  },

  /** Drop a stamp: a number (1–99), x, bang, ask, star, or `stamp: "text"` with `text`. */
  "sketch.stamp": async ({ x, y, stamp, text, color, size = 1, hidden = false }) => {
    const scene = sceneOrThrow();
    const { _stamp, ...data } = stampData({ x: num(x, "x"), y: num(y, "y"), stamp, text, color, size });
    const [doc] = await scene.createEmbeddedDocuments("Drawing", [{ ...data, hidden: !!hidden, levels: levelIds(), flags: flags({ stamp: _stamp.label }) }]);
    remember(scene, "Drawing", [doc.id]);
    return { id: doc.id, label: _stamp.label };
  },

  /**
   * A spell area dragged from (x, y) to (tx, ty): `kind` circle (radius), cone or line, in whole
   * grid steps. Becomes a Region showing its measurements, like a v14 template.
   */
  "sketch.area": async ({ kind, x, y, tx, ty, color = "#ff4444", hidden = false }) => {
    const scene = sceneOrThrow();
    if (!AREA_KINDS.includes(kind)) throw new ActionError("BAD_PARAMS", "kind must be circle, cone or line");
    const g = gridOf();
    const a = geom(() => areaFromDrag(kind, num(x, "x"), num(y, "y"), num(tx, "tx"), num(ty, "ty"), g));
    const col = geom(() => cleanColor(color));
    const gridBased = setting("gridTemplates", false) === true;
    const shape = kind === "circle" ? { type: "circle", x: a.x, y: a.y, radius: a.radius, gridBased }
      : kind === "cone" ? { type: "cone", x: a.x, y: a.y, radius: a.radius, angle: CONFIG?.MeasuredTemplate?.defaults?.angle ?? 53.13, rotation: a.rotation, curvature: gridBased || setting("coneTemplateType", "round") === "round" ? "round" : "flat", gridBased }
      : { type: "line", x: a.x, y: a.y, length: a.length, width: a.width, rotation: a.rotation, gridBased };
    const label = `${a.units} ${g.units} ${kind}`;
    const [doc] = await scene.createEmbeddedDocuments("Region", [{
      name: `${label[0].toUpperCase()}${label.slice(1)} (sketch)`, color: col, shapes: [shape],
      levels: levelIds(), visibility: hidden ? CONST.REGION_VISIBILITY.GAMEMASTER : CONST.REGION_VISIBILITY.ALWAYS,
      highlightMode: "coverage", displayMeasurements: true, flags: flags({ label }),
    }]);
    remember(scene, "Region", [doc.id]);
    return { id: doc.id, units: a.units, label };
  },

  /**
   * Remove the deck's sketches the eraser touches (strokes, stamps and spell areas): a circle at
   * (x, y), or a whole swipe (`points`, flat [x, y, …]) so a quick swipe across a line still catches it.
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
    const touched = (test) => { for (let i = 0; i + 1 < path.length; i += 2) if (test(path[i], path[i + 1])) return true; return false; };
    const ids = sketchesOn(scene).filter((d) => touched((px, py) => hits(d, px, py, pr))).map((d) => d.id);
    // An area goes only when the eraser crosses its middle or edge, not anywhere inside a big circle.
    const areaIds = areasOn(scene).filter((r) => { const a = areaView(r); return a && touched((px, py) => Math.hypot(px - a.x, py - a.y) <= pr * 2 || (inArea(a, px, py, pr) && !inArea(a, px, py, -pr))); }).map((r) => r.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Drawing", ids);
    if (areaIds.length) await scene.deleteEmbeddedDocuments("Region", areaIds);
    return { removed: ids.length + areaIds.length };
  },

  /** Undo the last thing drawn from the deck on this scene (stroke, stamp, area, wall line, room or door). */
  "sketch.undo": async () => {
    const scene = sceneOrThrow();
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (h.sceneId !== scene.id) continue;
      history.splice(i, 1);
      const ids = h.ids.filter((id) => collOf(scene, h.type)?.get(id));
      if (!ids.length && !h.restore?.length) continue; // already gone (erased or deleted in Foundry): undo the one before
      if (ids.length) await scene.deleteEmbeddedDocuments(h.type, ids);
      if (h.restore?.length) await scene.createEmbeddedDocuments(h.type, h.restore, { keepId: true });
      const undone = h.kind ? h.kind : h.type === "Wall" ? (h.restore ? "door" : "walls") : h.type === "Region" ? "area" : "stroke";
      return { undone, removed: ids.length };
    }
    return { undone: null, removed: 0 };
  },

  /** Wipe every sketch, stamp and spell area on the viewed scene (walls made from sketches stay). */
  "sketch.clear": async () => {
    const scene = sceneOrThrow();
    const ids = sketchesOn(scene).map((d) => d.id);
    const areaIds = areasOn(scene).map((r) => r.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Drawing", ids);
    if (areaIds.length) await scene.deleteEmbeddedDocuments("Region", areaIds);
    for (let i = history.length - 1; i >= 0; i--) if (history[i].sceneId === scene.id && history[i].type !== "Wall" && !history[i].kind) history.splice(i, 1);
    return { removed: ids.length + areaIds.length };
  },

  /** Trapwright's trap presets for the Trap tool, and the party's level to start the level picker at. */
  "sketch.trapPresets": () => {
    const api = trapApi();
    if (!api) throw new ActionError("NOT_AVAILABLE", "Trapwright isn't active in this world");
    const presets = (api.listPresets?.() ?? []).map((p) => {
      const bands = Object.values(p.severity ?? {}).filter(Array.isArray);
      return {
        id: p.id, name: p.name, pack: p.pack ?? "Trapwright", w: p.defaultSize?.w ?? 1, h: p.defaultSize?.h ?? 1,
        levels: bands.length ? [Math.min(...bands.map((b) => b[0])), Math.max(...bands.map((b) => b[1]))] : [1, 20],
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
    return { presets, partyLevel: partyLevel() };
  },

  /**
   * Place a Trapwright trap: a tap at (x, y) gives the preset's own size centred on that square; a drag
   * to (tx, ty) covers the squares between the two corners. `level` is the trap's level (1–20).
   */
  "sketch.trap": async ({ presetId, x, y, tx, ty, level }) => {
    const api = trapApi();
    if (!api) throw new ActionError("NOT_AVAILABLE", "Trapwright isn't active in this world, so there are no traps to place");
    const scene = sceneOrThrow();
    const g = gridOf().size;
    const [px, py] = [num(x, "x"), num(y, "y")];
    const preset = (api.listPresets?.() ?? []).find((p) => p.id === presetId);
    if (!preset) throw new ActionError("BAD_PARAMS", "Pick a trap first");
    const box = geom(() => trapBox(px, py, tx == null || ty == null ? null : [num(tx, "tx"), num(ty, "ty")], preset.defaultSize ?? {}, g, canvas.dimensions?.sceneRect));
    const lv = Math.max(1, Math.min(20, Math.round(Number(level)) || partyLevel()));
    let region;
    try { region = await api.placeTrap(scene, presetId, { ...box, level: lv, levelId: canvas?.level?.id ?? undefined }); }
    catch (e) { throw new ActionError("BAD_PARAMS", e?.message || "Trapwright couldn't place that trap"); }
    remember(scene, "Region", [region.id], null, "trap");
    return { id: region.id, name: preset.name, level: lv, w: box.w, h: box.h };
  },

  /** Turn a sketched line into walls (`kind`: wall | door | secret). `snap` (default on) puts the ends on the grid. */
  "sketch.walls": async ({ points, kind = "wall", snap = true }) => {
    const scene = sceneOrThrow();
    const door = doorType(kind);
    const coords = geom(() => strokeToWalls(cleanPoints(points), gridOf().size, { snap: !!snap }));
    if (!coords.length) throw new ActionError("BAD_PARAMS", "Draw a longer line to make a wall");
    const docs = await scene.createEmbeddedDocuments("Wall", coords.map((c) => ({ c, door, levels: levelIds(), flags: flags() })));
    remember(scene, "Wall", docs.map((d) => d.id));
    return { walls: docs.length };
  },

  /** Four walls around the rectangle dragged from (x0, y0) to (x1, y1), on the grid unless `snap` is false. */
  "sketch.room": async ({ x0, y0, x1, y1, snap = true }) => {
    const scene = sceneOrThrow();
    const g = gridOf().size;
    const coords = geom(() => roomWalls(num(x0, "x0"), num(y0, "y0"), num(x1, "x1"), num(y1, "y1"), snap ? g / 2 : 0, g / 4));
    const docs = await scene.createEmbeddedDocuments("Wall", coords.map((c) => ({ c, door: CONST.WALL_DOOR_TYPES.NONE, levels: levelIds(), flags: flags() })));
    remember(scene, "Wall", docs.map((d) => d.id));
    return { walls: docs.length };
  },

  /**
   * Tap a sketched wall to put a door (one grid square wide) in it at that spot: `kind` door | secret.
   * Tapping a sketched door turns it back into a wall. Only walls the deck made.
   */
  "sketch.door": async ({ x, y, kind = "door", radius }) => {
    const scene = sceneOrThrow();
    const [px, py] = [num(x, "x"), num(y, "y")];
    const g = gridOf().size;
    const reach = Number(radius) > 0 ? Math.min(Number(radius), g) : g / 3;
    let best = null;
    for (const w of sketchWallsOn(scene)) {
      const { dist } = nearWall(w.c, px, py);
      if (dist <= reach && (!best || dist < best.dist)) best = { w, dist };
    }
    if (!best) throw new ActionError("NOT_FOUND", "Tap right on a wall you sketched to put a door in it");
    const w = best.w;
    // Put back under its own id, so earlier undo steps that name this wall still find it.
    const original = { _id: w.id, c: [...w.c], door: w.door ?? 0, ds: w.ds ?? 0, levels: [...(w.levels ?? levelIds())], flags: flags() };
    if ((w.door ?? 0) !== CONST.WALL_DOOR_TYPES.NONE) {
      // Already a door: back to a plain wall.
      await scene.deleteEmbeddedDocuments("Wall", [w.id]);
      const { _id, ...plain } = original;
      const [doc] = await scene.createEmbeddedDocuments("Wall", [{ ...plain, door: CONST.WALL_DOOR_TYPES.NONE, ds: 0 }]);
      remember(scene, "Wall", [doc.id], [original]);
      return { door: null };
    }
    const { door, rest } = splitForDoor(w.c, px, py, g);
    await scene.deleteEmbeddedDocuments("Wall", [w.id]);
    const docs = await scene.createEmbeddedDocuments("Wall", [
      { c: door, door: doorType(kind), levels: original.levels, flags: flags() },
      ...rest.map((c) => ({ c, door: CONST.WALL_DOOR_TYPES.NONE, levels: original.levels, flags: flags() })),
    ]);
    remember(scene, "Wall", docs.map((d) => d.id), [original]);
    return { door: kind };
  },
};

function doorType(kind) {
  const t = { wall: CONST.WALL_DOOR_TYPES.NONE, door: CONST.WALL_DOOR_TYPES.DOOR, secret: CONST.WALL_DOOR_TYPES.SECRET }[kind];
  if (t === undefined) throw new ActionError("BAD_PARAMS", "kind must be wall, door or secret");
  return t;
}
