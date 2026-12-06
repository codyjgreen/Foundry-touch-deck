// Panels for optional modules, each shown only when its module is active in Foundry:
// Midi-QOL damage waiting (Rolls tab), Syrinscape (Scene > Audio), Monk's Common Display (Party), slideshows (Journals).
import { useEffect, useRef, useState } from "preact/hooks";
import { Play, Pause, Square, SkipBack, SkipForward, Search, Plus, Monitor, Presentation } from "lucide-preact";
import { state, act, toast, deck, deckPage } from "../store.js";
import { request } from "../net/socket.js";
import { addKey } from "../lib/deckEdit.js";
import { Btn, Section, Segmented } from "./ui.jsx";
import { HoldButton } from "./DeckButton.jsx";

// ---- Midi-QOL --------------------------------------------------------------------------------------
/** Damage Midi-QOL posted without applying it: one row per target, applied through the deck (with Undo). */
export function MidiQueue() {
  const cards = (state.value.chat ?? []).filter((m) => m.midi?.length);
  if (!state.value.capabilities?.midi || !cards.length) return null;
  const go = (m, row, o) => act("midi.apply", { messageId: m.id, key: row.key, ...o }, {
    success: (d) => (d.skipped ? `${d.name}: skipped` : `${d.name}: ${row.healing ? "+" : "−"}${d.dealt}${d.hp ? ` → ${d.hp.value}/${d.hp.max}` : ""}`),
  });
  return (
    <Section title="Waiting for you" note="Midi-QOL" pad={false}>
      {cards.map((m) => (
        <div key={m.id} class="border-b border-rule last:border-b-0">
          <div class="px-3 pt-2 text-sm text-ink-2 truncate">{m.flavor || m.alias || "Damage"}</div>
          <div class="ruled">
            {m.midi.map((row) => (
              <div key={row.key} class="flex flex-wrap items-center gap-2 px-3 py-2 min-h-12">
                <span class="flex-1 min-w-32 font-semibold truncate">{row.name}</span>
                <span class={`num text-2xl ${row.healing ? "text-ok" : ""}`}>{row.healing ? "+" : "−"}{Math.abs(row.amount)}</span>
                {row.healing ? <Btn size="sm" tone="emerald" onClick={() => go(m, row, {})}>Heal</Btn> : <>
                  <Btn size="sm" tone="damage" onClick={() => go(m, row, {})}>Apply</Btn>
                  <Btn size="sm" onClick={() => go(m, row, { multiplier: 0.5 })}>½</Btn>
                  <Btn size="sm" onClick={() => go(m, row, { multiplier: 2 })}>×2</Btn>
                </>}
                <Btn size="sm" onClick={() => go(m, row, { skip: true })}>Skip</Btn>
              </div>
            ))}
          </div>
        </div>
      ))}
      <p class="px-3 py-2 text-sm text-ink-2 border-t border-rule">Midi-QOL already worked out resistances; these amounts are applied as shown.</p>
    </Section>
  );
}

// ---- Syrinscape ------------------------------------------------------------------------------------
export function SyrinscapePanel() {
  const [q, setQ] = useState(localStorage.getItem("ftd.syrq") ?? "");
  const [res, setRes] = useState(null);
  const timer = useRef();
  const [keyPage, setKeyPage] = useState(() => localStorage.getItem("ftd.fxkeypage") ?? deckPage.value);
  const syrOn = !!state.value.capabilities?.syrinscape;
  useEffect(() => {
    if (!syrOn) return undefined; // module not active: don't ask (it would only log a refusal)
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      localStorage.setItem("ftd.syrq", q);
      request("syrinscape.search", { query: q, limit: 40 }).then(setRes).catch((e) => setRes({ error: e.message }));
    }, 250);
    return () => clearTimeout(timer.current);
  }, [q, syrOn]);
  if (!syrOn) return null;
  const pages = deck.value?.pages ?? [];
  const makeKey = async (x) => {
    const ok = await addKey(keyPage, { label: x.name.slice(0, 40), icon: x.kind === "mood" ? "lucide:music" : "lucide:volume", color: "emerald", action: "syrinscape.play", params: { id: x.id, name: x.name } });
    if (ok) toast(`Key added: ${x.name}`, "ok");
  };
  return (
    <Section title="Syrinscape" note={res?.total != null ? `${res.total} found` : null}
      right={<HoldButton tone="slate" onConfirm={() => act("syrinscape.stopAll", {}, { success: "Syrinscape stopped" })}><Square size={14} aria-hidden="true" />Hold: stop all</HoldButton>}>
      <div class="flex flex-wrap gap-2 mb-2">
        <label class="relative flex-1 min-w-48">
          <Search size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
          <input class="inp !pl-9" type="search" placeholder="Search moods and sounds" aria-label="Search Syrinscape" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
        <label class="inline-flex items-center gap-1.5 text-sm text-ink-2">Key buttons add to
          <select class="inp !w-auto !min-h-11" value={keyPage} onChange={(e) => { setKeyPage(e.currentTarget.value); localStorage.setItem("ftd.fxkeypage", e.currentTarget.value); }}>
            {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="__hotbar">Bottom bar</option>
          </select>
        </label>
      </div>
      {res?.error ? <p class="text-bad" role="alert">{res.error}</p> : (
        <div class="leaf ruled max-h-96 overflow-y-auto">
          {(res?.results ?? []).map((x) => (
            <div key={x.id} class="flex items-center gap-2 px-3 py-1.5 min-h-12">
              <span class="flex-1 min-w-0">
                <span class="block font-semibold truncate">{x.name}</span>
                <span class="block text-sm text-ink-2 truncate">{x.kind === "mood" ? "Mood" : "Sound"}{x.set ? ` · ${x.set}` : ""}</span>
              </span>
              <Btn size="sm" tone="emerald" onClick={() => act("syrinscape.play", { id: x.id }, { success: `Playing ${x.name}` })} aria-label={`Play ${x.name}`}><Play size={14} aria-hidden="true" />Play</Btn>
              <Btn size="sm" onClick={() => makeKey(x)} aria-label={`Make a key for ${x.name}`}><Plus size={14} aria-hidden="true" />Key</Btn>
            </div>
          ))}
          {res && !res.results?.length && <p class="px-3 py-3 text-ink-2">Nothing matches “{q}”.</p>}
        </div>
      )}
      <p class="text-sm text-ink-2 mt-2">Plays through Syrinscape's own player, which needs Syrinscape signed in (Syrinscape Control's module settings).</p>
    </Section>
  );
}

// ---- Monk's Common Display -------------------------------------------------------------------------
const SCREEN = [{ value: "gm", label: "My view" }, { value: "scene", label: "Whole scene" }, { value: "combat", label: "Combat" }, { value: "controlled", label: "My token" }];
/** What the table TV (a "display" player in Monk's Common Display) shows and focuses on. */
export function TableDisplay() {
  const d = state.value.gm?.display;
  if (!state.value.capabilities?.commonDisplay || !d) return null;
  const set = (p) => act("display.set", p);
  const known = (v) => SCREEN.some((o) => o.value === v);
  return (
    <div class="border-t border-rule pt-3 mt-3">
      <div class="flex items-center gap-2 mb-2"><Monitor size={16} class="text-ink-3" aria-hidden="true" /><span class="cap text-ink-2">Table display</span><span class="text-sm text-ink-3">Monk's Common Display</span></div>
      <div class="grid gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <label class="inline-flex items-center gap-2 cursor-pointer min-h-11 w-28">
            <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={d.screenOn} onChange={(e) => set({ screenOn: e.currentTarget.checked })} />
            <span class="font-semibold">Follow</span>
          </label>
          <Segmented label="What the display shows" value={known(d.screen) ? d.screen : null} onChange={(v) => set({ screen: v, screenOn: true })} options={SCREEN} />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <label class="inline-flex items-center gap-2 cursor-pointer min-h-11 w-28">
            <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={d.focusOn} onChange={(e) => set({ focusOn: e.currentTarget.checked })} />
            <span class="font-semibold">Focus</span>
          </label>
          <Segmented label="Which token the display focuses on" value={known(d.focus) ? d.focus : null} onChange={(v) => set({ focus: v, focusOn: true })} options={SCREEN.filter((o) => o.value !== "scene")} />
        </div>
      </div>
      {d.perScene && <p class="text-sm text-ink-2 mt-1">Set per scene in Monk's settings: this changes the scene you're viewing.</p>}
    </div>
  );
}

// ---- Monk's Enhanced Journal slideshows --------------------------------------------------------------
export function Slideshows() {
  const list = state.value.gm?.slideshows ?? [];
  if (!state.value.capabilities?.slideshows || !list.length) return null;
  const op = (x, o) => act("slideshow.control", { journalId: x.id, op: o });
  return (
    <div class="border-b border-rule">
      <div class="px-3 pt-2.5 pb-1 flex items-center gap-2"><Presentation size={16} class="text-ink-3" aria-hidden="true" /><span class="cap text-ink-2">Slideshows</span></div>
      <div class="ruled">
        {list.map((x) => (
          <div key={x.id} class={`px-3 py-2 ${x.state === "playing" ? "bg-brass-soft" : ""}`}>
            <div class="flex items-center gap-2 mb-1.5">
              <span class="flex-1 font-semibold truncate">{x.name}</span>
              <span class="cap text-xs text-ink-2">{x.state === "playing" ? "Playing" : x.state === "paused" ? "Paused" : "Stopped"}{x.slides ? ` · ${x.slides} slides` : ""}</span>
            </div>
            <div class="flex gap-1.5" role="group" aria-label={`Control ${x.name}`}>
              {x.state === "playing"
                ? <Btn size="sm" onClick={() => op(x, "pause")}><Pause size={14} aria-hidden="true" />Pause</Btn>
                : <Btn size="sm" tone="red" onClick={() => op(x, "play")}><Play size={14} aria-hidden="true" />Play for everyone</Btn>}
              <Btn size="sm" onClick={() => op(x, "prev")} aria-label="Previous slide"><SkipBack size={14} aria-hidden="true" /></Btn>
              <Btn size="sm" onClick={() => op(x, "next")} aria-label="Next slide"><SkipForward size={14} aria-hidden="true" /></Btn>
              {x.state !== "stopped" && <Btn size="sm" onClick={() => op(x, "stop")}><Square size={14} aria-hidden="true" />Stop</Btn>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
