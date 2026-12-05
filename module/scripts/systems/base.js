// Shared helpers + the generic adapter every system adapter extends.
import { absUrl, appliedKeys, enrich, messageOptions, normalizeMode } from "../compat.js";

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
      const raw = fx?.name || loc(se?.name ?? se?.label) || id;
      out.push({ id, label: raw === id ? id.replace(/(^|[-_ ])(\w)/g, (_, sp, c) => (sp ? " " : "") + c.toUpperCase()) : raw });
    }
    return out;
  }
  checks() { return {}; }
  /** Extra at-a-glance numbers for the Party (GM screen) view: { passives: [{label, value}], dc, ... }. */
  partyInfo() { return {}; }
  /** Numeric total from whatever a system's roll method returned. */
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
    return roll.toMessage({ flavor, speaker: ChatMessage.getSpeaker({ actor, token: token?.document }) }, messageOptions(mode));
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
