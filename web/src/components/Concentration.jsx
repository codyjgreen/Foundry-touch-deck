// Concentration checks: when a concentrating creature loses HP (from the deck or anywhere in Foundry), a card
// asks for the check with the DC filled in. Roll → pass (card closes) or fail (offer to end concentration).
import { useState } from "preact/hooks";
import { Brain, Dices, X } from "lucide-preact";
import { concentrationChecks, consumeRollPrefs, toast, state } from "../store.js";
import { request } from "../net/socket.js";
import { Btn } from "./ui.jsx";

const drop = (key) => { concentrationChecks.value = concentrationChecks.value.filter((c) => c.key !== key); };
const patch = (key, p) => { concentrationChecks.value = concentrationChecks.value.map((c) => (c.key === key ? { ...c, ...p } : c)); };

export function ConcentrationChecks() {
  const list = concentrationChecks.value;
  if (!list.length) return null;
  return (
    <div class="fixed right-3 bottom-24 z-30 w-[min(26rem,calc(100vw-1.5rem))] flex flex-col gap-2" role="region" aria-label="Concentration checks">
      {list.map((c) => <Check key={c.key} c={c} />)}
    </div>
  );
}

function Check({ c }) {
  const [busy, setBusy] = useState(false);
  const who = { tokenId: c.tokenId ?? undefined, actorId: c.actorId };
  const roll = async () => {
    setBusy(true);
    try {
      const prefs = consumeRollPrefs();
      // Like group damage: a monster's save stays GM-only unless the band already hides rolls more.
      const s = state.value;
      const pc = (s.party ?? []).some((p) => p.id === c.actorId) || (s.tokens ?? []).some((t) => t.id === c.tokenId && t.pc);
      const rollMode = pc || ["blind", "self"].includes(prefs.rollMode) ? prefs.rollMode : "gm";
      const r = await request("concentration.roll", { ...who, dc: c.dc, mode: prefs.mode, rollMode, at: c.at });
      patch(c.key, { result: r });
      if (r.outcome === "success") setTimeout(() => drop(c.key), 2500);
    } catch (e) {
      if (e.code === "NOT_CONCENTRATING") drop(c.key); // ended meanwhile: nothing left to roll
      toast(e.message, e.code === "NOT_CONCENTRATING" ? "info" : "error", 4000);
    }
    setBusy(false);
  };
  // Closing a card closes it on every deck.
  const dismiss = () => { drop(c.key); request("concentration.dismiss", { actorId: c.actorId, at: c.at }).catch(() => { /* this deck is closed anyway */ }); };
  const end = async () => {
    setBusy(true);
    try { await request("concentration.end", who); toast(`${c.name} stopped concentrating${c.spell ? ` on ${c.spell}` : ""}`, "ok"); drop(c.key); }
    catch (e) { toast(e.message, "error", 4000); }
    setBusy(false);
  };
  const r = c.result;
  return (
    <section class="leaf shadow-[var(--shadow)] overflow-hidden" aria-live="polite">
      <div class="bar flex items-center gap-2">
        <Brain size={16} aria-hidden="true" />
        <span class="flex-1 truncate">Concentration · {c.name}</span>
        <button type="button" class="press -mr-1 min-w-11 min-h-11 grid place-items-center rounded-[3px] hover:bg-black/15" aria-label={`Dismiss ${c.name}'s concentration check`} onClick={dismiss}><X size={16} aria-hidden="true" /></button>
      </div>
      <div class="p-3">
        <p class="text-ink-2 mb-2">Took {c.damage} damage{c.spell ? ` while concentrating on ${c.spell}` : " while concentrating"}.</p>
        {!r ? (
          <div class="flex items-center gap-3">
            <span class="cap text-ink-2">DC</span><span class="num text-3xl leading-none">{c.dc}</span>
            <Btn tone="red" class="ml-auto" disabled={busy} onClick={roll}><Dices size={16} aria-hidden="true" />Roll the save</Btn>
          </div>
        ) : (
          <div class="flex flex-wrap items-center gap-3">
            <span class="num text-3xl leading-none">{r.total}</span>
            <span class={`cap text-sm rounded-[3px] px-2 py-1 ${r.outcome === "success" ? "bg-ok-fill text-white" : "bg-bad-fill text-white"}`}>{r.outcome === "success" ? "Keeps it" : "Fails"}</span>
            <span class="text-sm text-ink-2">vs DC {r.dc}</span>
            {r.outcome !== "success" && r.still && (
              <span class="flex gap-2 ml-auto">
                <Btn tone="red" disabled={busy} onClick={end}>End concentration</Btn>
                <Btn onClick={dismiss}>Keep</Btn>
              </span>
            )}
            {r.outcome !== "success" && !r.still && <span class="text-sm text-ink-2 ml-auto">Concentration already ended.</span>}
          </div>
        )}
      </div>
    </section>
  );
}
