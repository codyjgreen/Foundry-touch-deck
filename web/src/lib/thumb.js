/** Route remote art through the relay's thumbnail cache at the size actually displayed. */
export function thumb(src, size) {
  if (!src || !size || !/^https?:/i.test(src) || /\.(webm|mp4|gif)(\?|$)/i.test(src)) return src;
  const px = Math.round(size * Math.min(window.devicePixelRatio || 1, 3));
  return `/img?w=${px}&u=${encodeURIComponent(src)}`;
}

