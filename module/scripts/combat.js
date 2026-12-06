// Combat helpers: concentration checks after damage, delaying a turn, reactions, legendary actions, lair reminders.
import { deckCombat } from "./combatPick.js";
import { isPlayerCharacter } from "./state.js";
import { getAdapter } from "./systems/index.js";
import { ActionError, need } from "./errors.js";
import { isDriver } from "./driver.js";
import { MODULE_ID } from "./constants.js";

const combatOrThrow = () => deckCombat() ?? (() => { throw new ActionError("NO_COMBAT", "No combat on this scene"); })();
function combatantOrThrow(combat, id) {
  const c = combat.combatants.get(need(id, "combatantId"));
  if (!c) throw new ActionError("NOT_FOUND", "Combatant not found");
  return c;
}

/** The actor for a deck request: a token on the viewed scene, else a world actor. */
function actorFrom({ tokenId, actorId }) {
  const token = tokenId ? canvas.tokens?.get(tokenId) : null;
  const actor = token?.actor ?? (actorId ? game.actors.get(actorId) : null);
  if (!actor) throw new ActionError("NOT_FOUND", "That creature isn't on this scene any more");
  return { actor, token };
}

// ---- concentration ------------------------------------------------------------------------------
/** dnd5e: DC 10 or half the damage, whichever is higher (capped at 30 in the 2024 rules). */
export function concentrationDc(damage) {
  return Math.min(30, Math.max(10, Math.floor(Math.max(0, damage) / 2)));
}

/** What the creature is concentrating on, for the prompt ("Bless"). */
export function concentrationName(actor) {
  // The bare status effect is itself called "Concentrating"; that isn't a spell name.
  const spell = (n) => (n && !/^concentrat/i.test(n) ? n : null);
  try {
    const eff = [...(actor.concentration?.effects ?? [])][0];
    if (eff) return spell(eff.name);
  } catch { /* not dnd5e */ }
  const e = (actor.appliedEffects ?? actor.effects ?? []).find?.((x) => x.statuses?.has?.("concentrating"));
  return spell(e?.name);
}

export const isConcentrating = (actor) => !!actor?.statuses?.has?.("concentrating");

/** HP + temp HP, so damage soaked by temp HP still counts as damage taken. */
export const hpPool = (actor) => {
  const hp = actor?.system?.attributes?.hp;
  return hp ? (Number(hp.value) || 0) + (Number(hp.temp) || 0) : null;
};

// ---- legendary actions --------------------------------------------------------------------------
/** dnd5e legendary actions / resistances / lair as compact data for the combat tracker, or null. */
export function bossInfo(actor) {
  const r = actor?.system?.resources;
  if (!r) return null;
  const leg = r.legact?.max ? [Math.max(0, Number(r.legact.value) || 0), Number(r.legact.max)] : null;
  const res = r.legres?.max ? [Math.max(0, Number(r.legres.value) || 0), Number(r.legres.max)] : null;
  const lair = r.lair?.value ? Number(r.lair.initiative ?? 20) || 20 : null;
  return leg || res || lair ? { leg, res, lair } : null;
}

// Concentration cards are shown on every deck: when one deck settles a check, the others hear about it.
let bridgeRef = null;
const emit = (event, data) => { try { bridgeRef?.emit(event, data); } catch { /* deck not connected */ } };

export const COMBAT_ACTIONS = {
  /** Roll a concentration save at a DC (dnd5e rollConcentration with a target). */
  "concentration.roll": async ({ tokenId, actorId, dc, mode, rollMode, at }) => {
    const { actor } = actorFrom({ tokenId, actorId });
    const target = Number(dc);
    if (!Number.isFinite(target) || target < 1 || target > 40) throw new ActionError("BAD_PARAMS", "DC must be a number");
    // A card left on another deck must not roll a second save for concentration that already ended.
    if (!isConcentrating(actor)) {
      emit("concentration.done", { actorId: actor.id, at: at ?? null });
      throw new ActionError("NOT_CONCENTRATING", `${actor.name} isn't concentrating any more.`);
    }
    if (typeof actor.rollConcentration !== "function") throw new ActionError("NOT_SUPPORTED", "Concentration checks aren't supported for this game system");
    const res = await actor.rollConcentration({ target, ...(mode === "adv" ? { advantage: true } : mode === "dis" ? { disadvantage: true } : {}) }, { configure: false }, { rollMode: rollMode ?? "gm", create: true });
    const roll = Array.isArray(res) ? res[0] : res?.rolls?.[0] ?? res;
    if (!roll || typeof roll.total !== "number") throw new ActionError("CANCELLED", "The check was cancelled");
    const success = typeof roll.isSuccess === "boolean" ? roll.isSuccess : roll.total >= target;
    const out = { name: actor.name, total: roll.total, dc: target, outcome: success ? "success" : "failure", still: isConcentrating(actor) };
    emit("concentration.result", { actorId: actor.id, at: at ?? null, result: out });
    return out;
  },
  /** "Keep" / dismiss a concentration card: closes it on every deck. */
  "concentration.dismiss": async ({ actorId, at }) => {
    emit("concentration.done", { actorId: need(actorId, "actorId"), at: at ?? null });
    return { ok: true };
  },
  /** Drop concentration (after a failed check). */
  "concentration.end": async ({ tokenId, actorId }) => {
    const { actor } = actorFrom({ tokenId, actorId });
    if (typeof actor.endConcentration === "function") await actor.endConcentration();
    else if (typeof actor.toggleStatusEffect === "function") await actor.toggleStatusEffect("concentrating", { active: false });
    else throw new ActionError("NOT_SUPPORTED", "Can't end concentration in this game system");
    emit("concentration.done", { actorId: actor.id, at: null });
    return { name: actor.name, still: isConcentrating(actor) };
  },

  /**
   * Delay: act after the next creature in the order. The initiative becomes just below the next one's;
   * if it was this creature's turn, the turn moves on to that next creature.
   */
  "combat.delay": async ({ combatantId }) => {
    const combat = combatOrThrow();
    const cb = combatantOrThrow(combat, combatantId);
    const order = combat.turns;
    const i = order.findIndex((x) => x.id === cb.id);
    const after = order.slice(i + 1).find((x) => !x.isDefeated);
    if (!after) throw new ActionError("BAD_PARAMS", `${cb.name} is already last in the order`);
    const base = Number(after.initiative ?? 0);
    const wasCurrent = combat.combatant?.id === cb.id;
    await cb.update({ initiative: Math.round((base - 0.01) * 100) / 100, [`flags.${MODULE_ID}.delayed`]: true });
    if (wasCurrent && combat.started) {
      const idx = combat.turns.findIndex((x) => x.id === after.id);
      if (idx >= 0) await combat.update({ turn: idx });
    }
    return { name: cb.name, after: after.name, initiative: cb.initiative };
  },

  /** Mark a creature's reaction used (or not). Cleared when its turn starts. */
  "combat.reaction": async ({ combatantId, used = "toggle" }) => {
    const cb = combatantOrThrow(combatOrThrow(), combatantId);
    const now = !!cb.getFlag?.(MODULE_ID, "reaction");
    const next = used === "toggle" ? !now : !!used;
    await cb.update({ [`flags.${MODULE_ID}.reaction`]: next });
    return { name: cb.name, used: next };
  },

  /** Spend (delta -1), give back (+1) or refill legendary actions / resistances. kind: "leg" | "res". */
  "combat.legendary": async ({ combatantId, tokenId, actorId, kind = "leg", delta = -1, reset = false }) => {
    let actor;
    if (combatantId) actor = combatantOrThrow(combatOrThrow(), combatantId).actor;
    else ({ actor } = actorFrom({ tokenId, actorId }));
    const key = kind === "res" ? "legres" : "legact";
    const res = actor?.system?.resources?.[key];
    if (!res?.max) throw new ActionError("BAD_PARAMS", `${actor?.name ?? "That creature"} has no legendary ${kind === "res" ? "resistances" : "actions"}`);
    const max = Number(res.max);
    const spent = Math.max(0, Math.min(max, reset ? 0 : (Number(res.spent) || 0) - Number(delta)));
    await actor.update({ [`system.resources.${key}.spent`]: spent });
    return { name: actor.name, kind, value: max - spent, max };
  },
};

/**
 * Hooks: concentration prompts when a concentrating creature loses HP (from anywhere), reactions and
 * legendary actions refreshed when a creature's turn starts, and a lair-action reminder at its initiative.
 */
export function registerCombatHooks(bridge) {
  bridgeRef = bridge;
  // Concentration ended anywhere (the sheet, a spell running out, the deck): every deck drops its cards for it.
  Hooks.on("deleteActiveEffect", (effect) => {
    if (!effect.statuses?.has?.("concentrating")) return;
    const actor = effect.parent;
    if (actor?.documentName === "Actor" && !isConcentrating(actor)) emit("concentration.done", { actorId: actor.id, at: null });
  });
  // Last known HP + temp per actor (token actors by uuid), so damage applied by a player's client is seen too:
  // preUpdateActor only runs on the client that makes the change.
  const pools = new Map();
  const keyOf = (actor) => actor.uuid ?? actor.id;
  const seed = () => {
    for (const t of canvas?.tokens?.placeables ?? []) if (t.actor) { const p = hpPool(t.actor); if (p != null) pools.set(keyOf(t.actor), p); }
    for (const c of deckCombat()?.combatants ?? []) if (c.actor) { const p = hpPool(c.actor); if (p != null) pools.set(keyOf(c.actor), p); }
  };
  Hooks.on("canvasReady", seed);
  Hooks.on("ready", seed);
  Hooks.on("createCombatant", seed);
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    const pool = hpPool(actor);
    if (pool != null) options.ftdHpBefore = pool;
  });
  Hooks.on("updateActor", (actor, changes, options) => {
    if (!game.user?.isGM) return;
    const before = options?.ftdHpBefore ?? pools.get(keyOf(actor));
    const after = hpPool(actor);
    if (after != null) pools.set(keyOf(actor), after);
    if (bridge.status !== "online" || before == null || after == null) return;
    const damage = before - after;
    // A monster at 0 HP: offer "Mark defeated" (not automatic: some come back, regenerate or have a second form).
    if (damage > 0 && after <= 0 && before > 0 && isDriver() && !isPlayerCharacter(actor)) {
      const cb = deckCombat()?.combatants.find((c) => c.actor === actor || (c.actor?.uuid && c.actor.uuid === actor.uuid));
      if (cb && !cb.isDefeated) {
        bridge.emit("notify", { text: `${cb.name} is at 0 HP`, kind: "info", action: { label: "Mark defeated", action: "combat.defeated", params: { combatantId: cb.id, defeated: true } } });
      }
    }
    if (!(damage > 0) || !isConcentrating(actor)) return;
    const token = actor.token?.object ?? canvas.tokens?.placeables.find((t) => t.actor?.id === actor.id) ?? null;
    bridge.emit("concentration", {
      actorId: actor.id, tokenId: token?.id ?? null, name: token?.name ?? actor.name, img: actor.img ?? null,
      damage, dc: concentrationDc(damage), spell: concentrationName(actor), at: Date.now(),
    });
  });

  Hooks.on("combatTurnChange", async (combat, prior, current) => {
    if (!isDriver()) return;
    const cb = combat.combatant;
    if (!cb) return;
    // Reactions and the "delayed" mark reset when the creature's own turn comes round.
    const flags = cb.flags?.[MODULE_ID] ?? {};
    if (flags.reaction || flags.delayed) await cb.update({ [`flags.${MODULE_ID}.reaction`]: false, [`flags.${MODULE_ID}.delayed`]: false });
    // Legendary actions come back at the start of the creature's turn.
    const leg = cb.actor?.system?.resources?.legact;
    if (leg?.max && Number(leg.spent) > 0) await cb.actor.update({ "system.resources.legact.spent": 0 });
    // Lair action reminder: the order just passed a lair's initiative (20 by default), or a new round started below it.
    const before = prior?.turn != null ? combat.turns[prior.turn]?.initiative : null;
    const nowInit = cb.initiative;
    for (const c of combat.combatants) {
      const lair = bossInfo(c.actor)?.lair;
      if (!lair || c.isDefeated) continue;
      const crossed = (prior?.round !== current?.round && nowInit != null && nowInit < lair) || (before != null && nowInit != null && before >= lair && nowInit < lair);
      if (crossed && bridge.status === "online") bridge.emit("notify", { text: `Lair action: ${c.name} (initiative ${lair})`, kind: "info" });
    }
  });
}
