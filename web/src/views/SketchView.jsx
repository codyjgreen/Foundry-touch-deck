// Touch Sketch: draw on the map with a finger or pencil and it appears in Foundry for everyone.
// One finger draws with the chosen tool; two fingers pinch to zoom and pan. In Pencil mode an Apple
// Pencil (or any stylus) draws and fingers only move the map, so a resting palm leaves no marks.
import { useState, useEffect, useRef, useCallback } from "preact/hooks";
import {
  Pencil, Highlighter, MousePointer2, Eraser, BrickWall, Crosshair, Undo2, RefreshCw, Map as MapIcon,
  Slash, CircleDot, Stamp, Square, DoorOpen, EyeOff, PenTool, Magnet, Skull,
} from "lucide-preact";
import { state, act, toast } from "../store.js";
import { request } from "../net/socket.js";
import { thumb } from "../lib/thumb.js";
import { Btn, Segmented, Empty, useEdgeFade } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { viewTransform, toScene, toPanel, pinch, addPoint, clampZoom } from "../lib/sketchView.js";
import { areaFromDrag, trapBox } from "../../../module/scripts/sketch-geom.js";

const I = { size: 18, "aria-hidden": "true" };
const DRAW_TOOLS = [
  { value: "pen", label: "Pen", icon: Pencil },
  { value: "marker", label: "Marker", icon: Highlighter },
  { value: "line", label: "Line", icon: Slash },
  { value: "laser", label: "Laser", icon: MousePointer2 },
  { value: "area", label: "Spell area", icon: CircleDot },
  { value: "stamp", label: "Stamp", icon: Stamp },
  { value: "erase", label: "Eraser", icon: Eraser },
  { value: "ping", label: "Ping", icon: Crosshair },
];
// Building tools change the map itself (walls and doors), so only the GM screen may use them.
const BUILD_TOOLS = [
  { value: "walls", label: "Walls", icon: BrickWall },
  { value: "room", label: "Room", icon: Square },
  { value: "door", label: "Door", icon: DoorOpen },
];
// Shown only when Trapwright is active in the world.
const TRAP_TOOL = { value: "trap", label: "Trap", icon: Skull };
// Trap outlines on the deck map by Trapwright state: live traps red, disarmed green, used ones grey.
const TRAP_COLORS = { hidden: "#ff4444", revealed: "#ffb020", triggered: "#9a948a", spent: "#9a948a", disarmed: "#3ddc84" };
const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1);
const COLORS = ["#ff4444", "#ffb020", "#ffe14d", "#3ddc84", "#38b6ff", "#b388ff", "#ffffff", "#111111"];
const SIZES = [{ value: 4, label: "S" }, { value: 8, label: "M" }, { value: 16, label: "L" }];
const WALL_KINDS = [{ value: "wall", label: "Wall" }, { value: "door", label: "Door" }, { value: "secret", label: "Secret door" }];
const DOOR_KINDS = [{ value: "door", label: "Door" }, { value: "secret", label: "Secret door" }];
const AREA_KINDS = [{ value: "circle", label: "Circle" }, { value: "cone", label: "Cone" }, { value: "line", label: "Line" }];
const STAMPS = [{ value: "num", label: "1 2 3" }, { value: "x", label: "✕" }, { value: "bang", label: "!" }, { value: "ask", label: "?" }, { value: "star", label: "★" }, { value: "text", label: "Label" }];
// Sketched walls on the deck: plain wall, door, secret door.
const WALL_COLORS = { 0: "#ff8a00", 1: "#3ddc84", 2: "#b388ff" };
const DOOR_NUM = { wall: 0, door: 1, secret: 2 };
const COLOR_TOOLS = new Set(["pen", "marker", "line", "laser", "area", "stamp"]);
const HIDEABLE = new Set(["pen", "marker", "line", "area", "stamp"]);
const pref = (k, d) => localStorage.getItem(`ftd.sketch.${k}`) ?? d;
const save = (k, v) => localStorage.setItem(`ftd.sketch.${k}`, String(v));

const HINTS = {
  line: "Drag to draw a straight line.",
  laser: "Point things out: the line fades away for everyone after a moment.",
  area: "Drag from where the spell starts. It snaps to whole squares and shows up in Foundry with its size.",
  erase: "Rub out lines, stamps and spell areas the deck made (cross the middle or edge of an area).",
  ping: "Tap to ping that spot for everyone.",
  walls: "Draw a line: it becomes walls in Foundry, straightened a little.",
  room: "Drag from corner to corner: four walls around the room.",
  door: "Tap a wall you sketched to put a door in it. Tap a door again to make it a wall.",
  trap: "Tap the map to place the trap at its own size, or drag corner to corner to set the size. Players can't see it until it's found. Undo removes it; the eraser and Clear don't.",
};

/** A small on/off button for the toolbar. */
function Toggle({ on, onChange, icon: Icon, label, title }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)} title={title}
      class={`press inline-flex items-center gap-1.5 rounded px-3 min-h-11 text-sm font-semibold border ${on ? "bg-ink text-leaf border-ink" : "text-ink-2 border-rule-strong bg-leaf-2"}`}>
      <Icon {...I} /><span>{label}</span>
    </button>
  );
}

/**
 * A row of controls. On a phone it stays one line and scrolls sideways (with faded edges where there's more), so
 * the tools take three short rows and the map gets the screen; wider screens wrap it as usual.
 */
function Strip({ label, children }) {
  const fade = useEdgeFade();
  return (
    <div ref={fade} role={label ? "group" : undefined} aria-label={label}
      class="relative flex items-center gap-2 sm:flex-wrap max-sm:overflow-x-auto max-sm:no-scrollbar edge-fade max-sm:[&>*]:shrink-0 max-sm:-mx-1 max-sm:px-1">
      {children}
    </div>
  );
}

function ToolGroup({ label, tools, tool, setTool }) {
  return (
    <div role="group" aria-label={label} class="flex sm:flex-wrap rounded p-0.5 gap-0.5 border border-rule-strong bg-leaf-2">
      {tools.map((t) => {
        const Icon = t.icon; const on = tool === t.value;
        return (
          <button type="button" key={t.value} aria-pressed={on} onClick={() => setTool(t.value)} title={t.label}
            class={`press inline-flex items-center gap-1.5 rounded-[3px] px-3 min-h-11 text-sm font-semibold ${on ? "bg-ink text-leaf" : "text-ink-2"}`}>
            <Icon {...I} /><span class="max-md:sr-only">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SketchView() {
  const s = state.value;
  const [map, setMap] = useState(null);
  const [err, setErr] = useState(null);
  const known = new Set([...DRAW_TOOLS, ...BUILD_TOOLS, TRAP_TOOL].map((t) => t.value));
  const [tool, setToolRaw] = useState(() => { const t = pref("tool", "pen"); return known.has(t) ? t : "pen"; });
  const [color, setColorRaw] = useState(() => pref("color", COLORS[0]));
  const [size, setSizeRaw] = useState(() => Number(pref("size", 8)));
  const [wallKind, setWallKind] = useState("wall");
  const [doorKind, setDoorKind] = useState("door");
  const [areaKind, setAreaKindRaw] = useState(() => pref("area", "circle"));
  const [stamp, setStamp] = useState("num");
  const [label, setLabel] = useState("");
  const [nextNum, setNextNum] = useState(1);
  const [gmOnly, setGmOnlyRaw] = useState(() => pref("gmOnly", "0") === "1");
  const [pencil, setPencilRaw] = useState(() => pref("pencil", "0") === "1");
  const [snap, setSnapRaw] = useState(() => pref("snap", "1") === "1");
  const [traps, setTraps] = useState(null); // { presets, partyLevel } from Trapwright, loaded when the Trap tool opens
  const [trapId, setTrapIdRaw] = useState(() => pref("trap", ""));
  const [trapLevel, setTrapLevel] = useState(null);
  const setTrapId = (v) => { setTrapIdRaw(v); save("trap", v); };
  const setTool = (v) => { setToolRaw(v); save("tool", v); };
  const setColor = (v) => { setColorRaw(v); save("color", v); };
  const setSize = (v) => { setSizeRaw(v); save("size", v); };
  const setAreaKind = (v) => { setAreaKindRaw(v); save("area", v); };
  const setGmOnly = (v) => { setGmOnlyRaw(v); save("gmOnly", v ? 1 : 0); };
  const setPencil = (v) => { setPencilRaw(v); save("pencil", v ? 1 : 0); };
  const setSnap = (v) => { setSnapRaw(v); save("snap", v ? 1 : 0); };

  const load = useCallback(async () => {
    try { setMap(await request("sketch.map")); setErr(null); }
    catch (e) { setErr(e.code === "UNKNOWN_ACTION" || e.code === "BAD_ACTION" ? "update" : (e.message || "Couldn't load the map")); }
  }, []);
  // Reload when the scene changes, and (gently) when tokens move so the dots stay where they are.
  useEffect(() => { void load(); setNextNum(1); }, [s.scene?.id]);
  // Foundry bumps sketchRev when drawings, sketched walls, areas or tokens change on this scene.
  useEffect(() => { const t = setTimeout(() => void load(), 150); return () => clearTimeout(t); }, [s.sketchRev, s.tokens]);
  // Trapwright's presets, once per world, when the Trap tool is first used.
  const hasTraps = !!map?.trapwright;
  useEffect(() => {
    if (tool !== "trap" || !hasTraps || traps) return;
    request("sketch.trapPresets").then((d) => {
      setTraps(d);
      setTrapLevel((lv) => lv ?? d.partyLevel ?? 1);
      if (!d.presets.some((p) => p.id === trapId) && d.presets[0]) setTrapId(d.presets[0].id);
    }).catch((e) => setErr(e.message || "Couldn't load Trapwright's traps"));
  }, [tool, hasTraps, !!traps]);
  useEffect(() => { setTraps(null); }, [s.world]);

  if (!s.scene) return <Empty icon={MapIcon} title="No scene on the canvas">Open a scene in Foundry to sketch on it.</Empty>;
  if (err === "update") return <Empty icon={MapIcon} title="Update the Touch Deck module">Sketching needs the newer Foundry module. Update it in Foundry, then reload.</Empty>;

  const trap = traps?.presets.find((p) => p.id === trapId) ?? null;
  const opts = { tool, color, size, wallKind, doorKind, areaKind, stamp, label, nextNum, gmOnly: gmOnly && HIDEABLE.has(tool), snap, pencil, trap, trapLevel };
  // Packs in the order they first appear (presets come sorted by name), for the picker's groups.
  const packs = traps ? [...new Set(traps.presets.map((p) => p.pack))] : [];
  const onStamped = () => { if (stamp === "num") setNextNum((n) => (n >= 99 ? 1 : n + 1)); };
  const onPencilSeen = () => { if (!pencil) { setPencil(true); toast("Pencil found: it draws, and fingers now move the map. Turn off with “Pencil”.", "info", 5000); } };

  return (
    <div class="flex flex-col gap-2">
      <Strip>
        <ToolGroup label="Sketch tool" tools={DRAW_TOOLS} tool={tool} setTool={setTool} />
        <ToolGroup label="Build tool" tools={hasTraps || tool === "trap" ? [...BUILD_TOOLS, TRAP_TOOL] : BUILD_TOOLS} tool={tool} setTool={setTool} />
      </Strip>
      <Strip>
        <Btn size="sm" disabled={map ? !map.canUndo : true} onClick={async () => { await act("sketch.undo"); void load(); }} title="Undo the last thing drawn from the deck"><Undo2 {...I} />Undo</Btn>
        <Toggle on={gmOnly} onChange={setGmOnly} icon={EyeOff} label="GM only" title="New lines, stamps and spell areas are only seen by GMs in Foundry" />
        <Toggle on={pencil} onChange={setPencil} icon={PenTool} label="Pencil" title="Pencil mode: an Apple Pencil or stylus draws, fingers only move the map" />
        <HoldButton tone="red" onConfirm={async () => { await act("sketch.clear", {}, { success: (d) => `Cleared ${d?.removed ?? 0}` }); void load(); }}>Hold: clear sketches</HoldButton>
        <Btn size="sm" onClick={load} title="Reload the map" aria-label="Reload the map"><RefreshCw {...I} /></Btn>
      </Strip>
      {COLOR_TOOLS.has(tool) && (
        <Strip>
          <div role="group" aria-label="Colour" class="flex sm:flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
                class={`press w-11 h-11 shrink-0 rounded-full border-2 ${color === c ? "border-ink ring-2 ring-brass" : "border-rule-strong"}`} style={{ background: c }} />
            ))}
          </div>
          {(tool === "pen" || tool === "marker" || tool === "line" || tool === "laser") && <Segmented label="Line size" value={size} onChange={setSize} options={SIZES} />}
          {tool === "area" && <Segmented label="Spell area shape" value={areaKind} onChange={setAreaKind} options={AREA_KINDS} />}
        </Strip>
      )}
      {tool === "stamp" && (
        <div class="flex flex-wrap items-center gap-2">
          <Segmented label="Stamp" value={stamp} onChange={setStamp} options={STAMPS} />
          {stamp === "num" && <Btn size="sm" onClick={() => setNextNum(1)} title="Start numbering from 1 again">Next: {nextNum} · restart</Btn>}
          {stamp === "text" && <input class="inp max-w-64" maxLength={40} placeholder="Label, e.g. Ambush!" aria-label="Label text" value={label} onInput={(e) => setLabel(e.currentTarget.value)} />}
          <span class="text-sm text-ink-2">Tap the map to drop it.</span>
        </div>
      )}
      {tool === "walls" && (
        <div class="flex flex-wrap items-center gap-2">
          <Segmented label="Wall type" value={wallKind} onChange={setWallKind} options={WALL_KINDS} />
          <Toggle on={snap} onChange={setSnap} icon={Magnet} label="Snap to grid" title="Wall ends land on the grid" />
        </div>
      )}
      {tool === "room" && <div class="flex flex-wrap items-center gap-2"><Toggle on={snap} onChange={setSnap} icon={Magnet} label="Snap to grid" title="Room corners land on the grid" /></div>}
      {tool === "door" && <div class="flex flex-wrap items-center gap-2"><Segmented label="Door type" value={doorKind} onChange={setDoorKind} options={DOOR_KINDS} /></div>}
      {tool === "trap" && map && !hasTraps && <p class="text-sm text-ox" role="alert">Trapwright isn't active in this world. Turn it on in Foundry's module settings to place traps from here.</p>}
      {tool === "trap" && hasTraps && (
        <div class="flex flex-wrap items-center gap-2">
          {!traps ? <span class="text-sm text-ink-2">Loading traps…</span> : !traps.presets.length ? <span class="text-sm text-ink-2">Trapwright has no traps to place.</span> : (
            <select class="inp max-w-80" aria-label="Trap" value={trapId} onChange={(e) => setTrapId(e.currentTarget.value)}>
              {packs.map((pk) => (
                <optgroup key={pk} label={pk}>
                  {traps.presets.filter((p) => p.pack === pk).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.w}×{p.h}</option>)}
                </optgroup>
              ))}
            </select>
          )}
          {traps && (
            <label class="inline-flex items-center gap-2 text-sm font-semibold text-ink-2">Level
              <select class="inp w-20" value={trapLevel ?? 1} onChange={(e) => setTrapLevel(Number(e.currentTarget.value))}>
                {LEVELS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}
          {trap && trapLevel != null && (trapLevel < trap.levels[0] || trapLevel > trap.levels[1]) && <span class="text-sm text-ink-2">Made for levels {trap.levels[0]}–{trap.levels[1]}</span>}
        </div>
      )}
      {HINTS[tool] && (tool !== "trap" || hasTraps) && <p class="text-sm text-ink-2">{HINTS[tool]}</p>}
      {err && <p class="text-sm text-ox" role="alert">{err}</p>}
      <SketchCanvas map={map} opts={opts} onChanged={load} onStamped={onStamped} onPencilSeen={onPencilSeen} />
      <p class="text-sm text-ink-2">{pencil ? "The pencil draws. One finger drags the map, two pinch to zoom." : "One finger draws. Two fingers pinch to zoom and drag to move around."} Sketches are normal Foundry drawings: players see them too, unless “GM only” is on.</p>
    </div>
  );
}

function SketchCanvas({ map, opts, onChanged, onStamped, onPencilSeen }) {
  const { tool, color, size, wallKind, doorKind, areaKind, stamp, label, nextNum, gmOnly, snap, pencil, trap, trapLevel } = opts;
  const wrap = useRef(null);
  const cv = useRef(null);
  const img = useRef(null);
  const view = useRef({ zoom: 1, panX: 0, panY: 0 });
  const live = useRef(null); // what's being drawn: { tool, points, color, width } (area/room: start + current)
  const ghost = useRef(null); // a finished shape shown until Foundry's copy arrives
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
  useEffect(() => { ghost.current = null; }, [map]);

  const size2d = () => { const el = wrap.current; return el ? { w: el.clientWidth, h: el.clientHeight } : { w: 1, h: 1 }; };
  const tf = () => { const { w, h } = size2d(); const v = view.current; return viewTransform(map.rect, w, h, v.zoom, v.panX, v.panY); };
  const grid = () => ({ size: map.gridSize ?? 100, distance: map.gridDistance ?? 5 });
  // Where a trap being placed will land: the same squares sketch.trap will use, or null off the map.
  const trapRect = (L) => {
    const gs = map.gridSize ?? 100; const [x0, y0, x1, y1] = L.points;
    try { const b = trapBox(x0, y0, L.dragged ? [x1, y1] : null, { w: L.w, h: L.h }, gs, map.rect); return { x: b.x, y: b.y, w: b.w * gs, h: b.h * gs }; }
    catch { return null; }
  };

  const draw = useCallback(() => {
    const c = cv.current; if (!c || !map) return;
    const { w, h } = size2d();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const t = tf(); const r = map.rect;
    const P = (x, y) => toPanel(t, r, x, y);
    g.fillStyle = "#1b1a17"; g.fillRect(t.ox, t.oy, r.width * t.scale, r.height * t.scale);
    if (img.current) g.drawImage(img.current, t.ox, t.oy, r.width * t.scale, r.height * t.scale);
    const line = (pts, col, width, alpha, dashed = false) => {
      if (pts.length < 2) return;
      g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = Math.max(1, width * t.scale); g.lineCap = "round"; g.lineJoin = "round";
      g.setLineDash(dashed ? [g.lineWidth * 2, g.lineWidth * 2] : []);
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) { const p = P(pts[i], pts[i + 1]); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
      if (pts.length === 2) { const p = P(pts[0], pts[1]); g.lineTo(p.x + 0.1, p.y); }
      g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    };
    const text = (str, x, y, px, col, bold = 700) => {
      g.fillStyle = col; g.font = `${bold} ${Math.max(9, px)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(str, x, y);
    };
    // A spell area: { kind, x, y, radius, rotation, angle?, length?, width?, color, hidden, label }
    const area = (a) => {
      const o = P(a.x, a.y); const rad = a.radius * t.scale; const rot = (a.rotation * Math.PI) / 180;
      g.beginPath();
      if (a.kind === "circle") g.arc(o.x, o.y, rad, 0, Math.PI * 2);
      else if (a.kind === "cone") { const half = (((a.angle ?? 53.13) / 2) * Math.PI) / 180; g.moveTo(o.x, o.y); g.arc(o.x, o.y, rad, rot - half, rot + half); g.closePath(); }
      else {
        const len = (a.length ?? a.radius) * t.scale, wd = ((a.width ?? 0) * t.scale) / 2;
        const [cx, cy, nx, ny] = [Math.cos(rot), Math.sin(rot), -Math.sin(rot), Math.cos(rot)];
        g.moveTo(o.x + nx * wd, o.y + ny * wd); g.lineTo(o.x + cx * len + nx * wd, o.y + cy * len + ny * wd);
        g.lineTo(o.x + cx * len - nx * wd, o.y + cy * len - ny * wd); g.lineTo(o.x - nx * wd, o.y - ny * wd); g.closePath();
      }
      g.globalAlpha = a.hidden ? 0.15 : 0.28; g.fillStyle = a.color; g.fill();
      g.globalAlpha = 1; g.lineWidth = 2; g.strokeStyle = a.color; g.setLineDash(a.hidden ? [6, 4] : []); g.stroke(); g.setLineDash([]);
      if (a.label) {
        const at = a.kind === "circle" ? o : { x: o.x + Math.cos(rot) * rad * 0.55, y: o.y + Math.sin(rot) * rad * 0.55 };
        g.globalAlpha = 0.85; g.fillStyle = "#111"; const tw = a.label.length * 7 + 12; g.fillRect(at.x - tw / 2, at.y - 11, tw, 22); g.globalAlpha = 1;
        text(a.label, at.x, at.y, 13, "#fff");
      }
    };
    // Trapwright traps: a dashed box (players can't see a hidden one) with the trap's name.
    const drawTrap = (x, y, w, h, col, name, dashed) => {
      const a = P(x, y); const sw = w * t.scale, sh = h * t.scale;
      g.globalAlpha = 0.18; g.fillStyle = col; g.fillRect(a.x, a.y, sw, sh);
      g.globalAlpha = 1; g.lineWidth = 2; g.strokeStyle = col; g.setLineDash(dashed ? [6, 4] : []); g.strokeRect(a.x, a.y, sw, sh); g.setLineDash([]);
      if (name && sw > 24) {
        g.font = "600 12px system-ui"; const tw = Math.min(sw, g.measureText(name).width + 10);
        g.globalAlpha = 0.85; g.fillStyle = "#111"; g.fillRect(a.x, a.y, tw, 18); g.globalAlpha = 1;
        g.save(); g.beginPath(); g.rect(a.x, a.y, tw, 18); g.clip(); g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(name, a.x + 5, a.y + 9); g.restore();
      }
    };
    for (const tr of map.traps ?? []) drawTrap(tr.x, tr.y, tr.w, tr.h, TRAP_COLORS[tr.state] ?? TRAP_COLORS.hidden, tr.name, tr.state === "hidden");
    for (const a of map.areas ?? []) area(a);
    for (const st of map.strokes ?? []) line(st.points, st.color, st.width, (st.alpha ?? 1) * (st.hidden ? 0.6 : 1), st.hidden);
    for (const wl of map.walls ?? []) line(wl.c, WALL_COLORS[wl.door] ?? WALL_COLORS[0], 4 / t.scale, 1);
    for (const sp of map.stamps ?? []) {
      const a = P(sp.x, sp.y); const sw = sp.w * t.scale, sh = sp.h * t.scale;
      g.globalAlpha = sp.hidden ? 0.55 : 1;
      if (sp.round) {
        g.beginPath(); g.arc(a.x + sw / 2, a.y + sh / 2, sw / 2, 0, Math.PI * 2); g.fillStyle = sp.color; g.fill();
        g.lineWidth = 2; g.strokeStyle = "#111"; g.setLineDash(sp.hidden ? [4, 3] : []); g.stroke(); g.setLineDash([]);
        text(sp.text, a.x + sw / 2, a.y + sh / 2, sh * 0.6, sp.textColor);
      } else {
        g.fillStyle = "rgba(17,17,17,.6)"; g.fillRect(a.x, a.y, sw, sh);
        text(sp.text, a.x + sw / 2, a.y + sh / 2, sh * 0.55, sp.textColor);
      }
      g.globalAlpha = 1;
    }
    for (const tk of map.tokens ?? []) {
      const p = P(tk.x, tk.y); const rad = Math.max(6, (tk.size * t.scale) / 2);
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
      if (!im) text((tk.name ?? "?").slice(0, 2), p.x, p.y, Math.min(14, rad), "#111", 600);
      g.globalAlpha = 1;
    }
    // What's being drawn now, and what was just sent.
    for (const L of [ghost.current, live.current]) {
      if (!L) continue;
      if (L.tool === "trap") { const b = trapRect(L); if (b) drawTrap(b.x, b.y, b.w, b.h, TRAP_COLORS.hidden, L.name, true); }
      else if (L.tool === "area") area({ ...L.area, color: L.color, hidden: L.hidden, label: `${L.area.units} ${map.gridUnits ?? "ft"}` });
      else if (L.tool === "room") {
        const [x0, y0, x1, y1] = L.points; const pts = [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
        line(pts, WALL_COLORS[0], 4 / t.scale, 1);
      } else line(L.points, L.color, L.width, L.tool === "marker" ? 0.4 : L.hidden ? 0.6 : 1, L.hidden);
    }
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
  }, [!!map, tool]);
  useEffect(() => {
    const ro = new ResizeObserver(() => draw());
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [draw]);

  if (!map) return <div ref={wrap} class="h-[60dvh] min-h-80 rounded border border-rule-strong bg-leaf-2 grid place-items-center text-ink-2">Loading map…</div>;

  const local = (e) => { const b = wrap.current.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const scenePt = (e) => { const p = local(e); return toScene(tf(), map.rect, p.x, p.y); };
  const R = (n) => Math.round(n);
  const twoFinger = () => {
    const [a, b] = [...fingers.current.values()];
    return { c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  // Pencil mode: a finger never draws, it moves the map.
  const fingerOnly = (e) => pencil && e.pointerType === "touch";

  // The eraser collects its swipe and sends it every 120 ms (and when the finger lifts), so a quick
  // swipe across a line still catches it but a long scrub doesn't flood Foundry.
  const sendSwipe = () => {
    clearTimeout(swipeTimer.current); swipeTimer.current = null;
    const pts = swipe.current; if (!pts?.length) return;
    // Keep the last point: the next batch continues from it.
    swipe.current = pts.slice(-2);
    lastErase.current = Date.now();
    void request("sketch.erase", { points: pts.map(R), radius: R(20 / tf().scale) })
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
  const tap = async (e) => {
    const p = scenePt(e);
    if (tool === "ping") return void act("view.ping", { x: R(p.x), y: R(p.y), pull: false });
    if (tool === "door") {
      await act("sketch.door", { x: R(p.x), y: R(p.y), kind: doorKind, radius: R(28 / tf().scale) }, { success: (d) => (d?.door ? (d.door === "secret" ? "Secret door added" : "Door added") : "Back to a wall") });
      return onChanged();
    }
    if (tool === "stamp") {
      if (stamp === "text" && !label.trim()) return toast("Type the label first, then tap the map", "info");
      const which = stamp === "num" ? nextNum : stamp;
      const d = await act("sketch.stamp", { x: R(p.x), y: R(p.y), stamp: which, text: label, color, hidden: gmOnly });
      if (d) onStamped();
      return onChanged();
    }
  };
  const down = (e) => {
    if (e.pointerType === "pen") onPencilSeen();
    try { wrap.current.setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser no longer tracks */ }
    fingers.current.set(e.pointerId, local(e));
    if (fingers.current.size === 2) { live.current = null; const g = twoFinger(); gesture.current = { start: { ...view.current }, c0: g.c, d0: g.d }; draw(); return; }
    if (fingers.current.size > 2) return;
    if (fingerOnly(e)) { gesture.current = { pan: true, start: { ...view.current }, p0: local(e) }; return; }
    if (tool === "ping" || tool === "door" || tool === "stamp") { void tap(e); return; }
    if (tool === "erase") { eraseAt(e, true); return; }
    const p = scenePt(e); const [x, y] = [R(p.x), R(p.y)];
    if (tool === "trap") {
      if (!trap) { toast("Pick a trap first", "info"); return; }
      live.current = { tool, points: [x, y, x, y], dragged: false, id: trap.id, name: trap.name, w: trap.w, h: trap.h };
    } else if (tool === "area") live.current = { tool, x, y, color, hidden: gmOnly, area: areaFromDrag(areaKind, x, y, x, y, grid()) };
    else if (tool === "room") live.current = { tool, points: [x, y, x, y] };
    else live.current = { points: [x, y], tool, hidden: gmOnly, color: tool === "walls" ? WALL_COLORS[DOOR_NUM[wallKind]] : color, width: tool === "walls" ? 6 : tool === "marker" ? size * 3 : size };
    draw();
  };
  const move = (e) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, local(e));
    const G = gesture.current;
    if (fingers.current.size === 2 && G && !G.pan) {
      const { w, h } = size2d(); const g = twoFinger();
      view.current = pinch(G.start, map.rect, w, h, G.c0, g.c, G.d0, g.d);
      draw(); return;
    }
    if (G?.pan) {
      const p = local(e);
      view.current = { ...G.start, panX: G.start.panX + p.x - G.p0.x, panY: G.start.panY + p.y - G.p0.y };
      draw(); return;
    }
    if (tool === "erase" && fingers.current.size === 1) { for (const ev of e.getCoalescedEvents?.() ?? [e]) eraseAt(ev); return; }
    const L = live.current; if (!L) return;
    const p = scenePt(e);
    if (L.tool === "area") L.area = areaFromDrag(areaKind, L.x, L.y, p.x, p.y, grid());
    else if (L.tool === "trap") {
      L.points = [L.points[0], L.points[1], R(p.x), R(p.y)];
      // A wobble while tapping isn't a drag: it needs to cross half a square.
      if (Math.hypot(L.points[2] - L.points[0], L.points[3] - L.points[1]) > (map.gridSize ?? 100) / 2) L.dragged = true;
    } else if (L.tool === "room" || L.tool === "line") L.points = [L.points[0], L.points[1], R(p.x), R(p.y)];
    else {
      const gap = 2 / tf().scale;
      for (const ev of e.getCoalescedEvents?.() ?? [e]) { const q = scenePt(ev); addPoint(L.points, q.x, q.y, gap); }
    }
    draw();
  };
  const up = async (e) => {
    fingers.current.delete(e.pointerId);
    if (gesture.current && (gesture.current.pan || fingers.current.size < 2)) { gesture.current = null; force((n) => n + 1); }
    if (swipe.current) { sendSwipe(); swipe.current = null; }
    const L = live.current; live.current = null;
    if (!L || fingers.current.size) { draw(); return; }
    // Keep it on screen until Foundry has it, so it doesn't blink.
    if (L.tool !== "laser") ghost.current = L;
    draw();
    if (L.tool === "trap") {
      const [x, y, tx, ty] = L.points;
      await act("sketch.trap", { presetId: L.id, x, y, ...(L.dragged ? { tx, ty } : {}), level: trapLevel }, { success: (d) => `${d?.name ?? "Trap"} placed (level ${d?.level ?? trapLevel})` });
    } else if (L.tool === "walls") {
      if (L.points.length < 4) return;
      await act("sketch.walls", { points: L.points, kind: wallKind, snap }, { success: (d) => `${d?.walls ?? 0} wall${d?.walls === 1 ? "" : "s"} added` });
    } else if (L.tool === "room") {
      const [x0, y0, x1, y1] = L.points;
      await act("sketch.room", { x0, y0, x1, y1, snap }, { success: "Room added" });
    } else if (L.tool === "area") {
      const a = L.area; const rot = (a.rotation * Math.PI) / 180;
      await act("sketch.area", { kind: a.kind, x: L.x, y: L.y, tx: R(L.x + Math.cos(rot) * a.radius), ty: R(L.y + Math.sin(rot) * a.radius), color: L.color, hidden: L.hidden });
    } else if (L.tool === "line") {
      if (L.points.length < 4) return;
      await act("sketch.stroke", { points: L.points, color: L.color, width: size, tool: "pen", hidden: L.hidden });
    } else {
      await act("sketch.stroke", { points: L.points, color: L.color, width: size, tool: L.tool, hidden: L.hidden });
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
      {(view.current.zoom > 1 || view.current.panX || view.current.panY) ? (
        <button type="button" class="press absolute top-2 right-2 min-h-11 px-3 rounded border border-rule-strong bg-leaf text-sm font-semibold"
          onPointerDown={(e) => e.stopPropagation()} onClick={() => { view.current = { zoom: 1, panX: 0, panY: 0 }; force((n) => n + 1); }}>Fit map</button>
      ) : null}
    </div>
  );
}
