// Setup wizard: look at the world (setup.inspect), suggest pages with a reason for each, preview them with
// editable names, then make them all in one save (one Undo).
import { useEffect, useState } from "preact/hooks";
import { Check, ChevronLeft, ChevronRight, MapPin, RefreshCw, LayoutGrid } from "lucide-preact";
import { state, deck, toast, setDeckPage } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Empty } from "./ui.jsx";
import { DeckButton } from "./DeckButton.jsx";
import { suggestPages, inspectFromState, addSuggestedPages } from "../lib/pageBuilders.js";
import { mutate } from "../lib/deckEdit.js";

const MODULE_NAMES = { fxmaster: "FXMaster", sequencer: "Sequencer", tokenbar: "Monk's TokenBar", matt: "Monk's Active Tiles", dfreds: "DFReds Convenient Effects", itempiles: "Item Piles", tagger: "Tagger", breaktime: "Monk's Break Time", midi: "Midi-QOL", monksJournal: "Monk's Enhanced Journal" };

export function SetupWizard({ open, onClose }) {
  const [phase, setPhase] = useState("loading"); // loading | error | pick | preview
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
    setItems(suggestPages(data, state.value, deck.value));
    setPhase("pick");
  };
  useEffect(() => { if (open) load(); }, [open]);
  if (!open) return null;

  const chosen = items.filter((x) => x.checked);
  const set = (id, patch) => setItems(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const make = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const pages = chosen.map((x) => ({ ...x.page, name: x.name }));
    const ok = await mutate((d) => addSuggestedPages(d, pages));
    setBusy(false);
    if (!ok) return;
    setDeckPage(pages[0].id);
    toast(`Made ${chosen.length} page${chosen.length === 1 ? "" : "s"}. Undo is in the edit toolbar.`, "ok", 3000);
    onClose();
  };

  const sys = inspect?.system;
  const mods = Object.entries(inspect?.capabilities ?? {}).filter(([k, v]) => v && MODULE_NAMES[k]).map(([k]) => MODULE_NAMES[k]);
  const title = phase === "preview" ? "Check the pages" : "Suggested pages";

  return (
    <Drawer open onClose={onClose} title={title} wide>
      {phase === "loading" && <Empty icon={RefreshCw} title="Looking at your world">Counting playlists, macros, tables, scenes and modules…</Empty>}
      {phase === "error" && (
        <div role="alert">
          <Empty title="Couldn't look at your world">{err}</Empty>
          <div class="flex justify-center"><Btn onClick={load}><RefreshCw size={16} aria-hidden="true" />Try again</Btn></div>
        </div>
      )}

      {phase === "pick" && <>
        <p class="text-ink-2 mb-1">
          {sys?.id ? <>System: <span class="font-semibold text-ink">{sys.title ?? sys.id}{sys.version ? ` ${sys.version}` : ""}</span>. </> : null}
          Modules the deck uses: <span class="font-semibold text-ink">{mods.length ? mods.join(", ") : "none active"}</span>.
        </p>
        <p class="text-ink-2 mb-3">Tick the pages you want. You can rename them on the next step, and change any key later.</p>
        {items.length ? (
          <div class="leaf ruled mb-4">
            {items.map((x) => (
              <label key={x.id} class="flex items-start gap-3 px-3 py-2.5 cursor-pointer">
                <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={x.checked} onChange={(e) => set(x.id, { checked: e.currentTarget.checked })} />
                <span class="flex-1 min-w-0">
                  <span class="font-semibold inline-flex items-center gap-1.5">
                    {x.page.scenes?.length ? <MapPin size={15} aria-label="Linked to a scene" /> : null}{x.name}
                    <span class="text-sm text-ink-2 font-normal">· {x.page.buttons.length} key{x.page.buttons.length === 1 ? "" : "s"}</span>
                    {x.have && <span class="cap text-xs rounded-[3px] px-1.5 py-0.5 bg-leaf-3 text-ink-2">Have it</span>}
                  </span>
                  <span class="block text-sm text-ink-2">{x.reason}</span>
                </span>
              </label>
            ))}
          </div>
        ) : <Empty icon={LayoutGrid}>Nothing to suggest yet. Add playlists, macros or roll tables in Foundry, then try again.</Empty>}
        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="amber" size="lg" disabled={!chosen.length} onClick={() => setPhase("preview")}>Next: check {chosen.length} page{chosen.length === 1 ? "" : "s"}<ChevronRight size={18} aria-hidden="true" /></Btn>
          <Btn onClick={onClose}>Cancel</Btn>
        </div>
      </>}

      {phase === "preview" && <>
        <p class="text-ink-2 mb-3">These pages are added after your own. Nothing is replaced.</p>
        {chosen.map((x) => (
          <section key={x.id} class="leaf mb-3">
            <div class="p-2.5 flex flex-wrap items-center gap-2 border-b border-rule">
              <label class="flex items-center gap-2 flex-1 min-w-48">
                <span class="cap text-ink-2">Name</span>
                <input class="inp !w-64 max-w-full" maxLength={40} aria-label={`Name for the page suggested as “${x.name}”`} value={x.name} onInput={(e) => set(x.id, { name: e.currentTarget.value })} />
              </label>
              {x.page.scenes?.length ? <span class="text-sm text-ink-2 inline-flex items-center gap-1"><MapPin size={15} aria-hidden="true" />Opens when you view {x.page.sceneNames?.[0] ?? "its scene"}</span> : null}
            </div>
            <p class="sr-only">{x.page.buttons.length} keys: {x.page.buttons.map((b) => b.label).join(", ")}.</p>
            <div class="p-2.5 flex flex-wrap gap-2 pointer-events-none" inert aria-hidden="true">
              {x.page.buttons.slice(0, 18).map((b) => <DeckButton key={b.id} button={b} compact editing={false} onEdit={() => {}} />)}
              {x.page.buttons.length > 18 && <span class="self-center text-sm text-ink-2">and {x.page.buttons.length - 18} more</span>}
            </div>
          </section>
        ))}
        <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
          <Btn tone="amber" size="lg" disabled={busy || !chosen.length} onClick={make}><Check size={18} aria-hidden="true" />Make {chosen.length} page{chosen.length === 1 ? "" : "s"}</Btn>
          <Btn onClick={() => setPhase("pick")}><ChevronLeft size={16} aria-hidden="true" />Back</Btn>
        </div>
      </>}
    </Drawer>
  );
}
