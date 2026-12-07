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
  if (d.shape?.type === "r" || d.shape?.type === "e") {
    const x0 = d.x ?? 0, y0 = d.y ?? 0, w = d.shape.width ?? 0, h = d.shape.height ?? 0;
    return x >= x0 - radius && x <= x0 + w + radius && y >= y0 - radius && y <= y0 + h + radius;
  }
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
export function strokeToWalls(points, gridSize = 100, { snap = false } = {}) {
  const pts = simplify(points, Math.max(4, gridSize / 4));
  let walls = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const c = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]].map(Math.round);
    if (c[0] === c[2] && c[1] === c[3]) continue;
    walls.push(c);
  }
  if (snap) walls = snapWalls(walls, gridSize / 2);
  if (walls.length > MAX_WALLS) throw new GeomError(`that line would make more than ${MAX_WALLS} walls`);
  return walls;
}

// ---- snapping, rooms and doors -----------------------------------------------------------------

/** Round a point to the nearest multiple of `step` (Foundry's square grid starts at 0, 0). */
export const snapPoint = (x, y, step) => (step > 0 ? [Math.round(x / step) * step, Math.round(y / step) * step] : [Math.round(x), Math.round(y)]);

/** Snap wall ends to `step`, dropping walls that shrink to nothing and exact repeats. */
export function snapWalls(walls, step) {
  const seen = new Set();
  const out = [];
  for (const w of walls) {
    const c = [...snapPoint(w[0], w[1], step), ...snapPoint(w[2], w[3], step)];
    if (c[0] === c[2] && c[1] === c[3]) continue;
    const key = c.join(","), back = [c[2], c[3], c[0], c[1]].join(",");
    if (seen.has(key) || seen.has(back)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

/** Four walls around the rectangle between two corners (snapped to `step`). Throws if it's too small. */
export function roomWalls(x0, y0, x1, y1, step = 0, minSize = 10) {
  const [ax, ay] = snapPoint(Math.min(x0, x1), Math.min(y0, y1), step);
  const [bx, by] = snapPoint(Math.max(x0, x1), Math.max(y0, y1), step);
  if (bx - ax < minSize || by - ay < minSize) throw new GeomError("Drag out a bigger room");
  return [[ax, ay, bx, ay], [bx, ay, bx, by], [bx, by, ax, by], [ax, by, ax, ay]];
}

/** Distance from a point to a wall, and how far along it (0..1) the closest point is. */
export function nearWall(c, x, y) {
  const dx = c[2] - c[0], dy = c[3] - c[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((x - c[0]) * dx + (y - c[1]) * dy) / len2)) : 0;
  return { dist: Math.hypot(c[0] + t * dx - x, c[1] + t * dy - y), t };
}

/**
 * Cut a door `doorLen` long out of wall `c` around the tapped point. → { door, rest: [walls] }.
 * A wall not much longer than the door becomes the door entirely.
 */
export function splitForDoor(c, x, y, doorLen) {
  const len = Math.hypot(c[2] - c[0], c[3] - c[1]);
  if (len <= doorLen * 1.25) return { door: c.slice(), rest: [] };
  const at = nearWall(c, x, y).t * len;
  const a = Math.max(0, Math.min(len - doorLen, at - doorLen / 2));
  const b = a + doorLen;
  const pt = (d) => [Math.round(c[0] + ((c[2] - c[0]) * d) / len), Math.round(c[1] + ((c[3] - c[1]) * d) / len)];
  const [p1, p2] = [pt(a), pt(b)];
  const rest = [];
  if (a > 1) rest.push([c[0], c[1], ...p1]);
  if (len - b > 1) rest.push([...p2, c[2], c[3]]);
  return { door: [...p1, ...p2], rest };
}

// ---- spell areas -------------------------------------------------------------------------------

export const AREA_KINDS = ["circle", "cone", "line"];
const deg = (r) => ((((r * 180) / Math.PI) % 360) + 360) % 360;

/**
 * The size and direction of a spell area dragged from (x, y) to (tx, ty), in whole grid steps
 * (5 ft on a 5 ft grid). `grid` = { size (px), distance (units per square) }.
 * → { kind, x, y, units, radius (px), rotation (degrees, 0 = right), length?, width? }
 */
export function areaFromDrag(kind, x, y, tx, ty, grid, { lineWidthUnits } = {}) {
  if (!AREA_KINDS.includes(kind)) throw new GeomError("kind must be circle, cone or line");
  const size = grid?.size > 0 ? grid.size : 100, dist = grid?.distance > 0 ? grid.distance : 5;
  const perUnit = size / dist;
  const raw = Math.hypot(tx - x, ty - y) / perUnit;
  const units = Math.max(dist, Math.round(raw / dist) * dist);
  const radius = units * perUnit;
  const rotation = Math.round(deg(Math.atan2(ty - y, tx - x)));
  const out = { kind, x: Math.round(x), y: Math.round(y), units, radius, rotation };
  if (kind === "line") { out.length = radius; out.width = (lineWidthUnits ?? dist) * perUnit; }
  return out;
}

/** Is (px, py) inside a spell area (within `pad` px)? `a` as from areaFromDrag (cone has `angle`). */
export function inArea(a, px, py, pad = 0) {
  const dx = px - a.x, dy = py - a.y;
  const d = Math.hypot(dx, dy);
  if (a.kind === "circle") return d <= a.radius + pad;
  const r = (a.rotation * Math.PI) / 180;
  const along = dx * Math.cos(r) + dy * Math.sin(r);
  const across = -dx * Math.sin(r) + dy * Math.cos(r);
  if (a.kind === "line") return along >= -pad && along <= a.length + pad && Math.abs(across) <= a.width / 2 + pad;
  if (d <= pad) return true;
  if (d > a.radius + pad) return false;
  const half = ((a.angle ?? 53.13) / 2) * (Math.PI / 180);
  return Math.abs(Math.atan2(across, along)) <= half + Math.asin(Math.min(1, pad / Math.max(d, 1)));
}

/**
 * The squares a trap covers, in scene pixels and grid cells, kept on the map (`rect`, the scene's own area
 * without its padding). A tap at (px, py) takes the preset's size around that square; a drag to `to` covers
 * the squares between the corners.
 */
export function trapBox(px, py, to, size, g, rect) {
  const r = rect ?? { x: -Infinity, y: -Infinity, width: Infinity, height: Infinity };
  if (px < r.x || py < r.y || px > r.x + r.width || py > r.y + r.height) throw new GeomError("Tap on the map to place a trap");
  // The whole squares inside the map.
  const lo = { x: Math.ceil(r.x / g) * g, y: Math.ceil(r.y / g) * g };
  const hi = { x: Math.floor((r.x + r.width) / g) * g, y: Math.floor((r.y + r.height) / g) * g };
  const fit = (a, b, l, h) => [Math.max(l, a), Math.min(h, b)];
  let x0, y0, x1, y1;
  if (to) {
    [x0, x1] = fit(Math.floor(Math.min(px, to[0]) / g) * g, Math.ceil(Math.max(px, to[0]) / g) * g, lo.x, hi.x);
    [y0, y1] = fit(Math.floor(Math.min(py, to[1]) / g) * g, Math.ceil(Math.max(py, to[1]) / g) * g, lo.y, hi.y);
    x1 = Math.max(x1, x0 + g); y1 = Math.max(y1, y0 + g);
  } else {
    const w = Math.max(1, size.w ?? 1) * g, h = Math.max(1, size.h ?? 1) * g;
    // Slide it in from the edge (a trap bigger than the map starts at its corner).
    x0 = Math.max(lo.x, Math.min(hi.x - w, (Math.floor(px / g) - Math.floor((w / g - 1) / 2)) * g));
    y0 = Math.max(lo.y, Math.min(hi.y - h, (Math.floor(py / g) - Math.floor((h / g - 1) / 2)) * g));
    x1 = x0 + w; y1 = y0 + h;
  }
  return { x: x0, y: y0, w: Math.min(40, Math.round((x1 - x0) / g)), h: Math.min(40, Math.round((y1 - y0) / g)) };
}
