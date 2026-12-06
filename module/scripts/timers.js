// Effect timers: spells and conditions with a duration in rounds or turns. The Fight list shows how long each has
// left, and when a turn changes the deck is told about effects that have just run out ("Bless ends on Hans"),
// with a button to remove it. Foundry itself doesn't remove expired effects, so this is a reminder, not automation.

import { ActionError, need } from "./errors.js";

/**
 * One effect's timer from its duration, or null when it isn't timed in combat.
 * Works from what Foundry prepares on the effect: duration { type, remaining (rounds), label } and isExpired (v14).
 */
export function timerOf(effect) {
  if (!effect || effect.disabled) return null;
  const d = effect.duration ?? {};
  // v14 suppresses an effect once it has expired, so "suppressed" alone doesn't mean "not timed": an expired one
  // must still be found (for the "ends" reminder and Remove). Other suppressed effects (e.g. an unequipped item's)
  // are skipped below.
  const markedExpired = d.expired === true || effect.isExpired === true;
  if (effect.isSuppressed && !markedExpired) return null;
  // v14: { value, units: "rounds" | "turns" | "seconds"…, remaining (in those units, negative once past), expired }.
  // Older cores: { type: "turns", rounds, turns, remaining (in rounds) }.
  // (d.type is only read on older cores: on v14 it's a deprecated alias that logs a warning.)
  const unit = d.units === "rounds" || d.units === "turns" ? d.units
    : d.units === undefined && (d.type === "turns" || Number(d.rounds) > 0 || Number(d.turns) > 0) ? "rounds" : null;
  if (!unit) return null;
  const remaining = Number(d.remaining);
  if (!Number.isFinite(remaining) && !markedExpired) return null; // not in a running combat: Foundry shows it as time, not rounds
  // Run out: Foundry marked it, or the count is past zero. At exactly zero it's only run out when the effect has no
  // expiry event of its own (v14 can end an effect at a set combatant's turn start or end, later than the count).
  const expired = markedExpired || remaining < 0 || (remaining === 0 && !d.expiry);
  const n = Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining)) : 0;
  const short = unit === "turns" ? `${n}t` : `${n}r`;
  const left = expired ? "ends now" : d.label || `${n} ${unit === "turns" ? "turn" : "round"}${n === 1 ? "" : "s"}`;
  return { id: effect.id, name: effect.name ?? effect.label ?? "Effect", left, unit, n, short, expired };
}

/**
 * Every effect on an actor, its own and ones from its items, including suppressed ones (appliedEffects leaves out
 * suppressed effects, and v14 suppresses an effect as soon as it expires).
 */
const effectsOf = (actor) => {
  if (typeof actor?.allApplicableEffects === "function") { try { return [...actor.allApplicableEffects()]; } catch { /* fall through */ } }
  return actor?.appliedEffects?.length ? actor.appliedEffects : [...(actor?.effects ?? [])];
};

/**
 * The timed effects on an actor for the Fight list: run-out first, then soonest to end. Turns count as a fraction
 * of a round (turnsPerRound), so "1 turn" sorts before "3 rounds".
 */
export function timersOn(actor, max = 4, turnsPerRound = 6) {
  const list = [];
  for (const e of effectsOf(actor)) { const t = timerOf(e); if (t) list.push(t); }
  const when = (t) => (t.expired ? -1 : t.unit === "turns" ? t.n / Math.max(1, turnsPerRound) : t.n);
  return list.sort((a, b) => when(a) - when(b)).slice(0, max).map(({ id, name, left, short, expired }) => ({ id, name, left, short, expired }));
}

/** When an effect started, as a key: re-applying the same effect gives a new key. */
export function startKey(e) {
  const st = e.start ?? e.duration ?? {}; // v14 keeps when it started in effect.start
  return `${st.combat?.id ?? st.combat ?? ""}:${st.round ?? st.startRound ?? ""}:${st.turn ?? st.startTurn ?? ""}:${st.time ?? ""}`;
}

/**
 * Effects that have run out and haven't been announced yet. `seen` remembers announced ones (actor uuid + effect id
 * + its start), so each is announced once, and again only if the effect is re-applied. Only an effect that belongs
 * to the creature itself can be removed from the deck; one granted by an item is a reminder only.
 */
export function newlyExpired(combatants, seen) {
  const out = [];
  for (const c of combatants ?? []) {
    const actor = c.actor;
    if (!actor) continue;
    for (const e of effectsOf(actor)) {
      const t = timerOf(e);
      if (!t?.expired) continue;
      const start = startKey(e);
      const key = `${actor.uuid ?? actor.id}:${e.id}:${start}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const own = !e.parent || e.parent === actor || e.parent?.uuid === actor.uuid;
      out.push({ actorUuid: actor.uuid ?? null, actorName: c.name ?? actor.name, effectId: e.id, effectUuid: own ? e.uuid ?? null : null, start, name: t.name, removable: own && !!e.uuid });
    }
  }
  return out;
}

export function registerTimerHooks(bridge) {
  const seen = new Set();
  Hooks.on("combatTurnChange", (combat) => {
    if (!game.user?.isGM || game.users.activeGM?.id !== game.user.id || bridge.status !== "online") return;
    // Durations are recomputed for the new turn before reading them.
    for (const c of combat.combatants) for (const e of effectsOf(c.actor)) { try { e.updateDuration?.(); } catch { /* older core */ } }
    for (const x of newlyExpired(combat.combatants, seen)) {
      bridge.emit("notify", {
        text: x.removable ? `${x.name} ends on ${x.actorName}` : `${x.name} ends on ${x.actorName} (from an item: change it on the sheet)`, kind: "info",
        action: x.removable ? { label: "Remove", action: "effect.remove", params: { effectUuid: x.effectUuid, start: x.start } } : null,
      });
    }
  });
  Hooks.on("deleteCombat", () => seen.clear());
}

export const TIMER_ACTIONS = {
  /**
   * Remove an effect that has run out (the "Remove" button on an "ends" reminder). Checked again at the moment of
   * the tap: it must be the same application (start), belong to the creature, and still have run out.
   */
  "effect.remove": async ({ effectUuid, start }) => {
    const e = await fromUuid(String(need(effectUuid, "effectUuid")));
    if (!e) return { removed: false, name: null }; // already removed (by hand, or by another module)
    if (e.documentName !== "ActiveEffect" || e.parent?.documentName !== "Actor") throw new ActionError("NOT_ALLOWED", "Only an effect on a creature can be removed here.");
    if (start != null && startKey(e) !== String(start)) throw new ActionError("CHANGED", `${e.name} was applied again since, so it was left on.`);
    try { e.updateDuration?.(); } catch { /* older core */ }
    if (!timerOf(e)?.expired) throw new ActionError("NOT_EXPIRED", `${e.name} hasn't run out yet, so it was left on.`);
    const name = e.name;
    await e.delete();
    return { removed: true, name };
  },
};
