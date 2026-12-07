// Edit one mood: what it sets, part by part. Every part can be left alone (null), which is the default.
import { useEffect, useState } from "preact/hooks";
import { Check, Play, Camera, Search, Music, Lightbulb, Volume2, Loader2 } from "lucide-preact";
import { state, act, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Segmented, Slider, IconGrid, ColorRow } from "./ui.jsx";
import { HoldButton } from "./DeckButton.jsx";
import { EffectPicker } from "./EffectPicker.jsx";
import { moodSequence, moodSummary, playingTracks } from "../lib/mood.js";
import { sequenceToast } from "../lib/sequence.js";
import { ICON_NAMES } from "../lib/icons.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One part of a mood: a "Leave alone / Set" switch, and its controls once set. */
function Part({ title, set, onSet, note, children }) {
  return (
    <section class="border-t border-rule pt-4">
      <div class="flex flex-wrap items-center gap-3 mb-2">
        <h3 class="cap text-lg flex-1">{title}</h3>
        <Segmented label={title} value={set} onChange={onSet} options={[{ value: false, label: "Leave alone" }, { value: true, label: "Set" }]} />
      </div>
      {note && <p class="text-sm text-ink-2 mb-2">{note}</p>}
      {set && children}
    </section>
  );
}

const chip = (on) => `press inline-flex items-center gap-1.5 rounded border min-h-11 px-3 text-sm font-semibold ${on ? "border-brass bg-brass-soft" : "border-rule-strong bg-leaf-2 text-ink-2"}`;

export function MoodEditor({ mood, isNew, onSave, onDelete, onClose }) {
  const [m, setM] = useState(mood);
  const [iconQ, setIconQ] = useState("");
  const [weather, setWeather] = useState(null);
  const [jq, setJq] = useState("");
  const [journals, setJournals] = useState(null);
  const s = state.value;
  const caps = s.capabilities ?? {};
  const set = (patch) => setM({ ...m, ...patch });
  useEffect(() => { setM(mood); }, [mood?.id]);
  useEffect(() => {
    if (!caps.fxmaster || !m?.weather || weather) return;
    request("weather.list").then(setWeather).catch(() => setWeather({ presets: [], active: [] }));
  }, [caps.fxmaster, !!m?.weather]);
  useEffect(() => {
    if (!m?.journal || jq.trim().length < 2) { setJournals(null); return; }
    const h = setTimeout(() => request("journal.search", { query: jq, limit: 20 }).then(setJournals).catch(() => setJournals([])), 250);
    return () => clearTimeout(h);
  }, [jq, !!m?.journal]);
  if (!m) return null;

  const onScene = !m.sceneId || m.sceneId === s.scene?.id;
  const sceneNote = !m.sceneId ? null : onScene ? null : `These lights and sounds belong to ${m.sceneName ?? "another scene"}. View that scene in Foundry to record them again.`;
  const audio = m.audio ?? { tracks: [], playlists: [], stopOthers: true };
  const hasTrack = (p, t) => audio.tracks.some((x) => x.playlistId === p.id && x.soundId === t.id);
  const hasWhole = (p) => audio.playlists.some((x) => x.playlistId === p.id);
  const setAudio = (patch) => set({ audio: { ...audio, ...patch } });
  const toggleTrack = (p, t) => setAudio({ tracks: hasTrack(p, t) ? audio.tracks.filter((x) => !(x.playlistId === p.id && x.soundId === t.id)) : [...audio.tracks, { playlistId: p.id, soundId: t.id, name: t.name }] });
  const toggleWhole = (p) => setAudio({ playlists: hasWhole(p) ? audio.playlists.filter((x) => x.playlistId !== p.id) : [...audio.playlists, { playlistId: p.id, name: p.name }] });
  const groupState = (g) => (m.lightGroups ?? []).find((x) => x.group === g.name && x.kind === g.kind)?.on;
  const setGroup = (g, v) => {
    const rest = (m.lightGroups ?? []).filter((x) => !(x.group === g.name && x.kind === g.kind));
    set({ lightGroups: v === "leave" ? rest : [...rest, { group: g.name, kind: g.kind, on: v === "on" }] });
  };
  const presets = weather?.presets ?? [];
  const wantWeather = new Set(m.weather?.presets ?? []);
  const tryIt = async () => {
    const r = await act("sequence.run", moodSequence(m, { sceneId: s.scene?.id ?? null }));
    if (r) { const t = sequenceToast(r, m.name); toast(t.text, t.kind, t.kind === "ok" ? 1800 : 5000); }
  };
  const save = () => {
    if (!m.name.trim()) return toast("Give the mood a name", "error");
    onSave({ ...m, name: m.name.trim().slice(0, 40) });
  };
  const icons = ICON_NAMES.filter((n) => !iconQ || n.includes(iconQ.toLowerCase()));

  return (
    <Drawer open onClose={onClose} title={isNew ? "New mood" : `Edit “${mood.name}”`} wide>
      <div class="flex flex-col gap-4">
        <p class="text-ink-2">{moodSummary(m)}</p>
        <label class="flex flex-col gap-1.5"><span class="cap text-ink-2">Name</span>
          <input class="inp" value={m.name} maxLength={40} onInput={(e) => set({ name: e.currentTarget.value })} />
        </label>
        <details class="border border-rule rounded">
          <summary class="cursor-pointer px-3 min-h-11 flex items-center cap text-ink-2">Icon and colour (for its key)</summary>
          <div class="p-3 pt-0 flex flex-col gap-3">
            <input class="inp" type="search" aria-label="Search icons" placeholder="Search icons" value={iconQ} onInput={(e) => setIconQ(e.currentTarget.value)} />
            <IconGrid icons={icons} value={m.icon} onChange={(icon) => set({ icon })} />
            <ColorRow value={m.color} onChange={(color) => set({ color })} />
          </div>
        </details>

        <Part title="Scene" set={!!m.sceneId} onSet={(v) => set(v ? { sceneId: s.scene?.id ?? null, sceneName: s.scene?.name ?? null } : { sceneId: null, sceneName: null, switchScene: false })}
          note={m.sceneId ? null : "Any scene. Lights and ambient sounds are recorded by id, so link the mood to a scene to keep them."}>
          <div class="flex flex-col gap-2">
            <p>Linked to <b>{m.sceneName ?? "a scene"}</b>{m.sceneId === s.scene?.id ? " (the scene you're viewing)" : ""}.</p>
            {m.sceneId !== s.scene?.id && s.scene && <Btn size="sm" class="self-start" onClick={() => set({ sceneId: s.scene.id, sceneName: s.scene.name })}>Link to {s.scene.name} instead</Btn>}
            <label class="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={!!m.switchScene} onChange={(e) => set({ switchScene: e.currentTarget.checked })} />
              <span><span class="font-semibold">Switch to this scene first</span>
                <span class="block text-sm text-ink-2">Views the scene on the GM screen, waits for it to load, then sets the rest. Players stay where they are.</span></span>
            </label>
          </div>
        </Part>

        <Part title="Darkness" set={m.darkness != null} onSet={(v) => set({ darkness: v ? (s.scene?.darkness ?? 0) : null })}>
          <Slider value={m.darkness ?? 0} onCommit={(darkness) => set({ darkness })} label="Level" />
        </Part>

        <Part title="Lights" set={m.lightsOn != null || (m.lightGroups ?? []).length > 0}
          onSet={(v) => set(v ? { lightsOn: onScene ? s.lights.filter((l) => l.on).map((l) => l.id) : [] } : { lightsOn: null, lightGroups: [] })} note={sceneNote}>
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <Segmented label="Which lights" value={m.lightsOn != null} onChange={(v) => set({ lightsOn: v ? s.lights.filter((l) => l.on).map((l) => l.id) : null })}
                options={[{ value: true, label: "Exactly as recorded" }, { value: false, label: "Only the groups below" }]} />
              {m.lightsOn != null && onScene && <Btn size="sm" onClick={() => set({ lightsOn: s.lights.filter((l) => l.on).map((l) => l.id) })}><Camera size={15} aria-hidden="true" />Record lights now</Btn>}
            </div>
            {m.lightsOn != null && <p class="text-sm text-ink-2 inline-flex items-center gap-1.5"><Lightbulb size={15} aria-hidden="true" />{plural(m.lightsOn.length, "light")} on, every other light off.</p>}
            {s.lightGroups.length > 0 && (
              <div class="ruled border border-rule rounded">
                {s.lightGroups.map((g) => {
                  const v = groupState(g);
                  return (
                    <div key={g.kind + g.name} class="flex flex-wrap items-center gap-2 px-3 py-1.5 min-h-12">
                      <span class="flex-1 min-w-32 font-semibold truncate">{g.name}<span class="text-sm text-ink-3 font-normal"> · {g.kind === "area" ? "area" : "group"}</span></span>
                      <Segmented label={`${g.name} in this mood`} value={v === undefined ? "leave" : v ? "on" : "off"} onChange={(x) => setGroup(g, x)}
                        options={[{ value: "leave", label: "Leave" }, { value: "on", label: "On" }, { value: "off", label: "Off" }]} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Part>

        <Part title="Ambient sounds" set={m.ambientOn != null} onSet={(v) => set({ ambientOn: v ? (onScene ? s.sounds.filter((a) => a.on).map((a) => a.id) : []) : null })} note={sceneNote}>
          <div class="flex flex-wrap items-center gap-3">
            {onScene && <Btn size="sm" onClick={() => set({ ambientOn: s.sounds.filter((a) => a.on).map((a) => a.id) })}><Camera size={15} aria-hidden="true" />Record ambient sounds now</Btn>}
            <span class="text-sm text-ink-2 inline-flex items-center gap-1.5"><Volume2 size={15} aria-hidden="true" />{plural(m.ambientOn?.length ?? 0, "ambient sound")} on, the rest off.</span>
          </div>
        </Part>

        <Part title="Music" set={m.audio != null} onSet={(v) => set({ audio: v ? { tracks: playingTracks(s), playlists: [], stopOthers: true } : null })}>
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-3">
              <Btn size="sm" onClick={() => setAudio({ tracks: playingTracks(s), playlists: [] })}><Camera size={15} aria-hidden="true" />Use what's playing now</Btn>
              <label class="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" class="w-6 h-6 accent-[var(--ox)]" checked={audio.stopOthers !== false} onChange={(e) => setAudio({ stopOthers: e.currentTarget.checked })} />
                <span class="font-semibold">Stop everything else</span>
              </label>
            </div>
            <p class="text-sm text-ink-2">Tracks that are already playing keep playing; they never restart.</p>
            {s.playlists.length === 0 ? <p class="text-ink-2">This world has no playlists.</p> : (
              <div class="ruled border border-rule rounded max-h-80 scroll-y">
                {s.playlists.filter((p) => p.sounds.length).map((p) => (
                  <div key={p.id} class="p-2.5">
                    <div class="flex flex-wrap items-center gap-2 mb-1.5">
                      <Music size={16} class="text-ink-3" aria-hidden="true" />
                      <span class="font-semibold flex-1 truncate">{p.name}</span>
                      <button type="button" aria-pressed={hasWhole(p)} onClick={() => toggleWhole(p)} class={chip(hasWhole(p))}>Whole playlist</button>
                    </div>
                    {!hasWhole(p) && (
                      <div class="flex flex-wrap gap-1.5">
                        {p.sounds.map((t) => <button type="button" key={t.id} aria-pressed={hasTrack(p, t)} onClick={() => toggleTrack(p, t)} class={chip(hasTrack(p, t))}>{t.name}</button>)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Part>

        {caps.fxmaster && (
          <Part title="Weather" set={m.weather != null} onSet={(v) => set({ weather: v ? { presets: weather?.active ?? [] } : null })} note="FXMaster presets on the scene being viewed. Presets already running keep running.">
            {!weather ? <p class="text-ink-2 inline-flex items-center gap-2"><Loader2 size={16} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Loading presets…</p> : (
              <div class="flex flex-col gap-2">
                <Btn size="sm" class="self-start" onClick={() => request("weather.list").then((w) => { setWeather(w); set({ weather: { presets: w.active } }); }).catch((e) => toast(e.message, "error"))}><Camera size={15} aria-hidden="true" />Use what's running now</Btn>
                <div class="flex flex-wrap gap-1.5">
                  {presets.map((p) => {
                    const on = wantWeather.has(p.name);
                    return <button type="button" key={p.name} aria-pressed={on} class={chip(on)}
                      onClick={() => set({ weather: { presets: on ? [...wantWeather].filter((x) => x !== p.name) : [...wantWeather, p.name] } })}>{p.label}</button>;
                  })}
                </div>
                <p class="text-sm text-ink-2">{wantWeather.size ? `${plural(wantWeather.size, "preset")} on, the rest off.` : "Clears all weather."}</p>
              </div>
            )}
          </Part>
        )}

        {caps.sequencer && (
          <Part title="Effect" set={m.fx != null} onSet={(v) => set({ fx: v ? { file: "", at: "center", scale: 1, persist: true } : null })}
            note="A Sequencer effect. Start from a mood idea or browse the library; the mood's previous effect is stopped first.">
            <div class="grid sm:grid-cols-2 gap-3">
              <div class="sm:col-span-2">
                <EffectPicker file={m.fx?.file ?? ""} at={m.fx?.at === "selected" ? "selected" : "center"} scale={m.fx?.scale ?? 1}
                  onPick={(file) => setM((cur) => ({ ...cur, fx: { ...cur.fx, file } }))} />
              </div>
              <div class="flex flex-col gap-1.5"><span class="text-sm text-ink-2">Play at</span>
                <Segmented label="Play at" value={m.fx?.at === "selected" ? "selected" : "center"} onChange={(at) => set({ fx: { ...m.fx, at } })}
                  options={[{ value: "center", label: "Middle of the map" }, { value: "selected", label: "Selected token" }]} />
              </div>
              <label class="flex flex-col gap-1.5"><span class="text-sm text-ink-2">Scale</span>
                <input class="inp" type="number" inputMode="decimal" step="0.1" min="0.1" value={m.fx?.scale ?? 1} onInput={(e) => set({ fx: { ...m.fx, scale: Number(e.currentTarget.value) || 1 } })} />
              </label>
              <label class="flex items-center gap-2 cursor-pointer sm:col-span-2">
                <input type="checkbox" class="w-6 h-6 accent-[var(--ox)]" checked={!!m.fx?.persist} onChange={(e) => set({ fx: { ...m.fx, persist: e.currentTarget.checked } })} />
                <span class="font-semibold">Keep it running until another mood replaces it</span>
              </label>
            </div>
          </Part>
        )}

        <Part title="Journal" set={m.journal != null} onSet={(v) => set({ journal: v ? { uuid: "", name: "" } : null })} note="Shown to the players when the mood is applied.">
          <div class="flex flex-col gap-2">
            {m.journal?.uuid && <p>Shows <b>{m.journal.name}</b>.</p>}
            <div class="relative">
              <Search size={18} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
              <input class="inp !pl-10" type="search" aria-label="Search journals" placeholder="Search journals" value={jq} onInput={(e) => setJq(e.currentTarget.value)} />
            </div>
            {journals && (
              <div class="ruled border border-rule rounded max-h-56 scroll-y">
                {journals.length ? journals.flatMap((j) => [{ uuid: j.uuid, name: j.name, sub: j.folder }, ...j.pages.map((p) => ({ uuid: p.uuid, name: `${j.name}: ${p.name}`, sub: "Page" }))]).map((o) => (
                  <button type="button" key={o.uuid} aria-pressed={m.journal?.uuid === o.uuid} onClick={() => set({ journal: { uuid: o.uuid, name: o.name } })}
                    class={`press w-full flex items-center gap-2 text-left px-3 min-h-11 ${m.journal?.uuid === o.uuid ? "bg-brass-soft font-semibold" : ""}`}>
                    <span class="truncate flex-1">{o.name}</span>{o.sub && <span class="text-sm text-ink-3">{o.sub}</span>}
                  </button>
                )) : <p class="p-3 text-ink-2">No journal matches “{jq}”.</p>}
              </div>
            )}
          </div>
        </Part>

        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="red" size="lg" onClick={save}><Check size={18} aria-hidden="true" />Save mood</Btn>
          <Btn size="lg" onClick={tryIt}><Play size={16} aria-hidden="true" />Try it</Btn>
          <div class="flex-1" />
          {!isNew && <HoldButton class="min-h-11" onConfirm={onDelete}>Hold: delete mood</HoldButton>}
        </div>
      </div>
    </Drawer>
  );
}
