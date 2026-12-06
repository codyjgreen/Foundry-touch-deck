// The arithmetic behind the image viewer (components/ImageViewer.jsx): where a picture sits and how
// big it is drawn. Pure functions, so they are unit-tested (test/zoom.test.mjs).
//
// A view is { scale, x, y }: the picture is drawn at `scale` times its real size with its top-left
// corner at (x, y), measured from the top-left corner of the stage. `img` and `stage` are { w, h }.

/** How far in you can go: four screen pixels per picture pixel. */
export const MAX_SCALE = 4;

const clampNum = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const usable = (img, stage) => img?.w > 0 && img?.h > 0 && stage?.w > 0 && stage?.h > 0;

/** The scale at which the whole picture fits the stage. A small picture is never blown up to fit. */
export function fitScale(img, stage) {
  if (!usable(img, stage)) return 1;
  return Math.min(1, stage.w / img.w, stage.h / img.h);
}

/** The smallest and largest scale allowed for this picture on this stage. */
export function scaleLimits(img, stage) {
  const min = fitScale(img, stage);
  return { min, max: Math.max(MAX_SCALE, min) };
}

/**
 * Bring a view back inside the rules: the scale within its limits, and the picture either centred
 * (on an axis where it is smaller than the stage) or covering the stage edge to edge.
 */
export function clampView(view, img, stage) {
  if (!usable(img, stage)) return { scale: 1, x: 0, y: 0 };
  const { min, max } = scaleLimits(img, stage);
  const scale = clampNum(Number.isFinite(view.scale) ? view.scale : min, min, max);
  const axis = (pos, size, room) => (size <= room ? (room - size) / 2 : clampNum(Number.isFinite(pos) ? pos : 0, room - size, 0));
  return { scale, x: axis(view.x, img.w * scale, stage.w), y: axis(view.y, img.h * scale, stage.h) };
}

/** The whole picture, centred. */
export function fitView(img, stage) {
  return clampView({ scale: fitScale(img, stage), x: 0, y: 0 }, img, stage);
}

/** True when the view shows the whole picture (as after Fit). */
export function isFit(view, img, stage) {
  return Math.abs(view.scale - fitScale(img, stage)) < 1e-3;
}

/** Change the scale to `scale`, keeping the part of the picture under `point` (stage coordinates) where it is. */
export function zoomTo(view, scale, point, img, stage) {
  if (!usable(img, stage)) return clampView(view, img, stage);
  const { min, max } = scaleLimits(img, stage);
  const next = clampNum(scale, min, max);
  const px = (point.x - view.x) / view.scale, py = (point.y - view.y) / view.scale; // the picture pixel under the pointer
  return clampView({ scale: next, x: point.x - px * next, y: point.y - py * next }, img, stage);
}

/** Multiply the scale by `factor` around `point` (wheel, + and − keys, the buttons). */
export function zoomBy(view, factor, point, img, stage) {
  return zoomTo(view, view.scale * factor, point, img, stage);
}

/** Slide the picture by (dx, dy) screen pixels. */
export function panBy(view, dx, dy, img, stage) {
  return clampView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, img, stage);
}

/**
 * Double-click or double-tap: from the fitted view go to real size around `point`; from anywhere else
 * go back to the fitted view. A picture that already fits at real size goes to double size instead.
 */
export function toggleView(view, point, img, stage) {
  if (!isFit(view, img, stage)) return fitView(img, stage);
  const fit = fitScale(img, stage);
  return zoomTo(view, fit < 1 ? 1 : 2, point, img, stage);
}

/**
 * Two fingers: `from` is the view when the second finger landed, with the fingers `startDist` apart
 * around `startMid`; now they are `dist` apart around `mid`. The picture point that was between the
 * fingers stays between them.
 */
export function pinchView(from, startMid, startDist, mid, dist, img, stage) {
  if (!usable(img, stage) || !(startDist > 0)) return clampView(from, img, stage);
  const { min, max } = scaleLimits(img, stage);
  const scale = clampNum(from.scale * (dist / startDist), min, max);
  const px = (startMid.x - from.x) / from.scale, py = (startMid.y - from.y) / from.scale;
  return clampView({ scale, x: mid.x - px * scale, y: mid.y - py * scale }, img, stage);
}

/** How much one wheel event zooms. Trackpad pinches arrive as small ctrl+wheel steps, a mouse wheel as big ones. */
export function wheelFactor(e) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1; // lines, pages, pixels
  const d = clampNum(e.deltaY * unit, -240, 240);
  return Math.exp(-d * (e.ctrlKey ? 0.01 : 0.002));
}
