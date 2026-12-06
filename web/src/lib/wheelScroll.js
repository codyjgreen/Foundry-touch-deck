// Sideways strips (page tabs, the hotbar) scroll under a finger, but a mouse wheel only turns up and
// down, so tabs past the edge could not be reached with a mouse. Here the wheel moves such a strip
// sideways while the pointer is over it. Strips are the elements with class "no-scrollbar" (also behind
// a breakpoint, as in "sm:max-lg:no-scrollbar") that scroll sideways at the current size.

/**
 * How far (px) a wheel event should move a strip sideways; 0 means "leave the event alone" (the
 * page scrolls as usual). `e`: the wheel event's deltaX, deltaY, deltaMode, shiftKey, ctrlKey.
 * `strip`: scrollLeft, scrollWidth, clientWidth, and scrollsY when it also scrolls up and down.
 */
export function wheelToSideways(e, strip) {
  if (e.ctrlKey || e.shiftKey) return 0; // ctrl+wheel zooms the page; shift+wheel is already sideways
  if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return 0; // a sideways swipe on a trackpad works by itself
  if (strip.scrollsY) return 0;
  const max = strip.scrollWidth - strip.clientWidth;
  if (!(max > 1)) return 0; // everything fits: nothing to reach
  const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? strip.clientWidth : 1; // lines, pages, pixels
  const next = Math.min(max, Math.max(0, strip.scrollLeft + e.deltaY * unit));
  return next - strip.scrollLeft; // 0 at either end, so the page takes over there
}

export function startWheelScroll() {
  document.addEventListener("wheel", (e) => {
    const el = e.target?.closest?.('[class*="no-scrollbar"]');
    if (!el) return;
    const css = getComputedStyle(el);
    if (!/auto|scroll/.test(css.overflowX)) return;
    const dx = wheelToSideways(e, {
      scrollLeft: el.scrollLeft, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
      scrollsY: el.scrollHeight - el.clientHeight > 1 && /auto|scroll/.test(css.overflowY),
    });
    if (!dx) return;
    e.preventDefault();
    el.scrollLeft += dx;
  }, { passive: false });
}
