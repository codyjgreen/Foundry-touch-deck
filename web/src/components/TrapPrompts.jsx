// Trapwright's questions for the GM: a trap was spotted (show it to the player, to everyone, or keep it hidden),
// or a trap's damage is waiting for Apply. The cards come from Foundry (the module reads Trapwright's chat cards),
// so they are the same on every deck and close everywhere once answered here or in Foundry.
import { useState } from "preact/hooks";
import { Eye, EyeOff, HeartCrack, Users, X } from "lucide-preact";
import { signal } from "@preact/signals";
import { state, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn } from "./ui.jsx";

/** Cards put away on this deck for now ("Later"). They stay open in Foundry's chat. */
const later = signal(new Set());

export function TrapPrompts() {
  const list = (state.value.trapPrompts ?? []).filter((p) => !later.value.has(p.id));
  if (!list.length) return null;
  return list.map((p) => (p.kind === "sighting" ? <Sighting key={p.id} p={p} /> : <Damage key={p.id} p={p} />));
}

const putAway = (id) => { later.value = new Set([...later.value, id]); };

async function send(action, params, done) {
  try {
    const r = await request(action, params);
    toast(done(r), "ok", 2600);
  } catch (e) {
    toast(e.message, "error", 5000);
  }
}

function Card({ icon: Icon, title, id, children }) {
  return (
    <section class="leaf shadow-[var(--shadow)] overflow-hidden" aria-live="polite">
      <div class="bar flex items-center gap-2">
        <Icon size={16} aria-hidden="true" />
        <span class="flex-1 truncate">{title}</span>
        <button type="button" class="press -mr-1 min-h-11 px-2 rounded-[3px] text-sm hover:bg-black/15" title="Hide on this deck; it stays open in Foundry's chat" aria-label={`Answer later: hide ${title} on this deck`} onClick={() => putAway(id)}>
          Later<X size={14} class="inline ml-1 -mt-0.5" aria-hidden="true" />
        </button>
      </div>
      <div class="p-3">{children}</div>
    </section>
  );
}

function Sighting({ p }) {
  const headline = p.headline ?? `${p.token ?? "Someone"} spotted ${p.trap ?? "a trap"}.`;
  const who = p.players || "them";
  const answer = (choice) => send("trap.sighting", { messageId: p.id, choice }, (r) => (
    !r?.answered ? "Already answered" : choice === "keep" ? `${p.trap ?? "The trap"} stays hidden` : choice === "all" ? `Everyone can see ${p.trap ?? "the trap"}` : `${who} can see ${p.trap ?? "the trap"}`));
  return (
    <Card icon={Eye} title={`Trap spotted · ${p.trap ?? "?"}`} id={p.id}>
      <p class="font-semibold">{headline}</p>
      {p.detail && <p class="text-sm text-ink-2">{p.detail}. The players don't know yet.</p>}
      <div class="flex flex-wrap gap-2 mt-3">
        <Btn tone="red" onClick={() => answer("finder")}><Eye size={16} aria-hidden="true" />Show to {who}</Btn>
        <Btn onClick={() => answer("all")}><Users size={16} aria-hidden="true" />Show everyone</Btn>
        <Btn onClick={() => answer("keep")}><EyeOff size={16} aria-hidden="true" />Keep hidden</Btn>
      </div>
    </Card>
  );
}

function Damage({ p }) {
  const apply = (which, name) => send("trap.apply", { messageId: p.id, which }, (r) => (
    !r?.applied ? "Nothing left to apply" : which === "all" ? `Applied to ${r.applied} creature${r.applied === 1 ? "" : "s"}` : `Applied to ${name}`));
  return (
    <Card icon={HeartCrack} title={`Trap damage · ${p.trap ?? "?"}`} id={p.id}>
      <ul class="flex flex-col gap-2">
        {p.targets.map((t) => (
          <li key={t.index} class="flex items-center gap-3">
            <span class="flex-1 min-w-0"><span class="font-semibold">{t.name}</span>{t.detail && <span class="block text-sm text-ink-2">{t.detail}</span>}</span>
            <Btn size="sm" tone="red" onClick={() => apply(t.index, t.name)}>Apply</Btn>
          </li>
        ))}
      </ul>
      {p.targets.length > 1 && <div class="flex justify-end mt-3"><Btn tone="red" onClick={() => apply("all")}><HeartCrack size={16} aria-hidden="true" />Apply to all</Btn></div>}
      <p class="text-sm text-ink-2 mt-2">Nothing changes on a sheet until you apply it.</p>
    </Card>
  );
}
