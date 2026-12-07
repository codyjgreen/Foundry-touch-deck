// Touch Sketch: stroke geometry (module side), the deck's view math, and the sketch actions against a fake scene.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cleanPoints, cleanColor, simplify, strokeToDrawing, hits, strokeToWalls, swipePoints, GeomError, snapWalls, roomWalls, splitForDoor, areaFromDrag, inArea } from "../module/scripts/sketch-geom.js";
import { viewTransform, toScene, toPanel, pinch, addPoint } from "../web/src/lib/sketchView.js";

test("points are checked and rounded", () => {
  assert.deepEqual(cleanPoints([1.4, 2.6, 10, 20]), [1, 3, 10, 20]);
  assert.throws(() => cleanPoints([1, 2, 3]), GeomError);
  assert.throws(() => cleanPoints([1, "x"]), GeomError);
  assert.throws(() => cleanPoints(new Array(4002).fill(1)), GeomError);
  assert.equal(cleanColor("#AbCdEf"), "#abcdef");
  assert.equal(cleanColor(undefined), "#ff4444");
  assert.throws(() => cleanColor("red"), GeomError);
});

test("simplify drops points on a straight line but keeps corners", () => {
  assert.deepEqual(simplify([0, 0, 5, 0, 10, 0, 10, 5, 10, 10], 1), [0, 0, 10, 0, 10, 10]);
});

test("a stroke becomes a polygon Drawing placed at its top-left with relative points", () => {
  const d = strokeToDrawing([100, 200, 150, 260, 300, 210], { color: "#ff0000", width: 8 });
  assert.equal(d.x, 100); assert.equal(d.y, 200);
  assert.deepEqual(d.shape, { type: "p", width: 200, height: 60, points: [0, 0, 50, 60, 200, 10] });
  assert.equal(d.strokeWidth, 8); assert.equal(d.strokeColor, "#ff0000"); assert.equal(d.fillType, 0);
  const dot = strokeToDrawing([5, 5], { color: "#ffffff", width: 4 });
  assert.equal(dot.shape.points.length, 4, "a tap becomes a tiny line, not an empty shape");
});

test("the eraser hits a stroke near its line, not far from it", () => {
  const d = { x: 100, y: 100, strokeWidth: 8, shape: { points: [0, 0, 100, 0] } };
  assert.ok(hits(d, 150, 110, 10));
  assert.ok(!hits(d, 150, 140, 10));
  assert.ok(!hits(d, 260, 100, 10));
});

test("an eraser swipe is filled in so it can't jump over a line", () => {
  assert.deepEqual(swipePoints([0, 0, 100, 0], 25), [0, 0, 25, 0, 50, 0, 75, 0, 100, 0]);
  assert.ok(swipePoints([0, 0, 1e6, 0, 0, 0], 1, 30).length <= 60, "capped");
});

test("a wobbly line becomes a few straight wall segments", () => {
  const walls = strokeToWalls([0, 0, 50, 3, 100, -2, 150, 1, 200, 0, 200, 100], 100);
  assert.deepEqual(walls, [[0, 0, 200, 0], [200, 0, 200, 100]]);
  assert.throws(() => strokeToWalls(Array.from({ length: 1000 }, (_, i) => (i % 2 ? (i % 4 === 1 ? 0 : 500) : i * 10)), 10), GeomError);
});

test("snapping, rooms and doors", () => {
  assert.deepEqual(strokeToWalls([3, 4, 197, 2], 100, { snap: true }), [[0, 0, 200, 0]], "ends land on the half-grid");
  assert.deepEqual(snapWalls([[0, 0, 10, 0], [0, 0, 100, 0], [100, 0, 0, 0]], 50), [[0, 0, 100, 0]], "tiny and repeated walls go");
  assert.deepEqual(roomWalls(390, 310, 12, 8, 50), [[0, 0, 400, 0], [400, 0, 400, 300], [400, 300, 0, 300], [0, 300, 0, 0]]);
  assert.throws(() => roomWalls(0, 0, 5, 5, 0), GeomError);
  assert.deepEqual(splitForDoor([0, 0, 400, 0], 200, 5, 100), { door: [150, 0, 250, 0], rest: [[0, 0, 150, 0], [250, 0, 400, 0]] });
  assert.deepEqual(splitForDoor([0, 0, 400, 0], 10, 0, 100).rest, [[100, 0, 400, 0]], "a door near the corner stays inside the wall");
  assert.deepEqual(splitForDoor([0, 0, 110, 0], 50, 0, 100), { door: [0, 0, 110, 0], rest: [] }, "a short wall becomes the door");
});

test("spell areas come in whole grid steps and the eraser can find them", () => {
  const g = { size: 100, distance: 5 };
  const c = areaFromDrag("circle", 500, 500, 500 + 390, 500, g);
  assert.equal(c.units, 20); assert.equal(c.radius, 400);
  const cone = { ...areaFromDrag("cone", 0, 0, 0, -310, g), angle: 53.13 };
  assert.equal(cone.units, 15); assert.equal(cone.rotation, 270, "pointing up the screen");
  assert.ok(inArea(cone, 0, -200)); assert.ok(!inArea(cone, 200, -50));
  const line = areaFromDrag("line", 0, 0, 600, 0, g);
  assert.equal(line.length, 600); assert.equal(line.width, 100);
  assert.ok(inArea(line, 300, 40)); assert.ok(!inArea(line, 300, 80));
  assert.equal(areaFromDrag("circle", 0, 0, 1, 0, g).units, 5, "never smaller than one square");
  assert.throws(() => areaFromDrag("square", 0, 0, 1, 1, g), GeomError);
});

test("the map fits the panel, and screen and scene points round-trip", () => {
  const rect = { x: 250, y: 250, width: 2000, height: 1000 };
  const t = viewTransform(rect, 1000, 1000);
  assert.equal(t.scale, 0.5); assert.equal(t.ox, 0); assert.equal(t.oy, 250);
  const s = toScene(t, rect, 500, 500);
  assert.deepEqual(s, { x: 1250, y: 750 });
  assert.deepEqual(toPanel(t, rect, s.x, s.y), { x: 500, y: 500 });
});

test("pinching keeps the point under the fingers in place", () => {
  const rect = { x: 0, y: 0, width: 1000, height: 1000 };
  const v = pinch({ zoom: 1, panX: 0, panY: 0 }, rect, 500, 500, { x: 100, y: 100 }, { x: 100, y: 100 }, 100, 200);
  assert.equal(v.zoom, 2);
  const before = toScene(viewTransform(rect, 500, 500, 1, 0, 0), rect, 100, 100);
  const after = toScene(viewTransform(rect, 500, 500, v.zoom, v.panX, v.panY), rect, 100, 100);
  assert.deepEqual(after, before);
  assert.equal(pinch({ zoom: 1, panX: 0, panY: 0 }, rect, 500, 500, { x: 0, y: 0 }, { x: 0, y: 0 }, 100, 1).zoom, 1, "can't zoom out past the whole map");
});

test("points closer than the gap are skipped", () => {
  const pts = [0, 0];
  assert.equal(addPoint(pts, 1, 1, 3), false);
  assert.equal(addPoint(pts, 5, 0, 3), true);
  assert.deepEqual(pts, [0, 0, 5, 0]);
});

// ---- actions against a tiny fake scene ----------------------------------------------------------
let SKETCH;
const made = { Drawing: new Map(), Wall: new Map(), Region: new Map() };
let n = 0;
const coll = (m) => ({ get: (id) => m.get(id), get contents() { return [...m.values()]; } });
const scene = {
  id: "s1", name: "Crypt", drawings: coll(made.Drawing), walls: coll(made.Wall), regions: coll(made.Region), thumb: "t.webp",
  async createEmbeddedDocuments(type, list) { return list.map((d) => { const { _id, ...rest } = d; const doc = { id: _id ?? `${type[0]}${++n}`, ...rest }; made[type].set(doc.id, doc); return doc; }); },
  async deleteEmbeddedDocuments(type, ids) { for (const id of ids) made[type].delete(id); },
};
before(async () => {
  globalThis.canvas = { scene, dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000 } }, grid: { size: 100, distance: 5, units: "ft" }, tokens: { placeables: [] }, level: { id: "L1", background: { src: "maps/crypt.webp" } } };
  globalThis.CONST = { WALL_DOOR_TYPES: { NONE: 0, DOOR: 1, SECRET: 2 }, REGION_VISIBILITY: { LAYER_UNLOCKED: 4, LAYER: 0, GAMEMASTER: 1, OBSERVER: 3, ALWAYS: 2 } };
  globalThis.game = { settings: { get: (ns, k) => ({ gridTemplates: false, coneTemplateType: "round" })[k] } };
  globalThis.CONFIG = {};
  globalThis.window = { location: { origin: "http://foundry" } };
  globalThis.foundry = { utils: {} };
  ({ SKETCH_ACTIONS: SKETCH } = await import("../module/scripts/sketch.js"));
});

test("strokes, undo, erase and clear only touch the deck's own sketches", async () => {
  made.Drawing.set("mine-not", { id: "mine-not", flags: {}, x: 0, y: 0, shape: { points: [0, 0, 10, 0] }, strokeWidth: 4 }); // a GM's own drawing
  const a = await SKETCH["sketch.stroke"]({ points: [10, 10, 100, 10], color: "#38b6ff", width: 8 });
  const b = await SKETCH["sketch.stroke"]({ points: [10, 500, 100, 500], color: "#38b6ff", width: 8, tool: "marker" });
  assert.equal(made.Drawing.get(b.id).strokeWidth, 24, "marker is wider");
  assert.deepEqual(made.Drawing.get(a.id).levels, ["L1"], "drawn on the viewed level");
  const m = SKETCH["sketch.map"]();
  assert.equal(m.src, "http://foundry/maps/crypt.webp");
  assert.equal(m.strokes.length, 2);
  assert.deepEqual(m.strokes[0].points, [10, 10, 100, 10], "absolute scene coordinates");
  assert.deepEqual(await SKETCH["sketch.undo"](), { undone: "stroke", removed: 1 });
  assert.ok(!made.Drawing.has(b.id));
  assert.deepEqual(await SKETCH["sketch.erase"]({ x: 50, y: 12, radius: 5 }), { removed: 1 });
  const c = await SKETCH["sketch.stroke"]({ points: [400, 300, 400, 400], color: "#ffffff" });
  assert.deepEqual(await SKETCH["sketch.erase"]({ points: [300, 350, 500, 350], radius: 5 }), { removed: 1 }, "a swipe across a line erases it");
  assert.ok(!made.Drawing.has(c.id));
  assert.equal(SKETCH["sketch.map"]().canUndo, false, "nothing left to undo once the eraser took it");
  await SKETCH["sketch.stroke"]({ points: [1, 1, 2, 2], color: "#ffffff" });
  assert.deepEqual(await SKETCH["sketch.clear"](), { removed: 1 });
  assert.ok(made.Drawing.has("mine-not"), "drawings the deck didn't make are never touched");
  await assert.rejects(SKETCH["sketch.stroke"]({ points: [1, 1], tool: "spray" }), { code: "BAD_PARAMS" });
});

test("a sketched line becomes doors, and undo removes the whole line", async () => {
  const r = await SKETCH["sketch.walls"]({ points: [0, 0, 300, 0, 300, 300], kind: "door" });
  assert.equal(r.walls, 2);
  assert.ok([...made.Wall.values()].every((w) => w.door === 1 && w.flags["foundry-touch-deck"].sketch));
  assert.deepEqual(SKETCH["sketch.map"]().walls.map((w) => w.c), [[0, 0, 300, 0], [300, 0, 300, 300]], "the deck sees the walls it made");
  assert.deepEqual(await SKETCH["sketch.undo"](), { undone: "walls", removed: 2 });
  assert.equal(made.Wall.size, 0);
  await assert.rejects(SKETCH["sketch.walls"]({ points: [0, 0, 1, 1], kind: "portcullis" }), { code: "BAD_PARAMS" });
});

test("stamps, GM-only strokes and spell areas", async () => {
  const st = await SKETCH["sketch.stamp"]({ x: 500, y: 500, stamp: 3, color: "#38b6ff" });
  assert.equal(st.label, "3");
  const lab = await SKETCH["sketch.stamp"]({ x: 200, y: 200, stamp: "text", text: "  Ambush!  ", color: "#ffffff", hidden: true });
  assert.equal(made.Drawing.get(lab.id).text, "Ambush!");
  assert.equal(made.Drawing.get(lab.id).hidden, true, "GM-only");
  await assert.rejects(SKETCH["sketch.stamp"]({ x: 1, y: 1, stamp: "text", text: "  " }), { code: "BAD_PARAMS" });
  const hid = await SKETCH["sketch.stroke"]({ points: [700, 700, 800, 700], color: "#ffffff", hidden: true });
  const area = await SKETCH["sketch.area"]({ kind: "cone", x: 100, y: 100, tx: 100, ty: 410, color: "#ff8a00" });
  assert.equal(area.label, "15 ft cone");
  const reg = made.Region.get(area.id);
  assert.equal(reg.shapes[0].type, "cone"); assert.equal(reg.shapes[0].rotation, 90); assert.equal(reg.visibility, 2);
  assert.equal(reg.displayMeasurements, true);
  const m = SKETCH["sketch.map"]();
  assert.equal(m.stamps.length, 2); assert.ok(m.stamps.find((s) => s.text === "3").round);
  assert.equal(m.strokes.find((s) => s.id === hid.id).hidden, true);
  assert.deepEqual(m.areas.map((a) => [a.kind, a.label]), [["cone", "15 ft cone"]]);
  assert.equal(m.gridDistance, 5);
  assert.deepEqual(await SKETCH["sketch.undo"](), { undone: "area", removed: 1 });
  assert.equal(made.Region.size, 0);
  // The eraser takes a stamp, and an area when it crosses the middle.
  assert.equal((await SKETCH["sketch.erase"]({ x: 500, y: 500, radius: 5 })).removed, 1);
  await SKETCH["sketch.area"]({ kind: "circle", x: 900, y: 900, tx: 1300, ty: 900 });
  assert.equal((await SKETCH["sketch.erase"]({ x: 1050, y: 900, radius: 5 })).removed, 0, "scrubbing inside a big circle leaves it");
  assert.equal((await SKETCH["sketch.erase"]({ x: 900, y: 905, radius: 5 })).removed, 1);
  await SKETCH["sketch.area"]({ kind: "line", x: 0, y: 0, tx: 300, ty: 0 });
  assert.ok((await SKETCH["sketch.clear"]()).removed >= 3, "clear takes stamps, strokes and areas");
  assert.equal(made.Region.size, 0);
});

test("a dragged room, a door tapped into it, and undo puts the wall back", async () => {
  for (const id of [...made.Wall.keys()]) made.Wall.delete(id);
  assert.deepEqual(await SKETCH["sketch.room"]({ x0: 10, y0: 10, x1: 395, y1: 290 }), { walls: 4 });
  const top = [...made.Wall.values()].find((w) => w.c.join() === "0,0,400,0");
  assert.ok(top, "snapped to the grid");
  assert.deepEqual(await SKETCH["sketch.door"]({ x: 200, y: 8 }), { door: "door" });
  const walls = [...made.Wall.values()];
  assert.equal(walls.length, 6);
  assert.deepEqual(walls.find((w) => w.door === 1).c, [150, 0, 250, 0]);
  // Tapping the door again turns it back into a wall.
  assert.deepEqual(await SKETCH["sketch.door"]({ x: 200, y: 0 }), { door: null });
  assert.equal([...made.Wall.values()].filter((w) => w.door).length, 0);
  assert.deepEqual(await SKETCH["sketch.undo"](), { undone: "door", removed: 1 });
  assert.equal([...made.Wall.values()].filter((w) => w.door === 1).length, 1, "undo brings the door back");
  assert.deepEqual(await SKETCH["sketch.undo"](), { undone: "door", removed: 3 });
  assert.ok([...made.Wall.values()].some((w) => w.c.join() === "0,0,400,0" && !w.door), "and then the whole wall");
  await assert.rejects(SKETCH["sketch.door"]({ x: 200, y: 150 }), { code: "NOT_FOUND" });
  await assert.rejects(SKETCH["sketch.room"]({ x0: 0, y0: 0, x1: 5, y1: 5 }), { code: "BAD_PARAMS" });
});

// ---- Trapwright traps from the Sketch tab --------------------------------------------------------
test("without Trapwright the map has no traps and placing one says why", async () => {
  globalThis.game.modules = new Map();
  const m = SKETCH["sketch.map"]();
  assert.equal(m.trapwright, false);
  assert.deepEqual(m.traps, []);
  await assert.rejects(SKETCH["sketch.trap"]({ presetId: "original.pit", x: 10, y: 10 }), (e) => e.code === "NOT_AVAILABLE" && /Trapwright/.test(e.message));
});

test("traps: pick from Trapwright's presets, tap or drag to place, shown on the map, undo removes them", async () => {
  const placed = [];
  const presets = [
    { id: "srd.pit", name: "Hidden Pit", pack: "Trapwright", defaultSize: { w: 2, h: 2 }, severity: { setback: [1, 4], dangerous: [5, 10] } },
    { id: "original.alarm-tripwire", name: "Alarm Tripwire", pack: "Trapwright", defaultSize: { w: 1, h: 2 }, severity: { nuisance: [1, 20] } },
    { id: "kit.saw", name: "Saw Blades", pack: "Trapwright Premium", defaultSize: { w: 1, h: 1 }, severity: { deadly: [11, 20] } },
  ];
  const api = {
    listPresets: () => structuredClone(presets),
    async placeTrap(sc, presetId, opts) {
      const p = presets.find((x) => x.id === presetId);
      if (!p) throw new Error(`Unknown trap preset: ${presetId}`);
      placed.push(opts);
      const g = sc === scene ? 100 : 0;
      const [r] = await sc.createEmbeddedDocuments("Region", [{ name: p.name, shapes: [{ type: "rectangle", x: opts.x, y: opts.y, width: opts.w * g, height: opts.h * g }],
        behaviors: [{ type: "trapwright.trap", name: p.name, system: { presetId, level: opts.level, state: "hidden" } }] }]);
      return r;
    },
  };
  globalThis.game.modules = new Map([["trapwright", { active: true, api }]]);
  globalThis.game.users = [{ isGM: false, character: { level: 4 } }, { isGM: false, character: { system: { details: { level: 6 } } } }, { isGM: true, character: null }];

  const list = await SKETCH["sketch.trapPresets"]();
  assert.deepEqual(list.presets.map((p) => p.name), ["Alarm Tripwire", "Hidden Pit", "Saw Blades"], "sorted by name");
  assert.deepEqual(list.presets[1], { id: "srd.pit", name: "Hidden Pit", pack: "Trapwright", w: 2, h: 2, levels: [1, 10] });
  assert.equal(list.partyLevel, 5, "the players' average level");

  // A tap: the preset's own size around the square tapped (odd sizes centre on it; a 2×2 starts there).
  const a = await SKETCH["sketch.trap"]({ presetId: "srd.pit", x: 550, y: 350, level: 5 });
  assert.deepEqual(placed.at(-1), { x: 500, y: 300, w: 2, h: 2, level: 5, levelId: "L1" });
  await SKETCH["sketch.trap"]({ presetId: "kit.saw", x: 250, y: 250 });
  assert.deepEqual(placed.at(-1), { x: 200, y: 200, w: 1, h: 1, level: 5, levelId: "L1" }, "no level: the party's");
  await SKETCH["sketch.undo"]();
  assert.equal(a.name, "Hidden Pit");
  // A drag: corner to corner, out to whole squares, whichever way it was dragged.
  await SKETCH["sketch.trap"]({ presetId: "original.alarm-tripwire", x: 320, y: 790, tx: 110, ty: 610, level: 99 });
  assert.deepEqual(placed.at(-1), { x: 100, y: 600, w: 3, h: 2, level: 20, levelId: "L1" }, "level is kept to 1–20");
  await assert.rejects(SKETCH["sketch.trap"]({ presetId: "nope", x: 1, y: 1 }), (e) => e.code === "BAD_PARAMS");
  // Traps stay on the map (the fake scene is 0–1000 square): a tap by the edge moves in, a drag past it stops there.
  await SKETCH["sketch.trap"]({ presetId: "srd.pit", x: 950, y: 950 });
  assert.deepEqual(placed.at(-1), { x: 800, y: 800, w: 2, h: 2, level: 5, levelId: "L1" });
  await SKETCH["sketch.undo"]();
  await SKETCH["sketch.trap"]({ presetId: "srd.pit", x: 850, y: 850, tx: 1500, ty: -300 });
  assert.deepEqual(placed.at(-1), { x: 800, y: 0, w: 2, h: 9, level: 5, levelId: "L1" });
  await SKETCH["sketch.undo"]();
  await assert.rejects(SKETCH["sketch.trap"]({ presetId: "srd.pit", x: -40, y: 500 }), (e) => e.code === "BAD_PARAMS" && /on the map/.test(e.message));
  await assert.rejects(SKETCH["sketch.trap"]({ presetId: "srd.pit", x: "a", y: 1 }), (e) => e.code === "BAD_PARAMS");

  const m = SKETCH["sketch.map"]();
  assert.equal(m.trapwright, true);
  assert.deepEqual(m.traps.find((t) => t.id === a.id), { id: a.id, name: "Hidden Pit", x: 500, y: 300, w: 200, h: 200, state: "hidden" });
  assert.equal(m.traps.length, 2);

  // Clearing sketches leaves traps alone; undo still takes the last trap away.
  await SKETCH["sketch.clear"]();
  assert.equal(SKETCH["sketch.map"]().traps.length, 2, "clear sketches never removes a trap");
  assert.deepEqual(await SKETCH["sketch.undo"](), { undone: "trap", removed: 1 });
  assert.deepEqual(SKETCH["sketch.map"]().traps.map((t) => t.id), [a.id]);
  await SKETCH["sketch.undo"]();
  assert.equal(SKETCH["sketch.map"]().traps.length, 0);
});
