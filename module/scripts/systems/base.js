// Shared helpers + the generic adapter every system adapter extends.
import { absUrl, appliedKeys, enrich, messageOptions, normalizeMode, userSpeaker } from "../compat.js";

export const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
export const signed = (n) => (n == null ? "—" : n >= 0 ? `+${n}` : `${n}`);
export const loc = (s) => (s ? game.i18n.localize(s) : "");

/** Flatten a trait-ish value (Set, Array, {value,custom}, string) into readable text. */
export function traitText(t, labels = {}) {
  if (!t) return "";
  const lbl = (k) => {
    const v = labels[k];
    return loc(typeof v === "string" ? v : v?.label ?? k);
  };
  const vals = t instanceof Set ? [...t] : Array.isArray(t) ? t : t.value instanceof Set ? [...t.value] : Array.isArray(t.value) ? t.value : typeof t === "string" ? [t] : [];
  const parts = vals.map((v) => (typeof v === "string" ? lbl(v) : v?.label ?? v?.type ?? String(v)));
  if (t.custom) parts.push(t.custom);
  return parts.filter(Boolean).join(", ");
}

export class BaseAdapter {
  id = "generic";

  // ---- summaries -------------------------------------------------------
  summarize(token) {
    const actor = token.actor;
    const hp = this.hp(actor, token);
    return {
      tokenId: token.id,
      actorId: actor?.id ?? null,
      name: token.name,
      img: absUrl(actor?.img && !/mystery-man/.test(actor.img) ? actor.img : token.document.texture?.src),
      hidden: token.document.hidden,
      hp,
      ac: actor ? this.ac(actor) : null,
      subtitle: actor ? this.subtitle(actor) : "",
      defenses: actor ? this.defenses(actor) : [],
      resources: actor ? this.resources(actor) : [],
      conditions: actor ? this.conditions(actor) : [],
      applied: actor ? appliedKeys(actor) : [],
      checks: actor ? this.checks(actor) : {},
      attacks: actor ? this.attacks(actor).slice(0, 40) : [],
    };
  }

  hpPath() { return null; }
  hp(actor, token) {
    const path = this.hpPath();
    if (path) {
      const hp = foundry.utils.getProperty(actor, path);
      if (hp && hp.max != null) return { value: num(hp.value) ?? 0, max: num(hp.max) ?? 0, temp: num(hp.temp) ?? 0, path };
    }
    // Generic: use the token's bar1 attribute.
    const bar = token?.document?.getBarAttribute?.("bar1");
    if (bar?.type === "bar") return { value: bar.value, max: bar.max, temp: 0, path: `system.${bar.attribute}` };
    return null;
  }
  ac() { return null; }
  subtitle() { return ""; }
  defenses() { return []; }
  resources() { return []; }
  conditions(actor) {
    const out = [];
    const effects = [...(actor.appliedEffects ?? actor.effects ?? [])];
    for (const id of actor.statuses ?? []) {
      const fx = effects.find((e) => e.statuses?.has?.(id));
      const se = CONFIG.statusEffects.find((s) => s.id === id);
      // Statuses no effect carries and Foundry doesn't list (vision-5e's "magical", "thinking", …) describe
      // what senses can detect, not conditions: showing them as red chips on every creature was noise.
      if (!fx && !se) continue;
      if (se?.hud === false && !fx) continue;
      const raw = fx?.name || loc(se?.name ?? se?.label) || id;
      out.push({ id, label: raw === id ? id.replace(/(^|[-_ ])(\w)/g, (_, sp, c) => (sp ? " " : "") + c.toUpperCase()) : raw });
    }
    return out;
  }
  checks() { return {}; }
  /** Extra at-a-glance numbers for the Party (GM screen) view: { passives: [{label, value}], dc, ... }. */
  partyInfo() { return {}; }
  /** Numeric total from whatever a system's roll method returned. */
  /**
   * What an attack/damage roll produced, for the deck: attack → total, crit/fumble and hit/miss against
   * each current target's AC; damage → total plus per-type parts (kept so applying respects resistances).
   */
  rollSummary(result, part) {
    const list = Array.isArray(result) ? result : result?.rolls ?? (result ? [result] : []);
    const rolls = list.filter((r) => typeof r?.total === "number");
    if (!rolls.length) return {};
    if (String(part).startsWith("attack")) {
      const r = rolls[0];
      const crit = !!r.isCritical, fumble = !!r.isFumble;
      const vs = [...(game.user?.targets ?? [])].map((t) => {
        const ac = t.actor ? this.ac(t.actor) : null;
        return { tokenId: t.id, name: t.name, ac, hit: crit ? true : fumble ? false : ac == null ? null : r.total >= ac };
      });
      return { kind: "attack", total: r.total, formula: r.formula, crit, fumble, vs };
    }
    if (part === "damage" || part === "crit") {
      const parts = rolls.map((r) => ({ total: r.total, type: r.options?.type ?? null, properties: [...(r.options?.properties ?? [])] }));
      return { kind: "damage", total: parts.reduce((n, x) => n + x.total, 0), formula: rolls.map((r) => r.formula).join(" + "), crit: part === "crit", parts };
    }
    return {};
  }

  // ---- group damage with saves ----------------------------------------
  /** The save a damage message came with: {abilities, dc, onSave, item, guessed?} or null. */
  messageSave() { return null; }
  /** The save behind one of the actor's attacks ("itemId:activityId"), or null. */
  attackSave() { return null; }
  /** Saves the GM can call for: [{key, label}]. Empty = this system can't roll saves from the deck. */
  saveOptions() { return []; }
  /** Roll a save: {total, formula, nat, outcome: "success"|"failure"|null}. */
  async rollSave() { throw Object.assign(new Error("Saving throws aren't supported for this game system"), { code: "NOT_SUPPORTED" }); }
  /** Damage multiplier for a save outcome. onSave: "half" | "none" (no damage on a save) | "full". */
  outcomeMultiplier(outcome, onSave = "half") {
    if (outcome !== "success") return 1;
    return onSave === "none" ? 0 : onSave === "full" ? 1 : 0.5;
  }
  /** How much HP this would take off (after resistances where the system knows them), or null if unknown. */
  estimateDamage(actor, { total, multiplier = 1 }) { return Math.floor(Math.abs(total) * multiplier); }
  /** HP before a change, so it can be undone: {value, temp, tempmax?}. */
  hpSnapshot(actor, token) {
    const hp = this.hp(actor, token);
    return hp ? { value: hp.value, temp: hp.temp ?? 0 } : null;
  }
  async restoreHp(actor, token, snap) {
    const hp = this.hp(actor, token);
    if (!hp?.path || !snap) return;
    const upd = { [`${hp.path}.value`]: snap.value };
    if (this.hpPath()) upd[`${hp.path}.temp`] = snap.temp ?? 0;
    if (snap.tempmax != null) upd[`${hp.path}.tempmax`] = snap.tempmax;
    await actor.update(upd);
  }

  /** Short or long rest without dialogs. Returns true when it ran. Generic systems can't rest. */
  async rest() { throw Object.assign(new Error("Rests aren't supported for this game system"), { code: "NOT_SUPPORTED" }); }
  canRest() { return false; }
  /** What a rest would give this actor, as short phrases ("HP 17 → 35", "2 spell slots"). Estimates. */
  restPreview() { return []; }
  /** Numbers a rest changes, read before and after so the deck can say what actually happened. */
  restSnapshot(actor, token) { const hp = this.hp(actor, token); return hp ? { hp: hp.value } : {}; }
  /** Phrases for what changed between two snapshots. */
  restChanges(before, after) {
    const out = [];
    if (before?.hp != null && after?.hp != null && after.hp !== before.hp) out.push(`HP ${before.hp} → ${after.hp}`);
    return out;
  }

  /** Apply rolled damage (or healing) to an actor. Generic systems: just the total through adjustHp. */
  async applyDamage(actor, token, { total, multiplier = 1, heal = false }) {
    const n = Math.floor(Math.abs(total) * multiplier);
    return this.adjustHp(actor, token, heal ? n : -n);
  }

  rollTotal(r) {
    const roll = Array.isArray(r) ? r[0] : r?.rolls?.[0] ?? r;
    return typeof roll?.total === "number" ? roll.total : null;
  }
  attacks(actor) {
    return actor.items
      .filter((i) => ["weapon", "attack", "melee", "ranged"].includes(i.type))
      .map((i) => ({ id: i.id, label: i.name, img: absUrl(i.img), detail: i.type, parts: ["use"] }));
  }

  // ---- actions ---------------------------------------------------------
  async rollCheck(actor, { kind }) {
    throw new Error(`Checks of kind "${kind}" aren't supported for system ${game.system.id}`);
  }
  async rollAttack(actor, { attackId }) {
    const item = actor.items.get(attackId);
    if (!item) throw new Error("Item not found");
    if (item.use) return item.use();
    if (item.roll) return item.roll();
    return item.toMessage?.();
  }

  async rollFormula({ formula, flavor, actor, token, mode }) {
    const roll = new Roll(formula, actor?.getRollData?.() ?? {});
    await roll.evaluate();
    // No actor (dice tray): speak as the GM user, not whatever token happens to be selected.
    const speaker = actor || token ? ChatMessage.getSpeaker({ actor, token: token?.document }) : userSpeaker();
    return roll.toMessage({ flavor, speaker }, messageOptions(mode));
  }

  async adjustHp(actor, token, delta) {
    const hp = this.hp(actor, token);
    if (!hp) throw new Error("This actor has no HP attribute the deck understands");
    let { value, max, temp } = hp;
    const update = {};
    if (delta < 0 && temp > 0 && hp.path.endsWith("hp")) {
      const absorbed = Math.min(temp, -delta);
      temp -= absorbed;
      delta += absorbed;
      update[`${hp.path}.temp`] = temp;
    }
    value = Math.max(0, Math.min(max, value + delta));
    update[`${hp.path}.value`] = value;
    await actor.update(update);
    return { value, max, temp };
  }

  // ---- statblock -------------------------------------------------------
  async statblock(actor) {
    const sections = [];
    const bio = foundry.utils.getProperty(actor, "system.details.biography.value")
      ?? foundry.utils.getProperty(actor, "system.biography")
      ?? foundry.utils.getProperty(actor, "system.description");
    const items = await this.itemEntries(actor.items.contents);
    if (items.length) sections.push({ title: "Items & abilities", entries: items });
    if (typeof bio === "string" && bio.trim()) sections.push({ title: "Description", html: await enrich(bio, { relativeTo: actor }), open: false });
    return { name: actor.name, img: absUrl(actor.img), subtitle: this.subtitle(actor), stats: [], sections };
  }

  /** "What does this do?" for one item: description (enriched, inline rolls tappable) plus quick facts. */
  async describeItem(actor, item, activityId) {
    const desc = foundry.utils.getProperty(item, "system.description.value") ?? foundry.utils.getProperty(item, "system.description");
    return {
      name: item.name,
      img: absUrl(item.img),
      type: item.type,
      facts: this.itemFacts(item, activityId).filter((f) => f.value != null && f.value !== ""),
      html: typeof desc === "string" ? await enrich(desc, { relativeTo: item, rollData: item.getRollData?.() }) : "",
    };
  }
  itemFacts() { return []; }

  async itemEntries(items, meta = () => "") {
    const out = [];
    for (const item of items) {
      const desc = foundry.utils.getProperty(item, "system.description.value") ?? foundry.utils.getProperty(item, "system.description");
      out.push({
        name: item.name,
        meta: meta(item),
        html: typeof desc === "string" ? await enrich(desc, { relativeTo: item, rollData: item.getRollData?.() }) : "",
      });
    }
    return out;
  }
}

export const d20Mode = (mode) => ({ advantage: mode === "adv", disadvantage: mode === "dis" });
export { normalizeMode };
