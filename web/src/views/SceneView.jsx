import { useState } from "preact/hooks";
import { useMemo } from "preact/hooks";
import { state, act, distFromSelected } from "../store.js";
import { actNow } from "../lib/optimistic.js";
import { Btn, Empty, Section, Slider, Segmented, Img } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { Weather, Effects } from "./FxViews.jsx";

const SUBTABS = [
  { value: "doors", label: "Doors" },
  { value: "lights", label: "Lights" },
  { value: "audio", label: "Audio" },
  { value: "triggers", label: "Triggers" },
  { value: "weather", label: "Weather", cap: "fxmaster" },
  { value: "effects", label: "Effects", cap: "sequencer" },
  { value: "scenes", label: "Scenes" },
];

export function SceneView() {
  const s = state.value;
  const [saved, setSub] = useState(() => localStorage.getItem("ftd.scenetab") ?? "doors");
  const choose = (v) => { setSub(v); localStorage.setItem("ftd.scenetab", v); };
  const tabs = SUBTABS.filter((t) => !t.cap || s.capabilities?.[t.cap]);
  const sub = tabs.some((t) => t.value === saved) ? saved : "doors";
  if (!s.scene) return <Empty>No active scene on the GM's canvas.</Empty>;
  return (
    <div class="p-3">
      <div class="flex flex-wrap items-center gap-3 mb-4">
        <h2 class="text-xl font-bold flex-1 truncate">{s.scene.name}</h2>
        <Segmented value={sub} onChange={choose} options={tabs} />
      </div>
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

const DOOR_TONE = { open: "emerald", closed: "slate", locked: "red" };

function Doors() {
  const s = state.value;
  const [near, setNear] = useState(true);
  const hasSel = s.selPos.length > 0;
  let doors = useMemo(() => s.doors.map((d) => ({ ...d, dist: distFromSelected(d) })), [s.doors, s.selPos, s.scene]);
  if (near && hasSel) doors = [...doors].sort((a, b) => a.dist - b.dist).slice(0, 12);
  else doors = [...doors].sort((a, b) => (a.label ?? "").localeCompare(b.label ?? ""));

  const setDoor = (d, st) => actNow("door.set", { wallId: d.id, state: st });

  return (
    <div>
      <div class="flex flex-wrap gap-2 mb-3 items-center">
        <Segmented value={near && hasSel ? "near" : "all"} onChange={(v) => setNear(v === "near")}
          options={[{ value: "near", label: hasSel ? "Nearest to selected" : "Nearest (select a token)" }, { value: "all", label: `All (${s.doors.length})` }]} />
        <div class="flex-1" />
        <HoldButton tone="slate" onConfirm={() => actNow("door.all", { state: "closed" })}>Hold: close all</HoldButton>
        <HoldButton onConfirm={() => actNow("door.all", { state: "locked" })}>Hold: lock all</HoldButton>
      </div>
      {doors.length === 0 ? <Empty>No doors on this scene.</Empty> : (
        <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {doors.map((d) => {
            const st = d.state;
            return (
              <div key={d.id} class="rounded-xl border border-slate-700 bg-slate-900 p-2.5">
                <div class="flex items-center gap-2 mb-2">
                  <span class="text-lg">{d.type === "secret" ? "🕵️" : "🚪"}</span>
                  <button type="button" class="flex-1 text-left truncate font-semibold" title="Pan the GM view to this door" onClick={() => act("canvas.pan", { x: d.x, y: d.y })}>
                    {d.label} <span class="text-slate-500 text-xs">⌖</span>
                  </button>
                  {d.dist != null && <span class="text-xs text-slate-400 tabular-nums">{d.dist} {s.scene.gridUnits ?? "ft"}</span>}
                </div>
                <div class="flex gap-1.5">
                  {["open", "closed", "locked"].map((x) => (
                    <Btn key={x} size="sm" class="flex-1 capitalize" tone={st === x ? DOOR_TONE[x] : "slate"} active={st === x} onClick={() => setDoor(d, x)}>{x}</Btn>
                  ))}
                </div>
                {d.type === "secret" && (
                  <Btn size="sm" tone="violet" class="w-full mt-1.5" onClick={() => actNow("door.reveal", { wallId: d.id }, { success: "Secret door revealed" })}>Reveal secret door</Btn>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Lights() {
  const s = state.value;
  const dark = s.scene.darkness ?? 0;
  return (
    <div>
      <Section title="Darkness">
        <Slider value={dark} onCommit={(value) => actNow("scene.darkness", { value })} label="Level" />
        <div class="flex gap-2 mt-2">
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <Btn key={v} size="sm" active={Math.abs(dark - v) < 0.01} onClick={() => actNow("scene.darkness", { value: v, animate: true })}>{v * 100}%</Btn>
          ))}
        </div>
      </Section>
      <Section title="Light groups" right={<>
        <Btn size="sm" tone="amber" onClick={() => actNow("light.all", { on: true })}>All on</Btn>
        <HoldButton tone="slate" onConfirm={() => actNow("light.all", { on: false })}>Hold: snuff all</HoldButton>
      </>}>
        <GroupGrid groups={s.lightGroups.filter((g) => g.kind !== "area")}
          empty="Tag lights with Tagger (or the light's “Touch Deck group” field) for groups like “Torchlight” or “Alarm”." />
      </Section>
      {s.lightGroups.some((g) => g.kind === "area") && (
        <Section title="Areas · from your map notes">
          <GroupGrid groups={s.lightGroups.filter((g) => g.kind === "area")} />
        </Section>
      )}
      <LightList />
    </div>
  );
}

function GroupGrid({ groups, empty }) {
  if (!groups.length) return empty ? <div class="text-sm text-slate-500">{empty}</div> : null;
  return (
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
      {groups.map((g) => (
        <button type="button" key={g.kind + g.name} onClick={() => actNow("light.group", { group: g.name, kind: g.kind, on: "toggle" })}
          class={`press rounded-xl border-2 px-3 py-2 min-h-14 text-left ${g.on === true ? "border-amber-400 bg-amber-800/50" : g.on === "mixed" ? "border-amber-700 bg-stone-800" : "border-slate-700 bg-slate-900"}`}>
          <span class="block font-semibold text-sm leading-tight line-clamp-2">{g.on === true ? "💡" : g.on === "mixed" ? "◐" : "🌑"} {g.name}</span>
          <span class="text-xs text-slate-400">{g.count} light{g.count === 1 ? "" : "s"}{g.on === "mixed" ? " · some on" : ""}</span>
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
  list = hasSel ? [...list].sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9)) : [...list].sort((a, b) => a.label.localeCompare(b.label));
  const onCount = s.lights.filter((l) => l.on).length;
  return (
    <Section title={`Lights (${onCount} on / ${s.lights.length})`}>
      <div class="flex flex-wrap gap-2 mb-3 items-center">
        <input class="inp !w-60" type="search" placeholder="Search lights or areas" value={q} onInput={(e) => { setQ(e.currentTarget.value); setLimit(24); }} />
        <Segmented value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "on", label: "On" }, { value: "off", label: "Off" }]} />
        <span class="text-xs text-slate-500">{hasSel ? "Nearest to selected token first" : "Select a token to sort by distance"}</span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {list.slice(0, limit).map((l) => (
          <div key={l.id} class={`flex rounded-xl border ${l.on ? "border-amber-500/70 bg-amber-900/30" : "border-slate-700 bg-slate-900"}`}>
            <button type="button" class="press flex-1 min-w-0 text-left px-3 py-2 min-h-12" onClick={() => actNow("light.toggle", { lightId: l.id })}>
              <span class="block truncate text-sm font-semibold">{l.on ? "💡" : "🌑"} {l.label}</span>
              {l.dist != null && <span class="text-xs text-slate-400">{l.dist} {s.scene.gridUnits ?? "ft"}</span>}
            </button>
            <button type="button" class="press px-3 text-slate-400 border-l border-slate-700/70" title="Pan to light" onClick={() => act("canvas.pan", { x: l.x, y: l.y })}>⌖</button>
          </div>
        ))}
      </div>
      {list.length > limit && <Btn class="mt-3 w-full" onClick={() => setLimit(limit + 48)}>Show more ({list.length - limit} left)</Btn>}
      {!list.length && <div class="text-sm text-slate-500">No lights match.</div>}
    </Section>
  );
}

function Audio() {
  const s = state.value;
  const [openId, setOpenId] = useState(null);
  return (
    <div>
      <Section title="Playlists" right={<HoldButton onConfirm={() => actNow("audio.stopAll")}>⏹ Hold: stop all</HoldButton>}>
        {s.playlists.length === 0 ? <div class="text-sm text-slate-500">No playlists.</div> : (
          <div class="flex flex-col gap-2">
            {s.playlists.map((p) => (
              <div key={p.id} class="rounded-xl border border-slate-700 bg-slate-900">
                <div class="flex items-center gap-2 p-2">
                  <Btn size="sm" tone={p.playing ? "emerald" : "slate"} onClick={() => actNow("audio.playlist", { playlistId: p.id, play: !p.playing })}>{p.playing ? "⏹" : "▶"}</Btn>
                  <button type="button" class="flex-1 text-left font-semibold truncate" onClick={() => setOpenId(openId === p.id ? null : p.id)}>
                    {p.name} <span class="text-xs text-slate-400">{p.sounds.length} tracks {openId === p.id ? "▴" : "▾"}</span>
                  </button>
                </div>
                {openId === p.id && (
                  <div class="grid sm:grid-cols-2 gap-1.5 p-2 pt-0">
                    {p.sounds.map((t) => (
                      <Btn key={t.id} size="sm" tone={t.playing ? "emerald" : "slate"} onClick={() => actNow("audio.track", { playlistId: p.id, soundId: t.id, play: !t.playing })}>
                        <span class="truncate block text-left">{t.playing ? "⏹" : "▶"} {t.name}</span>
                      </Btn>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Ambient sounds on this scene">
        {s.sounds.length === 0 ? <div class="text-sm text-slate-500">None.</div> : (
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {s.sounds.map((a) => (
              <Btn key={a.id} tone={a.on ? "sky" : "slate"} onClick={() => actNow("audio.ambient", { soundId: a.id })}>
                <span class="truncate block">{a.on ? "🔊" : "🔇"} {a.label}</span>
              </Btn>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function Triggers() {
  const s = state.value;
  const caps = s.capabilities ?? {};
  return (
    <div>
      <Section title="Active Tiles (Monk's Active Tiles)">
        {!caps.matt ? <div class="text-sm text-slate-500">Monk's Active Tile Triggers is not active in this world.</div>
          : s.tiles.length === 0 ? <div class="text-sm text-slate-500">No active tiles on this scene.</div> : (
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {s.tiles.map((t) => (
              <button type="button" key={t.id} onClick={() => act("tile.trigger", { tileId: t.id }, { success: `Triggered ${t.label}` })}
                class={`press rounded-xl border-2 ${t.active ? "border-red-500 bg-red-950/50" : "border-slate-700 bg-slate-900 opacity-60"} p-2 flex items-center gap-2 text-left min-h-16`}>
                <Img src={t.img} size={40} class="w-10 h-10 rounded shrink-0" />
                <span class="font-semibold text-sm line-clamp-2">⚡ {t.label}</span>
              </button>
            ))}
          </div>
        )}
      </Section>
      <Section title="Regions">
        {s.regions.length === 0 ? <div class="text-sm text-slate-500">No regions with behaviors on this scene.</div> : (
          <div class="flex flex-col gap-2">
            {s.regions.map((r) => (
              <div key={r.id} class="rounded-xl border border-slate-700 bg-slate-900 p-2.5">
                <div class="flex items-center gap-2 mb-2">
                  <span class="w-3 h-3 rounded-full" style={{ background: r.color }} />
                  <span class="font-semibold flex-1 truncate">{r.name}</span>
                  <Btn size="sm" onClick={() => act("canvas.pan", { x: r.x, y: r.y })}>Pan</Btn>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  {r.behaviors.map((b) => (
                    <Btn key={b.id} size="sm" tone={b.disabled ? "slate" : "emerald"}
                      onClick={() => actNow("region.behavior", { regionId: r.id, behaviorId: b.id, disabled: "toggle" })}>
                      {b.disabled ? "○" : "●"} {b.name} <span class="opacity-60 text-xs">{b.type}</span>
                    </Btn>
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

function Scenes() {
  const s = state.value;
  const [q, setQ] = useState("");
  const list = s.scenes.filter((sc) => !q || sc.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
    <input class="inp !w-72 mb-3" type="search" placeholder={`Search ${s.scenes.length} scenes`} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {list.map((sc) => (
        <div key={sc.id} class={`rounded-xl overflow-hidden border-2 ${sc.active ? "border-amber-400" : sc.viewed ? "border-sky-500" : "border-slate-700"} bg-slate-900`}>
          <Img src={sc.thumb} size={320} class="w-full aspect-video" />
          <div class="p-2">
            <div class="font-semibold text-sm truncate">{sc.name}</div>
            <div class="flex gap-1.5 mt-2">
              <Btn size="sm" class="flex-1" onClick={() => act("scene.view", { sceneId: sc.id })}>View</Btn>
              {sc.active ? <Btn size="sm" tone="amber" class="flex-1" disabled>Active</Btn>
                : <HoldButton tone="amber" class="flex-1" onConfirm={() => act("scene.activate", { sceneId: sc.id }, { success: `Activated ${sc.name}` })}>Hold: activate</HoldButton>}
            </div>
          </div>
        </div>
      ))}
    </div>
    </div>
  );
}
