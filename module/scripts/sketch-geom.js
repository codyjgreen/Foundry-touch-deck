// Touch Sketch geometry: pure helpers (no Foundry globals) so they can be unit-tested.
// Points are flat arrays [x0, y0, x1, y1, …] in scene pixels.

export const MAX_NUMBERS = 4000; // 2000 points per stroke
export const MAX_WALLS = 200;
const COLOR = /^#[0-9a-f]{6}$/i;

export class GeomError extends Error {}

/** Validate and round a stroke's points. Throws GeomError on bad input. */
export function cleanPoints(points) {
  if (!Array.isArray(points) || points.length < 2 || points.length % 2) throw new GeomError("points must be a flat [x, y, …] list");
  if (points.length > MAX_NUMBERS) throw new GeomError(`a stroke can have at most ${MAX_NUMBERS / 2} points`);
  const out = points.map((n) => Math.round(Number(n)));
  if (out.some((n) => !Number.isFinite(n))) throw new GeomError("points must be numbers");
  return out;
}

export function cleanColor(c, fallback = "#ff4444") {
  if (c == null || c === "") return fallback;
  if (!COLOR.test(String(c))) throw new GeomError("color must look like #rrggbb");
  return String(c).toLowerCase();
}

const segDist2 = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return x * x + y * y;
};

/** Ramer–Douglas–Peucker on a flat point list; keeps the first and last points. */
export function simplify(points, tolerance = 2) {
  const n = points.length / 2;
  if (n <= 2 || tolerance <= 0) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const tol2 = tolerance * tolerance;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bestD = tol2;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(points[2 * i], points[2 * i + 1], points[2 * a], points[2 * a + 1], points[2 * b], points[2 * b + 1]);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[2 * i], points[2 * i + 1]);
  return out;
}

/**
 * Drawing document data (without flags) for a freehand stroke: positioned at the stroke's top-left,
 * with points relative to it. A single tap becomes a short dot.
 */
export function strokeToDrawing(points, { color, width, alpha = 1 }) {
  let pts = points.length === 2 ? [points[0], points[1], points[0] + 1, points[1] + 1] : points;
  pts = simplify(pts, 1.5);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]);
    minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1]);
  }
  return {
    x: minX, y: minY,
    shape: { type: "p", width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY), points: pts.map((v, i) => v - (i % 2 ? minY : minX)) },
    strokeWidth: Math.max(1, Math.min(64, Math.round(width))),
    strokeColor: color, strokeAlpha: Math.max(0.05, Math.min(1, alpha)),
    fillType: 0, bezierFactor: 0.3,
  };
}

/** Does an eraser circle at (x, y) touch this drawing's stroke? `d` has x, y, shape.points, strokeWidth. */
export function hits(d, x, y, radius) {
  const p = d.shape?.points ?? [];
  const r = radius + (d.strokeWidth ?? 0) / 2;
  const r2 = r * r;
  const ox = d.x ?? 0, oy = d.y ?? 0;
  if (p.length === 2) return (p[0] + ox - x) ** 2 + (p[1] + oy - y) ** 2 <= r2;
  for (let i = 0; i + 3 < p.length; i += 2) {
    if (segDist2(x, y, p[i] + ox, p[i + 1] + oy, p[i + 2] + ox, p[i + 3] + oy) <= r2) return true;
  }
  return false;
}

/**
 * Points along an eraser swipe, no further apart than `step`, so a fast swipe can't jump over a thin line.
 * Returns a flat [x, y, …] list (at most `max` points).
 */
export function swipePoints(points, step, max = 400) {
  const out = points.slice(0, 2);
  for (let i = 2; i + 1 < points.length; i += 2) {
    const [ax, ay, bx, by] = [points[i - 2], points[i - 1], points[i], points[i + 1]];
    const n = Math.min(50, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, step)));
    for (let k = 1; k <= n; k++) out.push(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
    if (out.length / 2 >= max) break;
  }
  return out.slice(0, max * 2);
}

/** Wall coordinates [x0, y0, x1, y1] along a sketched line, straightened to about a quarter of a grid square. */
export function strokeToWalls(points, gridSize = 100) {
  const pts = simplify(points, Math.max(4, gridSize / 4));
  const walls = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const c = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]].map(Math.round);
    if (c[0] === c[2] && c[1] === c[3]) continue;
    walls.push(c);
  }
  if (walls.length > MAX_WALLS) throw new GeomError(`that line would make more than ${MAX_WALLS} walls`);
  return walls;
}
