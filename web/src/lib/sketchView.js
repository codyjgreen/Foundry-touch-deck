// Touch Sketch view math: fitting the scene into the panel, zoom/pan, and screen <-> scene coordinates.
// Pure functions so they can be tested without a browser.

/** Scale and offset that fit the scene rect inside a w×h panel, then apply zoom (about the panel centre) and pan. */
export function viewTransform(rect, w, h, zoom = 1, panX = 0, panY = 0) {
  const fit = Math.min(w / rect.width, h / rect.height);
  const scale = fit * zoom;
  const ox = (w - rect.width * scale) / 2 + panX;
  const oy = (h - rect.height * scale) / 2 + panY;
  return { scale, ox, oy };
}

/** Panel (CSS px) -> scene coordinates. */
export const toScene = (t, rect, px, py) => ({ x: (px - t.ox) / t.scale + rect.x, y: (py - t.oy) / t.scale + rect.y });
/** Scene -> panel (CSS px). */
export const toPanel = (t, rect, x, y) => ({ x: (x - rect.x) * t.scale + t.ox, y: (y - rect.y) * t.scale + t.oy });

export const clampZoom = (z) => Math.max(1, Math.min(8, z));

/**
 * New zoom and pan after a pinch: keep the scene point under the old pinch centre under the new one.
 * `a` = {zoom, panX, panY} before; c0/c1 = pinch centres; d0/d1 = finger distances.
 */
export function pinch(a, rect, w, h, c0, c1, d0, d1) {
  const zoom = clampZoom(a.zoom * (d0 > 0 ? d1 / d0 : 1));
  const before = viewTransform(rect, w, h, a.zoom, a.panX, a.panY);
  const s = toScene(before, rect, c0.x, c0.y);
  const after = viewTransform(rect, w, h, zoom, 0, 0);
  const p = toPanel(after, rect, s.x, s.y);
  return { zoom, panX: c1.x - p.x, panY: c1.y - p.y };
}

/** Add a point to a stroke unless it's closer than `minGap` scene px to the last one. */
export function addPoint(points, x, y, minGap) {
  const n = points.length;
  if (n >= 2 && Math.hypot(x - points[n - 2], y - points[n - 1]) < minGap) return false;
  points.push(Math.round(x), Math.round(y));
  return true;
}
