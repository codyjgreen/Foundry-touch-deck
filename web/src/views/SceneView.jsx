// Scene: doors, lights, audio, triggers, weather, effects and scenes, each a leaf of the screen.
import { useState, useMemo, useEffect } from "preact/hooks";
import { plural } from "../lib/plural.js";
import {
  DoorOpen, DoorClosed, Lock, EyeOff, LocateFixed, Lightbulb, LightbulbOff, Play, Square, Volume2, VolumeX,
  Zap, ChevronDown, ChevronUp, Map as MapIcon, Eye, Music,
  RefreshCw,
} from "lucide-preact";
import { state, act, distFromSelected } from "../store.js";
import { actNow } from "../lib/optimistic.js";
import { Btn, Empty, Section, Slider, Segmented, Img, Drawer } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { Weather, Effects } from "./FxViews.jsx";
import { MoodsView } from "./MoodsView.jsx";
import { SyrinscapePanel } from "../components/Extras.jsx";
import { SketchView } from "./SketchView.jsx";

const SUBTABS = [
  { value: "moods", label: "Moods" },
  { value: "sketch", label: "Sketch" },
  { value: "doors", label: "Doors" },
  { value: "lights", label: "Lights" },
  { value: "audio", label: "Audio" },
  { value: "triggers", label: "Triggers" },
  { value: "weather", label: "Weather", cap: "fxmaster" },
  { value: "effects", label: "Effects", cap: "sequencer" },
  { value: "scenes", label: "Scenes" },
];
const I = { size: 18, "aria-hidden": "true" };

export function SceneView() {
  const s = state.value;
  const [saved, setSub] = useState(() => localStorage.getItem("ftd.scenetab") ?? "doors");
  const choose = (v) => { setSub(v); localStorage.setItem("ftd.scenetab", v); };
  const tabs = SUBTABS.filter((t) => !t.cap || s.capabilities?.[t.cap]);
  const sub = tabs.some((t) => t.value === saved) ? saved : "doors";
  if (!s.scene) return <div class="p-3"><Section title="Scene"><Empty icon={MapIcon} title="No scene on the canvas">Open or activate a scene in Foundry and its doors, lights and sounds appear here.</Empty></Section></div>;
  return (
    <div class="p-3 max-w-[105rem] mx-auto">
      <div class="flex flex-wrap items-center gap-3 mb-3">
        <h2 class="cap text-[1.75rem] leading-none flex-1 truncate">{s.scene.name}</h2>
        <Segmented label="Scene section" value={sub} onChange={choose} options={tabs} scroll />
      </div>
      {sub === "moods" && <MoodsView />}
      {sub === "sketch" && <SketchView />}
      {sub === "doors" && <Doors />}
      {sub === "lights" && <Lights />}
      {sub === "audio" && <Audio />}
      {sub === "triggers" && <Triggers />}
      {sub === "weather" && <Weather />}
      {sub === "effects" && <Effects />}
      {sub === "scenes" && <Scenes />}
    </div>
  );
}

const DOOR = {
  open: { label: "Open", icon: DoorOpen, on: "bg-ok-fill text-white border-ok-fill" },
  closed: { label: "Closed", icon: DoorClosed, on: "bg-ink text-leaf border-ink" },
  locked: { label: "Locked", icon: Lock, on: "bg-ox text-ox-ink border-ox" },
};

function Doors() {
  const s = state.value;
  const [near, setNear] = useState(true);
  const hasSel = s.selPos.length > 0;
  let doors = useMemo(() => s.doors.map((d) => ({ ...d, dist: distFromSelected(d) })), [s.doors, s.selPos, s.scene]);
  if (near && hasSel) doors = [...doors].sort((a, b) => a.dist - b.dist).slice(0, 12);
  else doors = [...doors].sort((a, b) => (a.label ?? "").localeCompare(b.label ?? "", undefined, { numeric: true }));
  const setDoor = (d, st) => actNow("door.set", { wallId: d.id, state: st });
  const counts = s.doors.reduce((m, d) => ((m[d.state] = (m[d.state] ?? 0) + 1), m), {});

  return (
    <Section title="Doors" note={`${counts.open ?? 0} open · ${counts.closed ?? 0} closed · ${counts.locked ?? 0} locked`} pad={false}
      right={<>
        <HoldButton tone="slate" onConfirm={() => actNow("door.all", { state: "closed" })}>Hold: close all</HoldButton>
        <HoldButton tone="red" onConfirm={() => actNow("door.all", { state: "locked" })}>Hold: lock all</HoldButton>
      </>}>
      <div class="flex flex-wrap items-center gap-3 px-3 py-2 border-b border-rule bg-leaf-2">
        <Segmented label="Which doors" value={near && hasSel ? "near" : "all"} onChange={(v) => setNear(v === "near")}
          options={[{ value: "near", label: "Nearest" }, { value: "all", label: `All ${s.doors.length}` }]} />
        <span class="text-sm text-ink-2">{hasSel ? "Sorted by distance from the selected token" : "Select a token in Foundry to see the doors near it first"}</span>
      </div>
      {doors.length === 0 ? <Empty icon={DoorClosed}>This scene has no doors.</Empty> : (
        <div class="grid md:grid-cols-2">
          {doors.map((d) => (
            <div key={d.id} class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 border-b border-rule md:odd:border-r">
              <button type="button" class="press flex-1 min-w-40 flex items-center gap-2 text-left" title="Pan the GM view to this door" onClick={() => act("canvas.pan", { x: d.x, y: d.y })}>
                {d.type === "secret" ? <EyeOff size={20} class="text-magic shrink-0" aria-label="Secret door" /> : <DoorClosed size={20} class="text-ink-3 shrink-0" aria-hidden="true" />}
                <span class="min-w-0">
                  <span class="block font-semibold truncate">{d.label}</span>
                  <span class="block text-sm text-ink-2">{d.type === "secret" ? "Secret · " : ""}{d.dist != null ? `${d.dist} ${s.scene.gridUnits ?? "ft"} · ` : ""}tap to pan</span>
                </span>
              </button>
              <div class="flex gap-1" role="group" aria-label={`${d.label} state`}>
                {Object.entries(DOOR).map(([k, v]) => {
                  const on = d.state === k;
                  const Icon = v.icon;
                  return (
                    <button type="button" key={k} aria-pressed={on} onClick={() => setDoor(d, k)}
                      class={`press inline-flex items-center gap-1.5 rounded border min-h-11 px-2.5 text-sm font-semibold ${on ? v.on : "border-rule-strong bg-leaf-2 text-ink-2"}`}>
                      <Icon size={16} aria-hidden="true" />{v.label}
                    </button>
                  );
                })}
              </div>
              {d.type === "secret" && (
                <Btn size="sm" tone="violet" class="w-full" onClick={() => actNow("door.reveal", { wallId: d.id }, { success: "Secret door revealed" })}><Eye size={16} aria-hidden="true" />Reveal to players</Btn>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function Lights() {
  const s = state.value;
  const dark = s.scene.darkness ?? 0;
  return (
    <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-start">
      <div>
        <Section title="Darkness">
          <Slider value={dark} onCommit={(value) => actNow("scene.darkness", { value })} label="Level" />
          <div class="grid grid-cols-5 gap-1.5 mt-2">
            {[0, 0.25, 0.5, 0.75, 1].map((v) => (
              <Btn key={v} size="sm" class="num !text-lg" active={Math.abs(dark - v) < 0.01} onClick={() => actNow("scene.darkness", { value: v, animate: true })}>{v * 100}%</Btn>
            ))}
          </div>
        </Section>
        <Section title="Light groups" right={<>
          <Btn size="sm" onClick={() => actNow("light.all", { on: true })}>All on</Btn>
          <HoldButton tone="slate" onConfirm={() => actNow("light.all", { on: false })}>Hold: all off</HoldButton>
        </>}>
          <GroupGrid groups={s.lightGroups.filter((g) => g.kind !== "area")}
            empty="Tag lights with Tagger, or fill in the light's “Touch Deck group” field, to get groups like “Torchlight” or “Alarm” here." />
        </Section>
        {s.lightGroups.some((g) => g.kind === "area") && (
          <Section title="Areas" note="From your map notes">
            <GroupGrid groups={s.lightGroups.filter((g) => g.kind === "area")} />
          </Section>
        )}
      </div>
      <LightList />
    </div>
  );
}

function GroupGrid({ groups, empty }) {
  if (!groups.length) return empty ? <p class="text-ink-2">{empty}</p> : null;
  return (
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-1.5">
      {groups.map((g) => (
        <button type="button" key={g.kind + g.name} aria-pressed={g.on === true} onClick={() => actNow("light.group", { group: g.name, kind: g.kind, on: "toggle" })}
          class={`press rounded border px-3 py-2 min-h-14 text-left ${g.on === true ? "border-brass bg-brass-soft" : g.on === "mixed" ? "border-brass-text bg-leaf-2" : "border-rule-strong bg-leaf-2"}`}>
          <span class="flex items-center gap-1.5 font-semibold leading-tight">
            {g.on ? <Lightbulb size={16} class="text-brass-text shrink-0" aria-hidden="true" /> : <LightbulbOff size={16} class="text-ink-3 shrink-0" aria-hidden="true" />}
            <span class="line-clamp-2">{g.name}</span>
          </span>
          <span class="text-sm text-ink-2">{g.count} light{g.count === 1 ? "" : "s"} · {g.on === true ? "on" : g.on === "mixed" ? "some on" : "off"}</span>
        </button>
      ))}
    </div>
  );
}

/** Hundreds of lights are normal on real maps: show the nearest first, with search and paging. */
function LightList() {
  const s = state.value;
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all"); // all | on | off
  const [limit, setLimit] = useState(24);
  const hasSel = s.selPos.length > 0;
  const withDist = useMemo(() => s.lights.map((l) => ({ ...l, dist: distFromSelected(l) })), [s.lights, s.selPos, s.scene]);
  let list = withDist.filter((l) => (show === "all" || (show === "on") === l.on) && (!q || `${l.label} ${l.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  list = hasSel ? [...list].sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9)) : [...list].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const onCount = s.lights.filter((l) => l.on).length;
  return (
    <Section title="Every light" note={`${onCount} on of ${s.lights.length}`} pad={false}>
      <div class="flex flex-wrap gap-2 items-center p-3 border-b border-rule bg-leaf-2">
        <input class="inp flex-1 min-w-48" type="search" placeholder="Search lights or areas" aria-label="Search lights" value={q} onInput={(e) => { setQ(e.currentTarget.value); setLimit(24); }} />
        <Segmented label="Filter lights" value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "on", label: "On" }, { value: "off", label: "Off" }]} />
        <span class="w-full text-sm text-ink-2">{hasSel ? "Nearest to the selected token first" : "Select a token to sort by distance"}</span>
      </div>
      <div class="grid sm:grid-cols-2">
        {list.slice(0, limit).map((l) => (
          <div key={l.id} class={`flex border-b border-rule sm:odd:border-r ${l.on ? "bg-brass-soft" : ""}`}>
            <button type="button" aria-pressed={l.on} class="press flex-1 min-w-0 flex items-center gap-2 text-left px-3 py-2 min-h-12" onClick={() => actNow("light.toggle", { lightId: l.id })}>
              {l.on ? <Lightbulb size={18} class="text-brass-text shrink-0" aria-hidden="true" /> : <LightbulbOff size={18} class="text-ink-3 shrink-0" aria-hidden="true" />}
              <span class="min-w-0">
                <span class="block truncate font-semibold">{l.label}</span>
                <span class="block text-sm text-ink-2">{l.on ? "On" : "Off"}{l.dist != null ? ` · ${l.dist} ${s.scene.gridUnits ?? "ft"}` : ""}</span>
              </span>
            </button>
            <button type="button" class="press w-12 grid place-items-center text-ink-3 border-l border-rule" aria-label={`Pan to ${l.label}`} onClick={() => act("canvas.pan", { x: l.x, y: l.y })}><LocateFixed size={18} /></button>
          </div>
        ))}
      </div>
      {list.length > limit && <div class="p-3"><Btn class="w-full" onClick={() => setLimit(limit + 48)}>Show more ({list.length - limit} left)</Btn></div>}
      {!list.length && <Empty icon={LightbulbOff}>{s.lights.length ? "No light matches." : "This scene has no lights."}</Empty>}
    </Section>
  );
}

function Audio() {
  const s = state.value;
  const [openId, setOpenId] = useState(null);
  const [q, setQ] = useState("");
  const playing = s.playlists.filter((p) => p.playing).length;
  // Big worlds have hundreds of playlists: search names and track names; playing ones first.
  const needle = q.trim().toLowerCase();
  const hit = (p) => !needle || p.name.toLowerCase().includes(needle) || p.sounds.some((t) => t.name.toLowerCase().includes(needle));
  const shown = s.playlists.filter(hit).sort((a, b) => b.playing - a.playing);
  return (
    <div class="grid gap-3">
    <div class="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start">
        <Section title="Playlists" note={playing ? `${playing} playing` : "Silent"} pad={false}
          right={<HoldButton tone="slate" onConfirm={() => actNow("audio.stopAll")}><span class="inline-flex items-center gap-1.5"><Square size={14} aria-hidden="true" />Hold: stop all</span></HoldButton>}>
          {s.playlists.length > 12 && (
            <div class="px-3 pt-3"><input class="inp" type="search" placeholder="Search playlists and tracks" aria-label="Search playlists and tracks" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></div>
          )}
          {s.playlists.length === 0 ? <Empty icon={Music}>This world has no playlists.</Empty> : !shown.length ? <Empty>No playlist or track matches “{q}”.</Empty> : (
            <div class="ruled">
              {shown.map((p) => (
                <div key={p.id} class={p.playing ? "bg-brass-soft" : ""}>
                  <div class="flex items-center gap-2 px-3 py-2 min-h-14">
                    <Btn size="sm" tone={p.playing ? "amber" : "slate"} aria-label={p.playing ? `Stop ${p.name}` : `Play ${p.name}`} onClick={() => actNow("audio.playlist", { playlistId: p.id, play: !p.playing })}>
                      {p.playing ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                    </Btn>
                    <button type="button" class="press flex-1 min-w-0 flex items-center gap-2 text-left min-h-11" aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>
                      <span class="font-semibold truncate">{p.name}</span>
                      <span class="text-sm text-ink-2 shrink-0">{plural(p.sounds.length, "track")}</span>
                      {openId === p.id ? <ChevronUp size={18} class="ml-auto text-ink-3" aria-hidden="true" /> : <ChevronDown size={18} class="ml-auto text-ink-3" aria-hidden="true" />}
                    </button>
                  </div>
                  {openId === p.id && (
                    <div class="px-3 pb-3">
                      <Volume label={`Every track in ${p.name}`} title="All tracks" value={p.sounds.length ? Math.max(...p.sounds.map((t) => t.volume ?? 0.5)) : 0.5}
                        onSet={(v) => act("audio.volume", { playlistId: p.id, volume: v })} />
                      <div class="grid sm:grid-cols-2 gap-1.5 mt-2">
                        {p.sounds.map((t) => (
                          <div key={t.id} class={`rounded border ${t.playing ? "border-brass bg-leaf" : "border-rule bg-leaf-2"}`}>
                            <button type="button" aria-pressed={t.playing} onClick={() => actNow("audio.track", { playlistId: p.id, soundId: t.id, play: !t.playing })}
                              class="press w-full flex items-center gap-2 min-h-11 px-2.5 text-left">
                              {t.playing ? <Square size={14} class="text-brass-text shrink-0" aria-hidden="true" /> : <Play size={14} class="text-ink-3 shrink-0" aria-hidden="true" />}
                              <span class="truncate">{t.name}</span>
                            </button>
                            {t.volume != null && <div class="px-2.5 pb-1.5"><Volume label={`Volume of ${t.name}`} value={t.volume} onSet={(v) => act("audio.volume", { playlistId: p.id, soundId: t.id, volume: v })} /></div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>
        <Section title="Ambient sounds" note="On this scene">
          {s.sounds.length === 0 ? <p class="text-ink-2">No ambient sounds placed on this scene.</p> : (
            <div class="grid grid-cols-2 gap-1.5">
              {s.sounds.map((a) => (
                <button type="button" key={a.id} aria-pressed={a.on} onClick={() => actNow("audio.ambient", { soundId: a.id })}
                  class={`press flex items-center gap-2 rounded border min-h-12 px-3 text-left font-semibold ${a.on ? "border-brass bg-brass-soft" : "border-rule-strong bg-leaf-2"}`}>
                  {a.on ? <Volume2 size={18} class="text-brass-text shrink-0" aria-hidden="true" /> : <VolumeX size={18} class="text-ink-3 shrink-0" aria-hidden="true" />}
                  <span class="truncate">{a.label}</span>
                </button>
              ))}
            </div>
          )}
        </Section>
      </div>
      <SyrinscapePanel />
    </div>
  );
}

function Triggers() {
  const s = state.value;
  const caps = s.capabilities ?? {};
  return (
    <div class="grid gap-3 lg:grid-cols-2 items-start">
      <Section title="Active tiles" note="Monk's Active Tiles">
        {!caps.matt ? <p class="text-ink-2">Monk's Active Tile Triggers is not active in this world.</p>
          : s.tiles.length === 0 ? <p class="text-ink-2">No active tiles on this scene.</p> : (
          <div class="grid sm:grid-cols-2 gap-1.5">
            {s.tiles.map((t) => (
              <button type="button" key={t.id} onClick={() => act("tile.trigger", { tileId: t.id }, { success: `Triggered ${t.label}` })}
                class={`press rounded border p-2 flex items-center gap-2.5 text-left min-h-16 ${t.active ? "border-ox bg-ox-soft" : "border-rule bg-leaf-2 opacity-70"}`}>
                <Img name={t.name} src={t.img} size={40} class="w-10 h-10 rounded shrink-0" />
                <span class="min-w-0">
                  <span class="flex items-center gap-1 font-semibold line-clamp-2"><Zap size={15} class="shrink-0 text-ox-hi" aria-hidden="true" />{t.label}</span>
                  <span class="block text-sm text-ink-2">{t.active ? "Tap to trigger" : "Inactive"}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </Section>
      <Section title="Regions" pad={false}>
        {s.regions.length === 0 ? <p class="p-3 text-ink-2">No regions with behaviors on this scene.</p> : (
          <div class="ruled">
            {s.regions.map((r) => (
              <div key={r.id} class="p-3">
                <div class="flex items-center gap-2 mb-2">
                  <span class="w-3.5 h-3.5 rounded-[2px] border border-rule-strong" style={{ background: r.color }} aria-hidden="true" />
                  <span class="font-semibold flex-1 truncate">{r.name}</span>
                  <Btn size="sm" onClick={() => act("canvas.pan", { x: r.x, y: r.y })}><LocateFixed size={16} aria-hidden="true" />Pan</Btn>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  {r.behaviors.map((b) => (
                    <button type="button" key={b.id} aria-pressed={!b.disabled}
                      onClick={() => actNow("region.behavior", { regionId: r.id, behaviorId: b.id, disabled: "toggle" })}
                      class={`press inline-flex items-center gap-2 rounded border min-h-11 px-3 text-sm font-semibold ${b.disabled ? "border-rule-strong text-ink-2" : "border-ok-fill bg-ok-soft"}`}>
                      <span class={`cap text-xs rounded-[3px] px-1.5 ${b.disabled ? "bg-leaf-3 text-ink-2" : "bg-ok-fill text-white"}`}>{b.disabled ? "Off" : "On"}</span>
                      {b.name} {behaviorWord(b.type) && behaviorWord(b.type).toLowerCase() !== String(b.name).toLowerCase() && <span class="text-ink-3 font-normal">{behaviorWord(b.type)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/** A volume slider that sends once, when you let go (every player hears the change). */
function Volume({ value, onSet, label, title }) {
  const [v, setV] = useState(null); // while dragging
  const shown = v ?? value ?? 0.5;
  return (
    <label class="flex items-center gap-2 min-h-11">
      {title && <span class="text-sm font-semibold text-ink-2 shrink-0">{title}</span>}
      <Volume2 size={16} class="text-ink-3 shrink-0" aria-hidden="true" />
      <input type="range" min="0" max="1" step="0.05" class="flex-1 accent-[var(--brass)] min-h-8" aria-label={label} value={shown}
        onInput={(e) => setV(Number(e.currentTarget.value))}
        onChange={(e) => { const n = Number(e.currentTarget.value); setV(null); onSet(n); }} />
      <span class="num text-sm w-10 text-right">{Math.round(shown * 100)}%</span>
    </label>
  );
}

/** Scene Transitions: a title card for everyone, optionally moving to a scene. */
function TitleCard({ scene, onClose }) {
  const [text, setText] = useState(scene ? `<h1>${scene.name}</h1>` : "");
  const [secs, setSecs] = useState(4);
  const go = async () => { const ok = await act("scene.transition", { sceneId: scene?.id ?? "", text, seconds: secs }, { success: "Title card shown" }); if (ok) onClose(); };
  return (
    <Drawer open onClose={onClose} title={scene ? `Title card · ${scene.name}` : "Title card"}>
      <p class="text-ink-2 mb-3">Everyone sees the card over the scene's image, then {scene ? `moves to ${scene.name}` : "goes back to the game"}. Players can click to skip it.</p>
      <label class="block mb-3"><span class="cap text-ink-2 block mb-1">Text (HTML allowed)</span>
        <textarea class="inp !h-28" value={text} onInput={(e) => setText(e.currentTarget.value)} /></label>
      <label class="flex items-center gap-2 mb-4"><span class="cap text-ink-2">Seconds on screen</span>
        <input class="inp !w-20 text-center num" inputMode="numeric" value={secs} onInput={(e) => setSecs(Number(e.currentTarget.value.replace(/\D/g, "")) || 4)} /></label>
      <HoldButton tone="red" class="!min-h-12" onConfirm={go}>Hold: show to everyone</HoldButton>
    </Drawer>
  );
}

function Scenes() {
  // Big scenes take Foundry a few seconds to draw: the button says so until the deck sees the new scene.
  const [opening, setOpening] = useState(null);
  const viewedNow = state.value.scene?.id;
  useEffect(() => { if (opening && viewedNow === opening) setOpening(null); }, [viewedNow, opening]);
  useEffect(() => { if (!opening) return undefined; const t = setTimeout(() => setOpening(null), 20_000); return () => clearTimeout(t); }, [opening]);
  const view = async (sc) => { setOpening(sc.id); const r = await act("scene.view", { sceneId: sc.id }); if (!r && state.value.scene?.id !== sc.id) setOpening(null); };
  const s = state.value;
  const [card, setCard] = useState(null);
  const [q, setQ] = useState("");
  const list = s.scenes.filter((sc) => !q || sc.name.toLowerCase().includes(q.toLowerCase()) || sc.folder?.toLowerCase().includes(q.toLowerCase()));
  // The navigation bar's scenes first, then every other scene by folder (the module sends them in that order).
  const byLabel = new Map();
  for (const sc of list) {
    const label = sc.nav !== false ? "In the navigation bar" : sc.folder ?? "Not in a folder";
    if (!byLabel.has(label)) byLabel.set(label, []);
    byLabel.get(label).push(sc);
  }
  const groups = [...byLabel].map(([label, items]) => ({ label, items }));
  const sceneCard = (sc) => (
    <div key={sc.id} class={`rounded overflow-hidden border ${sc.active ? "border-brass ring-2 ring-brass" : sc.viewed ? "border-ink" : "border-rule"} bg-leaf-2`}>
      <div class="relative">
        <Img src={sc.thumb} size={320} class="w-full aspect-video" />
        {(sc.active || sc.viewed) && (
          <span class="absolute top-1.5 left-1.5 flex gap-1">
            {sc.active && <span class="cap text-xs bg-brass text-brass-ink rounded-[3px] px-1.5 py-0.5">Players here</span>}
            {sc.viewed && <span class="cap text-xs bg-ink text-leaf rounded-[3px] px-1.5 py-0.5">You're viewing</span>}
          </span>
        )}
      </div>
      <div class="p-2">
        <div class="font-semibold truncate">{sc.name}</div>
        <div class="flex gap-1.5 mt-2">
          <Btn size="sm" class="flex-1" disabled={opening === sc.id} aria-busy={opening === sc.id} onClick={() => view(sc)}>
            {opening === sc.id ? <><RefreshCw size={16} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Opening…</> : <><Eye size={16} aria-hidden="true" />View</>}
          </Btn>
          {!sc.active && <HoldButton class="flex-1" onConfirm={() => act("scene.activate", { sceneId: sc.id }, { success: `Activated ${sc.name}` })}>Hold: activate</HoldButton>}
        </div>
        {s.capabilities?.transitions && <Btn size="sm" class="w-full mt-1.5" onClick={() => setCard(sc)}>Title card…</Btn>}
      </div>
    </div>
  );
  return (
    <Section title="Scenes" note={`${s.scenes.length}`} right={<input class="inp !w-56 !py-1 !text-sm" type="search" placeholder="Search scenes or folders" aria-label="Search scenes" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}>
      {groups.map((g) => (
        <section key={g.label} class="mb-4 last:mb-0" aria-label={g.label}>
          {groups.length > 1 && <h3 class="cap text-sm text-ink-2 mb-2">{g.label} <span class="text-ink-3">{g.items.length}</span></h3>}
          <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {g.items.map(sceneCard)}
          </div>
        </section>
      ))}
      {!list.length && <Empty>No scene matches “{q}”.</Empty>}
      {card && <TitleCard scene={card} onClose={() => setCard(null)} />}
    </Section>
  );
}

/** Region behaviour types in words; unknown (module-specific) types are left out rather than shown as code. */
const BEHAVIOR_WORDS = {
  teleportToken: "Teleport", pauseGame: "Pause game", executeMacro: "Run macro", executeScript: "Run script",
  suppressWeather: "No weather", adjustDarknessLevel: "Darkness", displayScrollingText: "Floating text",
  toggleBehavior: "Toggle behaviour", modifyMovementCost: "Movement cost", changeLevel: "Change level",
};
const behaviorWord = (type) => BEHAVIOR_WORDS[type] ?? null;
