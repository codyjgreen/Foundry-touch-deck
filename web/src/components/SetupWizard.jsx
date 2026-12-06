// Setup wizard: inspect the world, suggest pages with a reason for each, and preview them with
// editable names, then make them all in one save (one Undo).
import { useEffect, useState } from "preact/hooks";
import { Check, ChevronLeft, ChevronRight, MapPin, RefreshCw, LayoutGrid, CircleCheck, CirclePlus, Users } from "lucide-preact";
import { moduleSummary } from "../lib/moduleInfo.js";
import { state, deck, toast, setDeckPage } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Empty, Img } from "./ui.jsx";
import { DeckButton } from "./DeckButton.jsx";
import { setupWizardSuggestions, inspectFromState, addSuggestedPages } from "../lib/pageBuilders.js";
import { mutate } from "../lib/deckEdit.js";
import { plural } from "../lib/plural.js";

const MODULE_NAMES = { fxmaster: "FXMaster", sequencer: "Sequencer", tokenbar: "Monk's TokenBar", matt: "Monk's Active Tiles", dfreds: "DFReds Convenient Effects", itempiles: "Item Piles", tagger: "Tagger", breaktime: "Monk's Break Time", midi: "Midi-QOL", monksJournal: "Monk's Enhanced Journal" };

/** firstRun: start with "Your world" and "Party" (new deck or a world this deck hasn't set up yet). */
/** Remember that this world has been set up (or skipped), so the deck stops offering the wizard for it. */
function markWorld(d, worldId) {
  d.setup = { ...(d.setup ?? {}), done: true, at: Date.now() };
  if (worldId) d.setup.worlds = [...new Set([...(d.setup.worlds ?? []), worldId])].slice(-50);
}

export function SetupWizard({ open, onClose, firstRun = false }) {
  const [phase, setPhase] = useState("loading"); // loading | error | welcome | party | pick | preview
  const [partyPick, setPartyPick] = useState(null); // Set of actor ids while choosing
  const [inspect, setInspect] = useState(null);
  const [items, setItems] = useState([]); // suggestPages() rows, plus edits (checked, name)
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setPhase("loading");
    setErr(null);
    let data;
    try { data = await request("setup.inspect"); }
    catch (e) {
      if (e.code !== "UNKNOWN_ACTION") { setErr(e.code === "BRIDGE_OFFLINE" ? "Foundry isn't connected. Open your world as the GM, then try again."
        : e.code === "DISCONNECTED" ? "The deck has lost its connection to the relay. Wait for it to reconnect, then try again."
        : e.code === "TIMEOUT" ? "Foundry took too long to answer. Try again in a moment."
        : e.message || "Couldn't look at your world."); setPhase("error"); return; }
      data = inspectFromState(state.value); // older module: suggest from what the deck already knows
    }
    setInspect(data);
    setItems(setupWizardSuggestions(data, state.value, deck.value));
    setPartyPick(new Set((data.characters ?? []).filter((c) => c.inParty).map((c) => c.id)));
    setPhase(firstRun && data.modules ? "welcome" : "pick");
  };
  /** Save the party (if it changed), then look again so party checks use it. */
  const saveParty = async () => {
    const before = (inspect.characters ?? []).filter((c) => c.inParty).map((c) => c.id).sort().join();
    const ids = (inspect.characters ?? []).filter((c) => partyPick.has(c.id)).map((c) => c.id);
    if (ids.slice().sort().join() !== before || inspect.partySource === "scene") {
      setBusy(true);
      try {
        await request("party.set", { actorIds: ids });
        const data = await request("setup.inspect");
        setInspect(data);
        setItems(setupWizardSuggestions(data, state.value, deck.value));
        toast(ids.length ? `Party: ${ids.length} character${ids.length === 1 ? "" : "s"}` : "Party: worked out automatically again", "ok");
      } catch (e) { toast(e.message, "error"); setBusy(false); return; }
      setBusy(false);
    }
    setPhase("pick");
  };
  const skip = async () => { await mutate((d) => { markWorld(d, inspect?.world?.id); }); onClose(); };
  useEffect(() => { if (open) load(); }, [open]);
  if (!open) return null;

  const chosen = items.filter((x) => x.checked);
  const fresh = items.filter((x) => !x.have), owned = items.filter((x) => x.have);
  const row = (x) => (
    <label key={x.id} class="flex items-start gap-3 px-3 py-2.5 cursor-pointer">
      <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={x.checked} onChange={(e) => set(x.id, { checked: e.currentTarget.checked })} />
      <span class="flex-1 min-w-0">
        <span class="font-semibold inline-flex items-center gap-1.5">
          {x.page.scenes?.length ? <MapPin size={15} aria-label="Linked to a scene" /> : null}{x.name}
          <span class="text-sm text-ink-2 font-normal">· {x.page.buttons.length} key{x.page.buttons.length === 1 ? "" : "s"}</span>
        </span>
        <span class="block text-sm text-ink-2">{x.reason}</span>
      </span>
    </label>
  );
  const set = (id, patch) => setItems(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const make = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const pages = chosen.map((x) => ({ ...x.page, name: x.name }));
    const ok = await mutate((d) => { addSuggestedPages(d, pages); markWorld(d, inspect?.world?.id); });
    setBusy(false);
    if (!ok) return;
    const firstPage = deck.value?.pages.find((p) => p.id === pages[0].id
      || (p.source?.kind === "suggested" && p.source.id === pages[0].source.id));
    if (firstPage) setDeckPage(firstPage.id);
    toast(`Made ${plural(chosen.length, "page")}. Undo is in the edit toolbar.`, "ok", 3000);
    onClose();
  };

  const sys = inspect?.system;
  const mods = Object.entries(inspect?.capabilities ?? {}).filter(([k, v]) => v && MODULE_NAMES[k]).map(([k]) => MODULE_NAMES[k]);
  const title = { welcome: "Set up this deck", party: "Who's in the party?", preview: "Check the pages" }[phase] ?? "Suggested pages";
  const summary = moduleSummary(inspect?.modules ?? []);
  const steps = firstRun ? ["Your world", "Party", "Pages", "Check"] : null;
  const stepAt = { welcome: 0, party: 1, pick: 2, preview: 3 }[phase];

  return (
    <Drawer open onClose={onClose} title={title} wide>
      {phase === "loading" && <Empty icon={RefreshCw} title="Looking at your world">Counting playlists, macros, tables, scenes and modules…</Empty>}
      {phase === "error" && (
        <div role="alert">
          <Empty title="Couldn't look at your world">{err}</Empty>
          <div class="flex justify-center"><Btn onClick={load}><RefreshCw size={16} aria-hidden="true" />Try again</Btn></div>
        </div>
      )}

      {steps && stepAt != null && (
        <ol class="flex flex-wrap gap-x-4 gap-y-1 mb-4 text-sm" aria-label="Steps">
          {steps.map((x, i) => <li key={x} class={i === stepAt ? "font-semibold text-ink" : "text-ink-3"} aria-current={i === stepAt ? "step" : undefined}>{i + 1}. {x}</li>)}
        </ol>
      )}

      {phase === "welcome" && <>
        <p class="text-ink-2 mb-3">
          The deck looked at <span class="font-semibold text-ink">{inspect.world?.title ?? "your world"}</span>
          {sys?.id ? <> ({sys.title ?? sys.id}{sys.version ? ` ${sys.version}` : ""})</> : null}:{" "}
          {plural(inspect.counts?.scenes ?? inspect.scenes?.length ?? 0, "scene")}, {plural(inspect.counts?.playlistsWithTracks ?? 0, "playlist")}, {plural(inspect.counts?.macros ?? 0, "macro")}, {plural(inspect.counts?.tables ?? 0, "roll table")}.
          Next you pick the party and the pages to make.
          {(inspect.counts?.scenes ?? 0) > (inspect.scenes?.length ?? 0) && ` Scene pages are suggested from the first ${inspect.scenes.length}: the viewed and active scenes, then the ones in Foundry’s navigation.`}
        </p>
        <section class="leaf mb-3" aria-label="Modules found">
          <div class="bar">Modules found<span class="bar-note">{summary.active.length}</span></div>
          {summary.active.length ? (
            <ul class="ruled">
              {summary.active.map((m) => (
                <li key={m.id} class="flex items-start gap-2.5 px-3 py-2"><CircleCheck size={18} class="text-ok mt-0.5 shrink-0" aria-hidden="true" />
                  <span><span class="font-semibold">{m.name}</span><span class="block text-sm text-ink-2">{m.adds}</span></span></li>
              ))}
            </ul>
          ) : <p class="p-3 text-ink-2">None of the modules the deck works with are active. Everything core (combat, doors, lights, music, rolls, journals) still works.</p>}
        </section>
        {summary.missing.length > 0 && (
          <section class="leaf mb-4" aria-label="Worth adding">
            <div class="bar">Worth adding<span class="bar-note">optional</span></div>
            <ul class="ruled">
              {summary.missing.map((m) => (
                <li key={m.id} class="flex items-start gap-2.5 px-3 py-2"><CirclePlus size={18} class="text-ink-3 mt-0.5 shrink-0" aria-hidden="true" />
                  <span><span class="font-semibold">{m.name}</span>{m.installed && <span class="text-sm text-ink-3"> · installed but not active in this world</span>}<span class="block text-sm text-ink-2">{m.why}</span></span></li>
              ))}
            </ul>
            <p class="px-3 pb-2.5 text-sm text-ink-2">Install them from Foundry's Add-on Modules (or the Forge Bazaar), turn them on in the world, then run this again from Edit deck › Add pages ▾ › Suggested pages.</p>
          </section>
        )}
        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="red" size="lg" onClick={() => setPhase("party")}>Next: the party<ChevronRight size={18} aria-hidden="true" /></Btn>
          <Btn onClick={skip}>Skip setup</Btn>
        </div>
      </>}

      {phase === "party" && <>
        <p class="text-ink-2 mb-3">
          Party rolls, rests, HP on the Party tab and the party checks page use these characters.
          {inspect.partySource === "scene" && <span class="block mt-1 text-bad">Nobody has a character assigned in Foundry, so until you choose, the deck guesses from the tokens on the scene you're viewing.</span>}
        </p>
        {(inspect.characters ?? []).length ? (
          <div class="leaf ruled mb-4 max-h-[50vh] overflow-y-auto">
            {inspect.characters.map((c) => (
              <label key={c.id} class="flex items-center gap-3 px-3 py-2 cursor-pointer min-h-12">
                <input type="checkbox" class="w-6 h-6 accent-[var(--ox)] shrink-0" checked={partyPick.has(c.id)}
                  onChange={(e) => { const n = new Set(partyPick); if (e.currentTarget.checked) n.add(c.id); else n.delete(c.id); setPartyPick(n); }} />
                <Img name={c.name} src={c.img} size={36} class="w-9 h-9 rounded-[3px] shrink-0" />
                <span class="flex-1 min-w-0"><span class="font-semibold block truncate">{c.name}</span>
                  <span class="text-sm text-ink-2">{c.player ? `Played by ${c.player}` : c.owned ? "Owned by a player" : "No player assigned"}</span></span>
              </label>
            ))}
          </div>
        ) : <Empty icon={Users}>This world has no player characters yet. You can choose the party later from this wizard.</Empty>}
        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="red" size="lg" disabled={busy} onClick={saveParty}>Next: pages ({partyPick?.size ?? 0} in the party)<ChevronRight size={18} aria-hidden="true" /></Btn>
          <Btn onClick={() => setPhase("welcome")}><ChevronLeft size={16} aria-hidden="true" />Back</Btn>
        </div>
      </>}

      {phase === "pick" && <>
        {!firstRun && <p class="text-ink-2 mb-1">
          {sys?.id ? <>System: <span class="font-semibold text-ink">{sys.title ?? sys.id}{sys.version ? ` ${sys.version}` : ""}</span>. </> : null}
          Modules the deck uses: <span class="font-semibold text-ink">{summary.active.length ? summary.active.map((m) => m.name).join(", ") : mods.length ? mods.join(", ") : "none active"}</span>.
        </p>}
        <p class="text-ink-2 mb-3">Tick the pages you want. Selecting an existing suggested page replaces its keys. You can rename pages on the next step.</p>
        {!firstRun && inspect?.characters && <div class="mb-3"><Btn size="sm" onClick={() => setPhase("party")}><Users size={15} aria-hidden="true" />Choose the party…</Btn></div>}
        {items.length ? (<>
          {fresh.length ? <div class="leaf ruled mb-4">{fresh.map(row)}</div> : <p class="text-ink-2 mb-3">You already have every suggested page.</p>}
          {owned.length ? (
            <details class="mb-4">
              <summary class="cursor-pointer min-h-11 flex items-center text-ink-2 font-semibold">Pages you already have ({owned.length})</summary>
              <div class="leaf ruled mt-2">{owned.map(row)}</div>
            </details>
          ) : null}
        </>) : <Empty icon={LayoutGrid}>Nothing to suggest yet. Add playlists, macros or roll tables in Foundry, then try again.</Empty>}
        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="red" size="lg" disabled={!chosen.length} onClick={() => setPhase("preview")}>Next: check {chosen.length} page{chosen.length === 1 ? "" : "s"}<ChevronRight size={18} aria-hidden="true" /></Btn>
          {firstRun ? <Btn onClick={() => setPhase("party")}><ChevronLeft size={16} aria-hidden="true" />Back</Btn> : <Btn onClick={onClose}>Cancel</Btn>}
        </div>
      </>}

      {phase === "preview" && <>
        <p class="text-ink-2 mb-3">{chosen.some((x) => x.have) ? "Existing selections keep their place and get new keys. New pages are added at the end." : "New pages are added after your own."}</p>
        {chosen.map((x) => (
          <section key={x.id} class="leaf mb-3">
            <div class="p-2.5 flex flex-wrap items-center gap-2 border-b border-rule">
              <label class="flex items-center gap-2 flex-1 min-w-48">
                <span class="cap text-ink-2">Name</span>
                <input class="inp !w-64 max-w-full" maxLength={40} aria-label={`Name for the page suggested as “${x.name}”`} value={x.name} onInput={(e) => set(x.id, { name: e.currentTarget.value })} />
              </label>
              {x.page.scenes?.length ? <span class="text-sm text-ink-2 inline-flex items-center gap-1"><MapPin size={15} aria-hidden="true" />Opens when you view {x.page.sceneNames?.[0] ?? "its scene"}</span> : null}
            </div>
            <p class="sr-only">{plural(x.page.buttons.length, "key")}: {x.page.buttons.map((b) => b.label).join(", ")}.</p>
            <div class="p-2.5 flex flex-wrap gap-2 pointer-events-none" inert aria-hidden="true">
              {x.page.buttons.slice(0, 18).map((b) => <DeckButton key={b.id} button={b} compact editing={false} onEdit={() => {}} />)}
              {x.page.buttons.length > 18 && <span class="self-center text-sm text-ink-2">and {x.page.buttons.length - 18} more</span>}
            </div>
          </section>
        ))}
        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="red" size="lg" disabled={busy || !chosen.length} onClick={make}><Check size={18} aria-hidden="true" />Make {chosen.length} page{chosen.length === 1 ? "" : "s"}</Btn>
          <Btn onClick={() => setPhase("pick")}><ChevronLeft size={16} aria-hidden="true" />Back</Btn>
        </div>
      </>}
    </Drawer>
  );
}
