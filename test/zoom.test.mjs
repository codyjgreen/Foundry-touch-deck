// The image viewer's arithmetic (web/src/lib/zoom.js), the wheel-to-sideways rule for tab strips
// (web/src/lib/wheelScroll.js) and finding the full-size picture behind a thumbnail address.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitScale, scaleLimits, clampView, fitView, isFit, zoomTo, zoomBy, panBy, toggleView, pinchView, wheelFactor, MAX_SCALE } from "../web/src/lib/zoom.js";
import { wheelToSideways } from "../web/src/lib/wheelScroll.js";
import { originalSrc } from "../web/src/lib/thumb.js";

const map = { w: 4000, h: 3000 }; // a big labelled map
const stage = { w: 1000, h: 600 };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ""} expected ${b}, got ${a}`);
/** Which picture pixel is under a point of the stage. */
const under = (v, p) => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale });

test("fit shows the whole picture, centred, and never enlarges a small one", () => {
  near(fitScale(map, stage), 0.2);
  const v = fitView(map, stage);
  near(v.scale, 0.2); near(v.x, 100, "centred across:"); near(v.y, 0);
  assert.ok(isFit(v, map, stage));
  const icon = { w: 200, h: 100 };
  near(fitScale(icon, stage), 1);
  assert.deepEqual(fitView(icon, stage), { scale: 1, x: 400, y: 250 });
  assert.deepEqual(scaleLimits(map, stage), { min: 0.2, max: MAX_SCALE });
});

test("before the picture or the stage has a size, nothing is NaN", () => {
  assert.deepEqual(clampView({ scale: 3, x: 5, y: 5 }, { w: 0, h: 0 }, stage), { scale: 1, x: 0, y: 0 });
  assert.deepEqual(fitView(map, { w: 0, h: 0 }), { scale: 1, x: 0, y: 0 });
  assert.equal(fitScale(null, stage), 1);
});

test("zooming keeps the spot under the pointer where it is", () => {
  const start = fitView(map, stage);
  const p = { x: 700, y: 200 };
  const before = under(start, p);
  const v = zoomBy(start, 2.5, p, map, stage);
  near(v.scale, 0.5);
  const after = under(v, p);
  near(after.x, before.x, "x under the pointer:"); near(after.y, before.y, "y under the pointer:");
  const back = zoomTo(v, 1, p, map, stage);
  near(under(back, p).x, before.x); near(under(back, p).y, before.y);
});

test("zoom stops at the fitted size and at the maximum", () => {
  const start = fitView(map, stage);
  near(zoomBy(start, 0.1, { x: 0, y: 0 }, map, stage).scale, 0.2, "can't go smaller than fit:");
  near(zoomBy(start, 1000, { x: 500, y: 300 }, map, stage).scale, MAX_SCALE);
  assert.deepEqual(zoomBy(start, 0.5, { x: 10, y: 10 }, map, stage), start, "zooming out at fit changes nothing");
});

test("panning can't pull the picture's edge into the stage, and a smaller axis stays centred", () => {
  const v = zoomTo(fitView(map, stage), 1, { x: 500, y: 300 }, map, stage);
  assert.deepEqual(panBy(v, 99999, 99999, map, stage), { scale: 1, x: 0, y: 0 }, "top-left corner");
  assert.deepEqual(panBy(v, -99999, -99999, map, stage), { scale: 1, x: 1000 - 4000, y: 600 - 3000 }, "bottom-right corner");
  const moved = panBy(v, -120, 40, map, stage);
  near(moved.x, v.x - 120); near(moved.y, v.y + 40);
  // A wide strip: taller stage than picture, so it only moves sideways.
  const strip = { w: 3000, h: 200 };
  const s = panBy(zoomTo(fitView(strip, stage), 1, { x: 0, y: 0 }, strip, stage), -50, 500, strip, stage);
  near(s.y, 200, "kept centred up and down:"); near(s.x, -50);
});

test("double-click swaps fit and real size; a small picture goes to double size", () => {
  const start = fitView(map, stage);
  const p = { x: 300, y: 450 };
  const real = toggleView(start, p, map, stage);
  near(real.scale, 1);
  near(under(real, p).x, under(start, p).x, "real size around the click:");
  assert.deepEqual(toggleView(real, p, map, stage), start, "and back to fit");
  assert.deepEqual(toggleView(zoomBy(start, 1.3, p, map, stage), p, map, stage), start, "from anywhere in between: back to fit");
  const icon = { w: 200, h: 100 };
  near(toggleView(fitView(icon, stage), { x: 500, y: 300 }, icon, stage).scale, 2);
});

test("a pinch scales by how far the fingers moved apart and follows their midpoint", () => {
  const from = zoomTo(fitView(map, stage), 0.5, { x: 500, y: 300 }, map, stage);
  const startMid = { x: 400, y: 300 };
  const held = under(from, startMid);
  const v = pinchView(from, startMid, 100, { x: 450, y: 320 }, 200, map, stage);
  near(v.scale, 1);
  near(under(v, { x: 450, y: 320 }).x, held.x, "the spot between the fingers stays there:");
  near(under(v, { x: 450, y: 320 }).y, held.y);
  near(pinchView(from, startMid, 100, startMid, 1, map, stage).scale, 0.2, "pinched shut: fit, not smaller");
  assert.deepEqual(pinchView(from, startMid, 0, startMid, 50, map, stage), from, "fingers on the same spot: no jump");
});

test("wheel steps: up zooms in, down zooms out, a trackpad pinch (ctrl) is finer per pixel but one notch is bounded", () => {
  assert.ok(wheelFactor({ deltaY: -100, deltaMode: 0 }) > 1);
  assert.ok(wheelFactor({ deltaY: 100, deltaMode: 0 }) < 1);
  near(wheelFactor({ deltaY: -100, deltaMode: 0 }) * wheelFactor({ deltaY: 100, deltaMode: 0 }), 1, "in then out returns:");
  assert.ok(wheelFactor({ deltaY: -3, deltaMode: 1 }) > wheelFactor({ deltaY: -3, deltaMode: 0 }), "lines count for more than pixels");
  assert.ok(wheelFactor({ deltaY: -5, deltaMode: 0, ctrlKey: true }) > wheelFactor({ deltaY: -5, deltaMode: 0 }));
  assert.ok(wheelFactor({ deltaY: -100000, deltaMode: 0 }) < 2, "a runaway wheel can't jump to the maximum");
});

test("the wheel moves an overflowing strip sideways and hands over to the page at either end", () => {
  const strip = { scrollLeft: 0, scrollWidth: 900, clientWidth: 400 };
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0 }, strip), 100);
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 3, deltaMode: 1 }, strip), 96, "lines");
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0 }, { ...strip, scrollLeft: 450 }), 50, "stops at the end");
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0 }, { ...strip, scrollLeft: 500 }), 0, "at the end the page scrolls");
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: -100, deltaMode: 0 }, strip), 0, "at the start too");
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: -100, deltaMode: 0 }, { ...strip, scrollLeft: 30 }), -30);
});

test("the wheel leaves alone: strips that fit, sideways swipes, shift or ctrl, and lists that scroll down", () => {
  const strip = { scrollLeft: 0, scrollWidth: 900, clientWidth: 400 };
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0 }, { scrollLeft: 0, scrollWidth: 400, clientWidth: 400 }), 0);
  assert.equal(wheelToSideways({ deltaX: 80, deltaY: 10, deltaMode: 0 }, strip), 0);
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0, shiftKey: true }, strip), 0);
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: true }, strip), 0);
  assert.equal(wheelToSideways({ deltaX: 0, deltaY: 100, deltaMode: 0 }, { ...strip, scrollsY: true }), 0);
});

test("the full-size address is recovered from a thumbnail address", () => {
  const real = "https://foundry.example.com/worlds/x/maps/cave map.webp?v=2&a=b";
  assert.equal(originalSrc(`/img?w=1800&u=${encodeURIComponent(real)}`), real);
  assert.equal(originalSrc(real), real, "not a thumbnail: unchanged");
  assert.equal(originalSrc("maps/cave.webp"), "maps/cave.webp");
  assert.equal(originalSrc("/img?w=96"), "/img?w=96", "no address inside: unchanged");
  assert.equal(originalSrc(""), "");
  assert.equal(originalSrc(null), null);
});
