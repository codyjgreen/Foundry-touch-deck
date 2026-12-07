// Trapwright's questions for the GM, on the deck: "Nyx spotted the pit: show it, or keep it hidden?" and
// "Bram takes 9 bludgeoning: Apply". Built from Trapwright's own chat cards (their flags say what is still open),
// and answered through Trapwright's API, so the deck and the chat buttons do exactly the same thing.
import { ActionError, need } from "./errors.js";

/** At most this many cards at once, newest first. */
export const TRAP_PROMPT_LIMIT = 6;
/** Cards older than this are left to Foundry's chat (a question from last session isn't news). */
export const TRAP_PROMPT_MAX_AGE_MS = 2 * 60 * 60 * 1000;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", "#x27": "'", nbsp: " " };
const text = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&(#?\w+);/g, (m, e) => ENTITIES[e] ?? m).replace(/\s+/g, " ").trim();

/** Trapwright's API, when it is new enough to answer cards (0.2.1 or later). */
export function trapwrightAnswers() {
  const m = game.modules?.get?.("trapwright");
  return m?.active && typeof m.api?.answerSighting === "function" && typeof m.api?.applyDamage === "function" ? m.api : null;
}

function sightingPrompt(m, data, nameOf) {
  if (data.answer) return null;
  // "<p><strong>Nyx spotted Collapsing Roof.</strong><br>Passive Perception 19 vs DC 11</p>"
  const first = /<p>\s*<strong>([\s\S]*?)<\/strong>\s*<br\s*\/?>([\s\S]*?)<\/p>/.exec(m.content ?? "");
  return {
    id: m.id, kind: "sighting", at: m.timestamp,
    trap: nameOf(data.behavior), token: nameOf(data.token), players: data.names ?? "",
    headline: first ? text(first[1]) : null, detail: first ? text(first[2]) : null,
  };
}

function damagePrompt(m, data) {
  const targets = data.targets ?? [];
  if (!targets.some((t) => !t.applied)) return null;
  // Each row: "<li><span><strong>Name</strong> — details</span><button data-trapwright-apply="i">…" (rows without a
  // button took nothing to apply, so the button's index, not the row's, is the creature's place on the card).
  const lines = new Map();
  for (const row of (m.content ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)) {
    const idx = /data-trapwright-apply="(\d+)"/.exec(row[1]);
    const detail = /<\/strong>\s*—\s*([\s\S]*?)<\/span>/.exec(row[1]);
    if (idx) lines.set(Number(idx[1]), detail ? text(detail[1]) : "");
  }
  const title = /<h3>([\s\S]*?)<\/h3>/.exec(m.content ?? "");
  return {
    id: m.id, kind: "damage", at: m.timestamp, trap: title ? text(title[1]) : null,
    targets: targets.map((t, index) => ({ index, name: t.name ?? "?", detail: lines.get(index) ?? "", applied: !!t.applied }))
      .filter((t) => !t.applied).map(({ applied, ...t }) => t),
  };
}

/** The open Trapwright cards among chat messages, newest first. `nameOf(uuid)` names a trap or token (null if gone). */
export function trapPrompts(messages, { now = Date.now(), nameOf = () => null } = {}) {
  const out = [];
  for (const m of [...(messages ?? [])].reverse()) {
    if (out.length >= TRAP_PROMPT_LIMIT) break;
    if (!(now - (m.timestamp ?? 0) <= TRAP_PROMPT_MAX_AGE_MS)) continue;
    const f = m.flags?.trapwright;
    const p = f?.sighting ? sightingPrompt(m, f.sighting, nameOf) : f?.damage ? damagePrompt(m, f.damage) : null;
    if (p) out.push(p);
  }
  return out;
}

/** For the state snapshot: nothing at all unless Trapwright can take the answers. */
export function buildTrapPrompts() {
  if (!trapwrightAnswers()) return [];
  const nameOf = (uuid) => { try { return fromUuidSync(uuid)?.name ?? null; } catch { return null; } };
  return trapPrompts(game.messages?.contents ?? [], { nameOf });
}

const cardOrThrow = (messageId) => {
  const api = trapwrightAnswers();
  if (!api) throw new ActionError("NOT_AVAILABLE", "Update Trapwright to 0.2.1 or later to answer traps from the deck");
  const message = game.messages?.get(String(need(messageId, "messageId")));
  if (!message) throw new ActionError("NOT_FOUND", "That trap card was deleted in Foundry");
  return { api, message };
};

export const TRAP_ACTIONS = {
  /** Show a spotted trap to whoever spotted it ("finder"), to everyone ("all"), or keep it hidden ("keep"). */
  "trap.sighting": async ({ messageId, choice }) => {
    if (!["finder", "all", "keep"].includes(choice)) throw new ActionError("BAD_PARAMS", "Choose finder, all or keep");
    const { api, message } = cardOrThrow(messageId);
    const done = await api.answerSighting(message, choice);
    return { answered: done ?? null };
  },
  /** Apply a trap's damage and conditions to one creature on the card (its index) or "all" still waiting. */
  "trap.apply": async ({ messageId, which = "all" }) => {
    if (which !== "all" && !Number.isInteger(Number(which))) throw new ActionError("BAD_PARAMS", "Pick a creature or all");
    const { api, message } = cardOrThrow(messageId);
    const done = await api.applyDamage(message, which === "all" ? "all" : Number(which));
    return { applied: done?.length ?? 0 };
  },
};
