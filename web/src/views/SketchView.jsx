// Touch Sketch: draw on the map with a finger or pencil and it appears in Foundry for everyone.
// One finger draws with the chosen tool; two fingers pinch to zoom and pan. Strokes are sent when the
// finger lifts (the laser fades away for everyone after a moment); the eraser rubs out as it moves.
import { useState, useEffect, useRef, useCallback } from "preact/hooks";
import { Pencil, Highlighter, MousePointer2, Eraser, BrickWall, Crosshair, Undo2, RefreshCw, Map as MapIcon } from "lucide-preact";
import { state, act } from "../store.js";
import { request } from "../net/socket.js";
import { thumb } from "../lib/thumb.js";
import { Btn, Segmented, Empty } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { viewTransform, toScene, toPanel, pinch, addPoint, clampZoom } from "../lib/sketchView.js";

const I = { size: 18, "aria-hidden": "true" };
const TOOLS = [
  { value: "pen", label: "Pen", icon: Pencil },
  { value: "marker", label: "Marker", icon: Highlighter },
  { value: "laser", label: "Laser", icon: MousePointer2 },
  { value: "erase", label: "Eraser", icon: Eraser },
  { value: "walls", label: "Walls", icon: BrickWall },
  { value: "ping", label: "Ping", icon: Crosshair },
];
const COLORS = ["#ff4444", "#ffb020", "#ffe14d", "#3ddc84", "#38b6ff", "#b388ff", "#ffffff", "#111111"];
const SIZES = [{ value: 4, label: "S" }, { value: 8, label: "M" }, { value: 16, label: "L" }];
const WALL_KINDS = [{ value: "wall", label: "Wall" }, { value: "door", label: "Door" }, { value: "secret", label: "Secret door" }];
// Sketched walls on the deck: plain wall, door, secret door.
const WALL_COLORS = { 0: "#ff8a00", 1: "#3ddc84", 2: "#b388ff" };
const pref = (k, d) => localStorage.getItem(`ftd.sketch.${k}`) ?? d;
const save = (k, v) => localStorage.setItem(`ftd.sketch.${k}`, String(v));

export function SketchView() {
  const s = state.value;
  const [map, setMap] = useState(null);
  const [err, setErr] = useState(null);
  const [tool, setToolRaw] = useState(() => pref("tool", "pen"));
  const [color, setColorRaw] = useState(() => pref("color", COLORS[0]));
  const [size, setSizeRaw] = useState(() => Number(pref("size", 8)));
  const [wallKind, setWallKind] = useState("wall");
  const setTool = (v) => { setToolRaw(v); save("tool", v); };
  const setColor = (v) => { setColorRaw(v); save("color", v); };
  const setSize = (v) => { setSizeRaw(v); save("size", v); };

  const load = useCallback(async () => {
    try { setMap(await request("sketch.map")); setErr(null); }
    catch (e) { setErr(e.code === "UNKNOWN_ACTION" || e.code === "BAD_ACTION" ? "update" : (e.message || "Couldn't load the map")); }
  }, []);
  // Reload when the scene changes, and (gently) when tokens move so the dots stay where they are.
  useEffect(() => { void load(); }, [s.scene?.id]);
  // Foundry bumps sketchRev when drawings, sketched walls or tokens change on this scene.
  useEffect(() => { const t = setTimeout(() => void load(), 150); return () => clearTimeout(t); }, [s.sketchRev, s.tokens]);

  if (!s.scene) return <Empty icon={MapIcon} title="No scene on the canvas">Open a scene in Foundry to sketch on it.</Empty>;
  if (err === "update") return <Empty icon={MapIcon} title="Update the Touch Deck module">Sketching needs the newer Foundry module. Update it in Foundry, then reload.</Empty>;

  return (
    <div class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Sketch tool" class="flex flex-wrap rounded p-0.5 gap-0.5 border border-rule-strong bg-leaf-2">
          {TOOLS.map((t) => {
            const Icon = t.icon; const on = tool === t.value;
            return (
              <button type="button" key={t.value} aria-pressed={on} onClick={() => setTool(t.value)} title={t.label}
                class={`press inline-flex items-center gap-1.5 rounded-[3px] px-3 min-h-11 text-sm font-semibold ${on ? "bg-ink text-leaf" : "text-ink-2"}`}>
                <Icon {...I} /><span class="max-sm:sr-only">{t.label}</span>
              </button>
            );
          })}
        </div>
        <Btn size="sm" disabled={map ? !map.canUndo : true} onClick={async () => { await act("sketch.undo"); void load(); }} title="Undo the last stroke or wall line"><Undo2 {...I} />Undo</Btn>
        <HoldButton tone="red" onConfirm={async () => { await act("sketch.clear", {}, { success: (d) => `Cleared ${d?.removed ?? 0}` }); void load(); }}>Hold: clear sketches</HoldButton>
        <Btn size="sm" onClick={load} title="Reload the map"><RefreshCw {...I} /></Btn>
      </div>
      {(tool === "pen" || tool === "marker" || tool === "laser") && (
        <div class="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Colour" class="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
                class={`press w-11 h-11 rounded-full border-2 ${color === c ? "border-ink ring-2 ring-brass" : "border-rule-strong"}`} style={{ background: c }} />
            ))}
          </div>
          <Segmented label="Line size" value={size} onChange={setSize} options={SIZES} />
        </div>
      )}
      {tool === "walls" && (
        <div class="flex flex-wrap items-center gap-2">
          <Segmented label="Wall type" value={wallKind} onChange={setWallKind} options={WALL_KINDS} />
          <span class="text-sm text-ink-2">Draw a line: it becomes {wallKind === "wall" ? "walls" : wallKind === "door" ? "a door" : "a secret door"} in Foundry, straightened a little.</span>
        </div>
      )}
      {err && <p class="text-sm text-ox" role="alert">{err}</p>}
      <SketchCanvas map={map} tool={tool} color={color} size={size} wallKind={wallKind} onChanged={load} />
      <p class="text-sm text-ink-2">One finger draws. Two fingers pinch to zoom and drag to move around. Sketches are normal Foundry drawings: players see them too.</p>
    </div>
  );
}

function SketchCanvas({ map, tool, color, size, wallKind, onChanged }) {
  const wrap = useRef(null);
  const cv = useRef(null);
  const img = useRef(null);
  const view = useRef({ zoom: 1, panX: 0, panY: 0 });
  const live = useRef(null); // the stroke being drawn: { points, tool, color, width }
  const fingers = useRef(new Map());
  const gesture = useRef(null);
  const lastErase = useRef(0);
  const swipe = useRef(null); // eraser path not yet sent: flat scene [x, y, …]
  const swipeTimer = useRef(null);
  const [, force] = useState(0);
  const pics = useRef(new Map()); // token picture src -> Image (null while loading or if it failed)
  const pic = (src) => {
    if (!src) return null;
    if (!pics.current.has(src)) {
      pics.current.set(src, null);
      const im = new Image();
      im.onload = () => { pics.current.set(src, im); force((n) => n + 1); };
      im.src = thumb(src, 128);
    }
    return pics.current.get(src);
  };

  // Load the background through the relay's thumbnail cache.
  useEffect(() => {
    if (!map?.src) { img.current = null; return; }
    const im = new Image();
    im.onload = () => { img.current = im; force((n) => n + 1); };
    im.src = thumb(map.src, 2048);
  }, [map?.src]);
  useEffect(() => { view.current = { zoom: 1, panX: 0, panY: 0 }; }, [map?.sceneId]);

  const size2d = () => { const el = wrap.current; return el ? { w: el.clientWidth, h: el.clientHeight } : { w: 1, h: 1 }; };
  const tf = () => { const { w, h } = size2d(); const v = view.current; return viewTransform(map.rect, w, h, v.zoom, v.panX, v.panY); };

  const draw = useCallback(() => {
    const c = cv.current; if (!c || !map) return;
    const { w, h } = size2d();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const t = tf(); const r = map.rect;
    g.fillStyle = "#1b1a17"; g.fillRect(t.ox, t.oy, r.width * t.scale, r.height * t.scale);
    if (img.current) g.drawImage(img.current, t.ox, t.oy, r.width * t.scale, r.height * t.scale);
    const line = (pts, col, width, alpha) => {
      if (pts.length < 2) return;
      g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = Math.max(1, width * t.scale); g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) { const p = toPanel(t, r, pts[i], pts[i + 1]); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
      if (pts.length === 2) { const p = toPanel(t, r, pts[0], pts[1]); g.lineTo(p.x + 0.1, p.y); }
      g.stroke(); g.globalAlpha = 1;
    };
    for (const st of map.strokes ?? []) line(st.points, st.color, st.width, st.alpha ?? 1);
    for (const wl of map.walls ?? []) line(wl.c, WALL_COLORS[wl.door] ?? WALL_COLORS[0], 4 / t.scale, 1);
    for (const tk of map.tokens ?? []) {
      const p = toPanel(t, r, tk.x, tk.y); const rad = Math.max(6, (tk.size * t.scale) / 2);
      const im = pic(tk.img);
      g.globalAlpha = tk.hidden ? 0.45 : 1;
      g.save();
      g.beginPath(); g.arc(p.x, p.y, rad, 0, Math.PI * 2); g.closePath();
      g.fillStyle = "#f5efe0"; g.fill();
      if (im) { g.clip(); const k = Math.max((rad * 2) / im.width, (rad * 2) / im.height); g.drawImage(im, p.x - (im.width * k) / 2, p.y - (im.height * k) / 2, im.width * k, im.height * k); }
      g.restore();
      g.globalAlpha = tk.hidden ? 0.45 : 1;
      g.strokeStyle = "#111"; g.lineWidth = 2; g.setLineDash(tk.hidden ? [4, 3] : []);
      g.beginPath(); g.arc(p.x, p.y, rad, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      if (!im) {
        g.fillStyle = "#111"; g.font = `600 ${Math.max(10, Math.min(14, rad))}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText((tk.name ?? "?").slice(0, 2), p.x, p.y);
      }
      g.globalAlpha = 1;
    }
    const L = live.current;
    if (L) line(L.points, L.color, L.width, L.tool === "marker" ? 0.4 : 1);
  }, [map]);

  useEffect(() => { draw(); });
  // Fill the space down to the bottom of the scrolling page, so the map never hides under the button bar.
  const [fitH, setFitH] = useState(null);
  useEffect(() => {
    const fit = () => {
      const el = wrap.current; if (!el) return;
      let box = el.parentElement;
      while (box && box !== document.body && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box || box === document.body) box = null;
      const boxTop = box ? box.getBoundingClientRect().top : 0;
      const boxH = box ? box.clientHeight : window.innerHeight;
      // Where the map starts inside the scrolling area, whatever it's scrolled to now.
      const top = el.getBoundingClientRect().top - boxTop + (box?.scrollTop ?? 0);
      const room = boxH - top - 16;
      // Room enough: fill it. Not enough (phones, where the toolbars take the space): as tall as the
      // scrolling area, so scrolling past the toolbars shows the whole map.
      setFitH(Math.floor(room >= 260 ? room : Math.max(200, boxH - 16)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [!!map]);
  useEffect(() => {
    const ro = new ResizeObserver(() => draw());
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [draw]);

  if (!map) return <div ref={wrap} class="h-[60dvh] min-h-80 rounded border border-rule-strong bg-leaf-2 grid place-items-center text-ink-2">Loading map…</div>;

  const local = (e) => { const b = wrap.current.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const scenePt = (e) => { const p = local(e); return toScene(tf(), map.rect, p.x, p.y); };
  const twoFinger = () => {
    const [a, b] = [...fingers.current.values()];
    return { c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  // The eraser collects its swipe and sends it every 120 ms (and when the finger lifts), so a quick
  // swipe across a line still catches it but a long scrub doesn't flood Foundry.
  const sendSwipe = () => {
    clearTimeout(swipeTimer.current); swipeTimer.current = null;
    const pts = swipe.current; if (!pts?.length) return;
    // Keep the last point: the next batch continues from it.
    swipe.current = pts.slice(-2);
    lastErase.current = Date.now();
    void request("sketch.erase", { points: pts.map(Math.round), radius: Math.round(20 / tf().scale) })
      .then((d) => { if (d?.removed) onChanged(); }).catch(() => {});
  };
  const eraseAt = (e, start = false) => {
    const p = scenePt(e);
    if (start || !swipe.current) swipe.current = [];
    if (swipe.current.length >= 400) sendSwipe();
    swipe.current.push(p.x, p.y);
    if (Date.now() - lastErase.current >= 120) sendSwipe();
    else if (!swipeTimer.current) swipeTimer.current = setTimeout(sendSwipe, 120);
  };
  const down = (e) => {
    wrap.current.setPointerCapture?.(e.pointerId);
    fingers.current.set(e.pointerId, local(e));
    if (fingers.current.size === 2) { live.current = null; const g = twoFinger(); gesture.current = { start: { ...view.current }, c0: g.c, d0: g.d }; draw(); return; }
    if (fingers.current.size > 2) return;
    if (tool === "ping") { const p = scenePt(e); void act("view.ping", { x: Math.round(p.x), y: Math.round(p.y), pull: false }); return; }
    if (tool === "erase") { eraseAt(e, true); return; }
    const p = scenePt(e);
    live.current = { points: [Math.round(p.x), Math.round(p.y)], tool, color: tool === "walls" ? WALL_COLORS[{ wall: 0, door: 1, secret: 2 }[wallKind]] : color, width: tool === "walls" ? 6 : tool === "marker" ? size * 3 : size };
    draw();
  };
  const move = (e) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, local(e));
    if (fingers.current.size === 2 && gesture.current) {
      const { w, h } = size2d(); const g = twoFinger(); const G = gesture.current;
      view.current = pinch(G.start, map.rect, w, h, G.c0, g.c, G.d0, g.d);
      draw(); return;
    }
    if (tool === "erase" && fingers.current.size === 1) { for (const ev of e.getCoalescedEvents?.() ?? [e]) eraseAt(ev); return; }
    const L = live.current; if (!L) return;
    const evs = e.getCoalescedEvents?.() ?? [e];
    const gap = 2 / tf().scale;
    for (const ev of evs) { const p = scenePt(ev); addPoint(L.points, p.x, p.y, gap); }
    draw();
  };
  const up = async (e) => {
    fingers.current.delete(e.pointerId);
    if (fingers.current.size < 2 && gesture.current) { gesture.current = null; force((n) => n + 1); }
    if (swipe.current) { sendSwipe(); swipe.current = null; }
    const L = live.current; live.current = null;
    if (!L || fingers.current.size) { draw(); return; }
    // Keep the stroke on screen until Foundry has it, so it doesn't blink.
    if (L.tool === "walls") map.walls = [...(map.walls ?? []), { id: "pending", c: L.points, door: { wall: 0, door: 1, secret: 2 }[wallKind] }];
    else if (L.tool !== "laser") map.strokes = [...(map.strokes ?? []), { id: "pending", points: L.points, color: L.color, width: L.width, alpha: L.tool === "marker" ? 0.4 : 1 }];
    draw();
    if (L.tool === "walls") {
      if (L.points.length < 4) return;
      await act("sketch.walls", { points: L.points, kind: wallKind }, { success: (d) => `${d?.walls ?? 0} wall${d?.walls === 1 ? "" : "s"} added` });
    } else {
      await act("sketch.stroke", { points: L.points, color: L.color, width: size, tool: L.tool });
    }
    onChanged();
  };
  const wheel = (e) => {
    e.preventDefault();
    const { w, h } = size2d(); const p = local(e); const v = view.current;
    const z = clampZoom(v.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    view.current = pinch(v, map.rect, w, h, p, p, v.zoom, z);
    force((n) => n + 1);
  };

  return (
    <div ref={wrap} class="relative h-[60dvh] rounded border border-rule-strong overflow-hidden bg-[#0f0e0c] select-none"
      style={{ touchAction: "none", ...(fitH ? { height: `${fitH}px` } : {}) }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
      role="application" aria-label={`Sketch on ${map.name}`}>
      <canvas ref={cv} class="absolute inset-0 w-full h-full" />
      {view.current.zoom > 1 && (
        <button type="button" class="press absolute top-2 right-2 min-h-11 px-3 rounded border border-rule-strong bg-leaf text-sm font-semibold"
          onPointerDown={(e) => e.stopPropagation()} onClick={() => { view.current = { zoom: 1, panX: 0, panY: 0 }; force((n) => n + 1); }}>Fit map</button>
      )}
    </div>
  );
}
