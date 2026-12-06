// Touch Sketch: stroke geometry (module side), the deck's view math, and the sketch actions against a fake scene.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cleanPoints, cleanColor, simplify, strokeToDrawing, hits, strokeToWalls, swipePoints, GeomError } from "../module/scripts/sketch-geom.js";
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
const made = { Drawing: new Map(), Wall: new Map() };
let n = 0;
const coll = (m) => ({ get: (id) => m.get(id), get contents() { return [...m.values()]; } });
const scene = {
  id: "s1", name: "Crypt", drawings: coll(made.Drawing), walls: coll(made.Wall), thumb: "t.webp",
  async createEmbeddedDocuments(type, list) { return list.map((d) => { const doc = { id: `${type[0]}${++n}`, ...d }; made[type].set(doc.id, doc); return doc; }); },
  async deleteEmbeddedDocuments(type, ids) { for (const id of ids) made[type].delete(id); },
};
before(async () => {
  globalThis.canvas = { scene, dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000 } }, grid: { size: 100 }, tokens: { placeables: [] }, level: { id: "L1", background: { src: "maps/crypt.webp" } } };
  globalThis.CONST = { WALL_DOOR_TYPES: { NONE: 0, DOOR: 1, SECRET: 2 } };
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
