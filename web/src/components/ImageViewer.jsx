// Full-screen image viewer: a journal map or handout at its real size, to zoom and pan.
// Mouse: wheel zooms around the pointer, drag pans, double-click swaps "fit" and real size.
// Touch: pinch zooms, one finger pans, double-tap swaps. Keys: + − 0 1, arrows, Esc.
// Open one from anywhere with openImage({ src, alt }); <ImageViewerHost /> (in app.jsx) draws it.
import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { signal } from "@preact/signals";
import { X, ZoomIn, ZoomOut, Maximize, Loader2, ExternalLink } from "lucide-preact";
import { fitView, clampView, isFit, zoomBy, zoomTo, panBy, toggleView, pinchView, wheelFactor, scaleLimits } from "../lib/zoom.js";

const viewing = signal(null);

/** Show `src` (the full-size address, not a thumbnail) in the viewer. Focus returns to what was focused. */
export function openImage({ src, alt = "" }) {
  if (!src) return;
  viewing.value = { src, alt, opener: document.activeElement };
}

export function ImageViewerHost() {
  const v = viewing.value;
  if (!v) return null;
  return <ImageViewer key={v.src} src={v.src} alt={v.alt} opener={v.opener} onClose={() => { viewing.value = null; }} />;
}

const STEP = 1.4; // one press of + or −
const NUDGE = 96; // one press of an arrow key, in screen pixels
const TOOL = "press inline-flex items-center justify-center gap-1.5 rounded border border-rule-strong bg-leaf-2 text-ink min-h-11 min-w-11 px-2.5 text-sm font-semibold disabled:opacity-40";

function ImageViewer({ src, alt, opener, onClose }) {
  const root = useRef(null);
  const stageRef = useRef(null);
  const [img, setImg] = useState(null); // { w, h } once the picture has loaded
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [smooth, setSmooth] = useState(false); // glide to the new view (buttons, keys, double-tap), never while dragging
  const [dragging, setDragging] = useState(false);
  // The newest values, for event handlers that outlive a render.
  const live = useRef({ view, img: null, stage: { w: 0, h: 0 } });
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef(null);

  const show = (next, glide = false) => { live.current.view = next; setView(next); setSmooth(glide); };
  const centre = () => ({ x: live.current.stage.w / 2, y: live.current.stage.h / 2 });
  const ready = () => !!live.current.img;
  const zoom = (factor, point = centre()) => ready() && show(zoomBy(live.current.view, factor, point, live.current.img, live.current.stage), true);
  const fit = () => ready() && show(fitView(live.current.img, live.current.stage), true);
  const actual = () => ready() && show(zoomTo(live.current.view, 1, centre(), live.current.img, live.current.stage), true);

  // Keep the stage size current; a fitted picture stays fitted when the window changes.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => {
      const L = live.current;
      const wasFit = !L.img || !L.stage.w || isFit(L.view, L.img, L.stage);
      L.stage = { w: el.clientWidth, h: el.clientHeight };
      if (L.img) show(wasFit ? fitView(L.img, L.stage) : clampView(L.view, L.img, L.stage));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A dialog: focus comes in, Tab stays in, and closing gives the focus back.
  useEffect(() => {
    root.current?.querySelector("[data-viewer-close]")?.focus({ preventScroll: true });
    const key = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; // the browser's own shortcuts (Ctrl and + zooms the page)
      // Nothing behind the viewer (deck shortcuts, a drawer's Esc) may react while it is open.
      e.stopPropagation();
      const L = live.current;
      const pan = (dx, dy) => { e.preventDefault(); if (L.img) show(panBy(L.view, dx, dy, L.img, L.stage), true); };
      switch (e.key) {
        case "Escape": e.preventDefault(); onClose(); break;
        case "+": case "=": e.preventDefault(); zoom(STEP); break;
        case "-": case "_": e.preventDefault(); zoom(1 / STEP); break;
        case "0": e.preventDefault(); fit(); break;
        case "1": e.preventDefault(); actual(); break;
        case "ArrowLeft": pan(NUDGE, 0); break;
        case "ArrowRight": pan(-NUDGE, 0); break;
        case "ArrowUp": pan(0, NUDGE); break;
        case "ArrowDown": pan(0, -NUDGE); break;
        case "Tab": {
          const stops = [...(root.current?.querySelectorAll("button:not([disabled]), a[href]") ?? [])].filter((x) => x.getClientRects().length > 0);
          if (!stops.length) break;
          const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
          if (!root.current.contains(at) || (!e.shiftKey && at === last)) { e.preventDefault(); first.focus(); }
          else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
          break;
        }
        default:
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      if (opener?.isConnected && opener !== document.body) opener.focus?.({ preventScroll: true });
    };
  }, []);

  // Wheel and trackpad: zoom around the pointer. (Not passive: the page behind must not scroll or zoom.)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const wheel = (e) => {
      e.preventDefault();
      const L = live.current;
      if (!L.img) return;
      const r = el.getBoundingClientRect();
      show(zoomBy(L.view, wheelFactor(e), { x: e.clientX - r.left, y: e.clientY - r.top }, L.img, L.stage));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const at = (e) => { const r = stageRef.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const twoFingers = () => {
    const [a, b] = [...pointers.current.values()];
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const down = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!ready()) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = at(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) gesture.current = { kind: "pan", from: live.current.view, start: p, moved: false, t: Date.now() };
    else if (pointers.current.size === 2) gesture.current = { kind: "pinch", from: live.current.view, ...twoFingers() };
    setDragging(true);
  };
  const move = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = at(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current, L = live.current;
    if (!g || !L.img) return;
    if (g.kind === "pan" && pointers.current.size === 1) {
      const dx = p.x - g.start.x, dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) < 5) return; // a tap that wobbled
      g.moved = true;
      show(clampView({ scale: g.from.scale, x: g.from.x + dx, y: g.from.y + dy }, L.img, L.stage));
    } else if (g.kind === "pinch" && pointers.current.size >= 2) {
      const now = twoFingers();
      show(pinchView(g.from, g.mid, g.dist, now.mid, now.dist, L.img, L.stage));
    }
  };
  const up = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = at(e);
    pointers.current.delete(e.pointerId);
    const g = gesture.current, L = live.current;
    if (pointers.current.size === 1) {
      // One finger of a pinch lifted: the other carries on panning from here.
      const [rest] = [...pointers.current.values()];
      gesture.current = { kind: "pan", from: L.view, start: rest, moved: true, t: 0 };
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (e.type === "pointercancel" || !g || g.kind !== "pan" || g.moved || Date.now() - g.t > 350) { lastTap.current = null; return; }
    // A tap. Two close together (double-click, double-tap) swap fit and real size around that spot.
    const prev = lastTap.current;
    if (prev && Date.now() - prev.t < 350 && Math.hypot(p.x - prev.x, p.y - prev.y) < 32) {
      lastTap.current = null;
      if (L.img) show(toggleView(L.view, p, L.img, L.stage), true);
    } else lastTap.current = { ...p, t: Date.now() };
  };

  const loaded = (e) => {
    const el = e.currentTarget;
    const size = { w: el.naturalWidth || 300, h: el.naturalHeight || 150 };
    live.current.img = size;
    setImg(size);
    show(fitView(size, live.current.stage));
  };

  const limits = img ? scaleLimits(img, live.current.stage) : null;
  const fitted = img ? isFit(view, img, live.current.stage) : true;
  const canPan = img && (img.w * view.scale > live.current.stage.w + 1 || img.h * view.scale > live.current.stage.h + 1);
  const title = alt || "Image";

  // At the end of <body>, above drawers: an image inside a drawer's text opens over that drawer.
  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label={`${title}, full size`} aria-describedby="ftd-viewer-help"
      class="fixed inset-0 z-50 flex flex-col bg-ground text-ink">
      <div class="flex items-center gap-3 pl-4 pr-2 min-h-14 bg-ox text-ox-ink safe-top safe-px-3">
        <h2 class="cap text-xl flex-1 truncate">{title}</h2>
        <button type="button" data-viewer-close onClick={onClose} class="press inline-flex items-center gap-1.5 rounded min-h-11 px-3 font-semibold text-ox-ink hover:bg-black/15" aria-label="Close">
          <X size={20} aria-hidden="true" /> Close
        </button>
      </div>
      <p id="ftd-viewer-help" class="sr-only">
        Zoom with the mouse wheel, a pinch, or the plus and minus keys. Drag or use the arrow keys to move around.
        Double-click or double-tap to swap between the whole picture and its real size. 0 fits the picture, 1 shows real size, Escape closes.
      </p>
      <div ref={stageRef} class={`relative flex-1 min-h-0 overflow-hidden select-none ${!img ? "" : dragging && canPan ? "cursor-grabbing" : canPan ? "cursor-grab" : "cursor-zoom-in"}`}
        style={{ touchAction: "none" }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {!failed && (
          <img src={src} alt={alt} draggable={false} decoding="async" onLoad={loaded} onError={() => setFailed(true)}
            class={`absolute top-0 left-0 max-w-none pointer-events-none ${img ? "" : "opacity-0"} ${smooth && !dragging ? "transition-transform duration-150 ease-out motion-reduce:transition-none" : ""}`}
            style={{ transformOrigin: "0 0", transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`, ...(img ? { width: `${img.w}px`, height: `${img.h}px` } : null) }} />
        )}
        {!img && !failed && (
          <p class="absolute inset-0 grid place-items-center text-ink-2" role="status">
            <span class="inline-flex items-center gap-2"><Loader2 size={18} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Loading the full-size picture…</span>
          </p>
        )}
        {failed && (
          <div class="absolute inset-0 grid place-items-center p-6 text-center">
            <div class="max-w-md">
              <p class="font-semibold mb-1">This picture couldn't be loaded here.</p>
              <p class="text-ink-2 mb-3">This screen may not be able to reach the Foundry server that holds it.</p>
              <a href={src} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 min-h-11 underline text-ox-hi font-semibold">Open the picture in a new tab<ExternalLink size={15} aria-hidden="true" /></a>
            </div>
          </div>
        )}
      </div>
      {!failed && (
        <div class="absolute left-1/2 -translate-x-1/2 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center gap-1.5 p-1.5 rounded border border-rule-strong bg-leaf shadow-[var(--shadow)]" role="group" aria-label="Zoom">
          <button type="button" class={TOOL} disabled={!img || view.scale <= limits.min + 1e-3} onClick={() => zoom(1 / STEP)} aria-label="Zoom out" title="Zoom out (−)"><ZoomOut size={18} aria-hidden="true" /></button>
          <span class="num text-base w-14 text-center" aria-live="off" aria-label={img ? `Zoom ${Math.round(view.scale * 100)} percent` : "Loading"}>{img ? `${Math.round(view.scale * 100)}%` : "…"}</span>
          <button type="button" class={TOOL} disabled={!img || view.scale >= limits.max - 1e-3} onClick={() => zoom(STEP)} aria-label="Zoom in" title="Zoom in (+)"><ZoomIn size={18} aria-hidden="true" /></button>
          <button type="button" class={TOOL} disabled={!img || fitted} onClick={fit} title="Show the whole picture (0)"><Maximize size={16} aria-hidden="true" />Fit</button>
          <button type="button" class={TOOL} disabled={!img || Math.abs(view.scale - 1) < 1e-3} onClick={actual} title="Real size (1)">100%</button>
        </div>
      )}
    </div>,
    document.body,
  );
}
