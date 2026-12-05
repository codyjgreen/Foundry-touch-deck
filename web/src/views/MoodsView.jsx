// Scene tab, Moods: saved looks and sounds (darkness, lights, ambient, music, weather, an effect, a journal).
// Tap a mood to apply it; capture the scene as it is now; turn a mood into a deck key.
import { useState } from "preact/hooks";
import { Camera, Pencil, Plus, Sparkles, Check, X, LayoutGrid } from "lucide-preact";
import { state, deck, toast, deckPage } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Empty, Section, COLORS, thumb } from "../components/ui.jsx";
import { runButton } from "../components/DeckButton.jsx";
import { MoodEditor } from "../components/MoodEditor.jsx";
import { mutate, addKey, uid } from "../lib/deckEdit.js";
import { captureMood, emptyMood, moodMatch, moodSummary } from "../lib/mood.js";
import { moodButton } from "../lib/pageBuilders.js";
import { iconFor, isImageIcon } from "../lib/icons.js";

const INCLUDE = [
  { key: "scene", label: "Link to this scene" },
  { key: "darkness", label: "Darkness" },
  { key: "lights", label: "Which lights are on" },
  { key: "ambient", label: "Ambient sounds" },
  { key: "audio", label: "Music playing now" },
  { key: "weather", label: "Weather", cap: "fxmaster" },
];

export function MoodsView() {
  const s = state.value;
  const moods = deck.value?.moods ?? [];
  const [editing, setEditing] = useState(null); // { mood, isNew }
  const [capturing, setCapturing] = useState(null); // { name, include }
  const caps = s.capabilities ?? {};

  const saveMood = async (mood) => {
    const ok = await mutate((d) => {
      d.moods = d.moods ?? [];
      const i = d.moods.findIndex((x) => x.id === mood.id);
      if (i >= 0) d.moods[i] = mood; else d.moods.push(mood);
    });
    if (ok) { setEditing(null); toast(`Saved “${mood.name}”`, "ok", 1400); }
  };
  const deleteMood = async (mood) => {
    const ok = await mutate((d) => { d.moods = (d.moods ?? []).filter((x) => x.id !== mood.id); });
    if (ok) { setEditing(null); toast("Mood deleted. Its keys now show Missing. Undo is on the Deck tab while editing.", "info", 3200); }
  };
  const capture = async () => {
    const { name, include } = capturing;
    let weatherActive = null;
    if (include.weather && caps.fxmaster) {
      try { weatherActive = (await request("weather.list"))?.active ?? []; } catch (e) { toast(e.message, "error"); }
    }
    const mood = { ...emptyMood(), id: uid(), name: name.trim().slice(0, 40) || "New mood", icon: "lucide:sparkles", ...captureMood(s, include, { weatherActive }) };
    await saveMood(mood);
    setCapturing(null);
  };
  const makeKey = async (mood) => {
    const pages = deck.value?.pages ?? [];
    const target = pages.find((p) => p.id === deckPage.value) ?? pages[0];
    if (!target) return toast("Make a deck page first", "error");
    if (await addKey(target.id, moodButton(mood))) toast(`Key added to “${target.name}”. Undo is on the Deck tab while editing.`, "ok", 2400);
  };

  return (
    <>
      <Section title="Moods" note={moods.length ? `${moods.length} saved` : null} right={<>
        <Btn size="sm" onClick={() => setCapturing({ name: s.scene ? `${s.scene.name} mood`.slice(0, 40) : "New mood", include: { scene: true, darkness: true, lights: true, ambient: true, audio: true, weather: true } })}>
          <Camera size={16} aria-hidden="true" />Capture current mood
        </Btn>
        <Btn size="sm" onClick={() => setEditing({ mood: { ...emptyMood(), id: uid() }, isNew: true })}><Plus size={16} aria-hidden="true" />New mood</Btn>
      </>}>
        {capturing && (
          <div class="border border-brass bg-brass-soft rounded p-3 mb-3 flex flex-col gap-3">
            <label class="flex flex-col gap-1.5"><span class="cap text-ink-2">Name</span>
              <input class="inp" maxLength={40} value={capturing.name} onInput={(e) => setCapturing({ ...capturing, name: e.currentTarget.value })} />
            </label>
            <fieldset>
              <legend class="cap text-ink-2 mb-1.5">Record</legend>
              <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                {INCLUDE.filter((x) => !x.cap || caps[x.cap]).map((x) => (
                  <label key={x.key} class="flex items-center gap-2.5 min-h-11 cursor-pointer">
                    <input type="checkbox" class="w-6 h-6 accent-[var(--ox)] shrink-0" checked={!!capturing.include[x.key]}
                      onChange={(e) => setCapturing({ ...capturing, include: { ...capturing.include, [x.key]: e.currentTarget.checked } })} />
                    <span class="font-semibold">{x.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p class="text-sm text-ink-2">Anything you leave unticked is left alone when the mood is applied.</p>
            <div class="flex gap-2">
              <Btn tone="amber" onClick={capture}><Check size={16} aria-hidden="true" />Save mood</Btn>
              <Btn onClick={() => setCapturing(null)}><X size={16} aria-hidden="true" />Cancel</Btn>
            </div>
          </div>
        )}
        {!moods.length && !capturing ? (
          <Empty icon={Sparkles} title="No moods yet">Set the scene in Foundry the way you like it (lights, darkness, music), then tap “Capture current mood”. One tap brings it back later.</Empty>
        ) : (
          <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {moods.map((m) => <MoodCard key={m.id} mood={m} onEdit={() => setEditing({ mood: m, isNew: false })} onKey={() => makeKey(m)} />)}
          </div>
        )}
      </Section>
      {editing && <MoodEditor mood={editing.mood} isNew={editing.isNew} onSave={saveMood} onDelete={() => deleteMood(editing.mood)} onClose={() => setEditing(null)} />}
    </>
  );
}

function MoodCard({ mood, onEdit, onKey }) {
  const match = moodMatch(mood, state.value);
  const Glyph = iconFor(mood.icon);
  const face = COLORS[mood.color] ?? COLORS.slate;
  return (
    <div class={`rounded border flex flex-col ${match === true ? "border-brass ring-2 ring-brass" : match === "mixed" ? "border-brass/60 border-dashed" : "border-rule-strong"} bg-leaf-2`}>
      <button type="button" class="press flex items-start gap-3 p-3 text-left flex-1" onClick={() => runButton({ label: mood.name, action: "mood.apply", params: { moodId: mood.id } })}
        aria-label={`Apply ${mood.name}${match === true ? ", active now" : ""}`}>
        <span class={`w-12 h-12 rounded border grid place-items-center shrink-0 ${face}`} aria-hidden="true">
          {isImageIcon(mood.icon) ? <img src={thumb(mood.icon, 40)} alt="" class="w-9 h-9 object-contain" /> : Glyph ? <Glyph size={24} /> : <Sparkles size={24} />}
        </span>
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-2">
            <span class="font-semibold truncate">{mood.name}</span>
            {match === true && <span class="cap text-xs bg-brass text-brass-ink rounded-[3px] px-1.5 py-0.5 shrink-0">Active</span>}
            {match === "mixed" && <span class="cap text-xs border border-brass text-brass-text rounded-[3px] px-1.5 py-0.5 shrink-0">Partly</span>}
          </span>
          <span class="block text-sm text-ink-2 line-clamp-3">{moodSummary(mood)}</span>
          <span class="block text-sm text-ink-3 mt-0.5">Tap to apply</span>
        </span>
      </button>
      <div class="flex border-t border-rule">
        <button type="button" class="press flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 text-sm font-semibold text-ink-2" onClick={onEdit}><Pencil size={15} aria-hidden="true" />Edit</button>
        <button type="button" class="press flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 text-sm font-semibold text-ink-2 border-l border-rule" onClick={onKey}><LayoutGrid size={15} aria-hidden="true" />Make key</button>
      </div>
    </div>
  );
}
