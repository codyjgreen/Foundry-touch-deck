// Pathfinder 2e (8.x on Foundry v14). Statistic#roll takes { messageMode, rollTwice, skipDialog }.
import { BaseAdapter, num, signed, loc, traitText } from "./base.js";
import { absUrl, enrich, normalizeMode } from "../compat.js";

const rollTwice = (mode) => (mode === "adv" ? "keep-higher" : mode === "dis" ? "keep-lower" : false);
const rollArgs = ({ mode, rollMode }) => ({ skipDialog: true, rollTwice: rollTwice(mode), messageMode: normalizeMode(rollMode) });

export class Pf2eAdapter extends BaseAdapter {
  id = "pf2e";

  hpPath() { return "system.attributes.hp"; }
  ac(actor) { return num(actor.system.attributes?.ac?.value); }
  partyInfo(actor) {
    const dc = (stat) => num(stat?.dc?.value ?? (stat?.mod != null ? 10 + stat.mod : null));
    return {
      passives: [["Perc DC", actor.perception], ["Will DC", actor.saves?.will]].filter(([, x]) => x).map(([label, x]) => ({ label, value: dc(x) })),
      speed: num(actor.system.attributes?.speed?.value ?? actor.system.attributes?.speed?.total),
      level: num(actor.level ?? actor.system.details?.level?.value),
      // The party's "DC" column: the best spell DC, or the class DC (fighters, rogues…).
      dc: (() => {
        const spell = (actor.spellcasting?.contents ?? []).map((e) => num(e?.statistic?.dc?.value)).filter((x) => x != null);
        return spell.length ? Math.max(...spell) : num(actor.classDC?.dc?.value);
      })(),
    };
  }
  subtitle(actor) {
    const traits = [...(actor.system.traits?.value ?? [])].slice(0, 4).map((t) => loc(CONFIG.PF2E?.creatureTraits?.[t] ?? t)).join(", ");
    return [actor.level != null && `Level ${actor.level}`, traits].filter(Boolean).join(" · ");
  }
  defenses(actor) {
    const out = [];
    if (actor.perception) out.push({ label: "Perc", value: signed(actor.perception.mod) });
    for (const s of ["fortitude", "reflex", "will"]) if (actor.saves?.[s]) out.push({ label: s.slice(0, 4).replace(/^./, (c) => c.toUpperCase()), value: signed(actor.saves[s].mod) });
    const speed = actor.system.attributes?.speed?.total ?? actor.system.movement?.speeds?.land?.value;
    if (speed) out.push({ label: "Speed", value: speed });
    return out;
  }
  resources(actor) {
    const r = actor.system.resources ?? {};
    const out = [];
    if (r.heroPoints?.max) out.push({ label: "Hero", value: r.heroPoints.value, max: r.heroPoints.max });
    if (r.focus?.max) out.push({ label: "Focus", value: r.focus.value, max: r.focus.max });
    const dying = actor.getCondition?.("dying")?.value;
    if (dying) out.push({ label: "Dying", value: dying });
    return out;
  }
  conditions(actor) {
    const list = actor.conditions?.active ?? actor.itemTypes?.condition ?? [];
    // PF2e already names valued conditions with their value ("Drained 1"); add it only when it isn't there.
    const withValue = (c) => (c.value && !String(c.name).endsWith(` ${c.value}`) ? `${c.name} ${c.value}` : c.name);
    return list.map((c) => ({ id: c.id, label: withValue(c) }));
  }
  checks(actor) {
    return {
      saves: ["fortitude", "reflex", "will"].filter((s) => actor.saves?.[s]).map((s) => ({ key: s, label: loc(actor.saves[s].label) || s, mod: actor.saves[s].mod })),
      skills: Object.entries(actor.skills ?? {}).map(([slug, st]) => ({ key: slug, label: st.label ?? slug, mod: st.mod })).sort((a, b) => a.label.localeCompare(b.label)),
      other: [
        ...(actor.perception ? [{ kind: "perception", key: "perception", label: "Perception", mod: actor.perception.mod }] : []),
        { kind: "initiative", key: "init", label: "Initiative", mod: actor.initiative?.mod ?? actor.perception?.mod },
      ],
    };
  }
  attacks(actor) {
    const strikes = (actor.system.actions ?? []).filter((a) => a.type === "strike" && a.visible !== false);
    const out = strikes.map((s, i) => {
      const variants = s.variants ?? [];
      const parts = variants.slice(0, 3).map((_, n) => (n === 0 ? "attack" : `attack${n + 1}`));
      const partLabels = Object.fromEntries(variants.slice(0, 3).map((v, n) => [n === 0 ? "attack" : `attack${n + 1}`, v.label?.replace(/^Strike\s*/i, "") ?? `MAP ${n}`]));
      return {
        id: `strike:${s.slug ?? i}`,
        label: s.label ?? s.item?.name,
        img: absUrl(s.imageUrl ?? s.item?.img),
        detail: (s.traits ?? []).map((t) => t.label).slice(0, 4).join(", "),
        parts: [...parts, "damage", "crit"],
        partLabels,
      };
    });
    for (const item of actor.itemTypes?.action ?? []) {
      out.push({ id: `item:${item.id}`, label: item.name, img: absUrl(item.img), detail: item.system.actionType?.value ?? "", parts: ["use"] });
    }
    return out;
  }

  async rollCheck(actor, { kind, key, mode, rollMode, configure = false }) {
    const args = rollArgs({ mode, rollMode });
    if (configure) delete args.skipDialog; // a player rolling their own dice gets pf2e's own check dialog
    if (kind === "skill") return actor.skills?.[key]?.roll(args) ?? Promise.reject(new Error(`No skill ${key}`));
    if (kind === "save") return actor.saves?.[key]?.roll(args) ?? Promise.reject(new Error(`No save ${key}`));
    if (kind === "perception") return actor.perception.roll(args);
    if (kind === "initiative") return actor.initiative?.roll({ ...args, createCombatant: true }) ?? actor.rollInitiative({ createCombatants: true });
    throw new Error(`Unknown check kind "${kind}"`);
  }

  // ---- group damage with saves (basic saves: crit success 0, success ½, failure 1, crit failure ×2) ----
  saveOptions() {
    const labels = { fortitude: "Fortitude", reflex: "Reflex", will: "Will" };
    return Object.entries(labels).map(([key, label]) => ({ key, label: loc(CONFIG.PF2E?.saves?.[key]) || label }));
  }

  /** A spell's save from its damage card: the defense on the spell, the caster's spell DC, basic or not. */
  messageSave(m) {
    let item = null;
    try { item = m.item ?? null; } catch { item = null; }
    const save = item?.system?.defense?.save;
    if (!save?.statistic) return null;
    let dc = null;
    try { dc = num(item.spellcasting?.statistic?.dc?.value ?? m.flags?.pf2e?.context?.dc?.value); } catch { dc = null; }
    return { abilities: [save.statistic], dc, onSave: save.basic ? "basic" : "half", item: item.name };
  }

  async rollSave(actor, { key, dc, mode, rollMode }) {
    const stat = actor.saves?.[key];
    if (!stat) throw new Error(`${actor.name} has no ${key} save`);
    const roll = await stat.roll({ ...rollArgs({ mode, rollMode }), ...(dc != null ? { dc: { value: dc } } : {}) });
    if (!roll || typeof roll.total !== "number") throw new Error("The save was cancelled");
    const d = roll.degreeOfSuccess ?? roll.options?.degreeOfSuccess;
    const outcome = d === 3 ? "critSuccess" : d === 2 ? "success" : d === 1 ? "failure" : d === 0 ? "critFailure" : dc != null ? (roll.total >= dc ? "success" : "failure") : null;
    return { total: roll.total, formula: roll.formula ?? null, nat: num(roll.dice?.[0]?.total), outcome };
  }

  outcomeMultiplier(outcome, onSave = "basic") {
    if (onSave === "basic") return { critSuccess: 0, success: 0.5, failure: 1, critFailure: 2 }[outcome] ?? 1;
    const plain = outcome === "critSuccess" ? "success" : outcome === "critFailure" ? "failure" : outcome;
    return super.outcomeMultiplier(plain, onSave);
  }

  /** PF2e applies damage through the actor (temp HP, Dying); a plain number skips weaknesses and resistances. */
  async applyDamage(actor, token, { total, multiplier = 1, heal = false }) {
    if (typeof actor.applyDamage !== "function") return super.applyDamage(actor, token, { total, multiplier, heal });
    const n = Math.floor(Math.abs(total) * multiplier);
    const doc = token?.document ?? actor.getActiveTokens?.()[0]?.document ?? null;
    await actor.applyDamage({ damage: heal ? -n : n, token: doc, skipIWR: true });
    const hp = actor.system.attributes.hp;
    return { value: hp.value, max: hp.max, temp: hp.temp };
  }

  // ---- rests: PF2e has Rest for the Night, no short rest ----
  canRest() { return typeof game.pf2e?.actions?.restForTheNight === "function"; }
  async rest(actor, kind) {
    if (kind !== "long") throw new Error("PF2e has no short rest. Use Treat Wounds or Refocus on the character sheet.");
    await game.pf2e.actions.restForTheNight({ actors: [actor], skipDialog: true });
    return true;
  }
  restPreview(actor, kind) {
    if (kind !== "long") return ["PF2e has no short rest"];
    const s = actor.system ?? {};
    const out = [];
    const hp = s.attributes?.hp;
    const level = Number(s.details?.level?.value) || 1;
    const con = Math.max(1, Number(s.abilities?.con?.mod) || 0);
    if (hp && hp.value < hp.max) out.push(`HP ${hp.value} → ${Math.min(hp.max, hp.value + con * level)}`);
    const focus = s.resources?.focus;
    if (focus?.max && focus.value < focus.max) out.push(`${focus.max - focus.value} focus point${focus.max - focus.value === 1 ? "" : "s"}`);
    const slots = (actor.spellcasting?.contents ?? []).some((e) => Object.values(e.system?.slots ?? {}).some((x) => Number(x?.value) < Number(x?.max)));
    if (slots) out.push("spell slots");
    const cond = (actor.conditions?.active ?? []).map((c) => c.slug);
    if (cond.includes("fatigued")) out.push("Fatigued ends");
    for (const k of ["drained", "doomed"]) if (cond.includes(k)) out.push(`${k[0].toUpperCase()}${k.slice(1)} −1`);
    return out;
  }

  async rollAttack(actor, { attackId, part, mode, rollMode }) {
    const args = rollArgs({ mode, rollMode });
    const [type, ref] = String(attackId).split(":");
    if (type === "item") {
      const item = actor.items.get(ref);
      return item?.toMessage?.(undefined, { messageMode: args.messageMode });
    }
    const strikes = (actor.system.actions ?? []).filter((a) => a.type === "strike");
    const strike = strikes.find((s, i) => (s.slug ?? String(i)) === ref);
    if (!strike) throw new Error("Strike not found");
    if (part === "damage") return strike.damage?.(args);
    if (part === "crit") return strike.critical?.(args);
    const idx = part === "attack" ? 0 : Number(part.replace("attack", "")) - 1;
    return strike.variants[idx].roll(args);
  }

  async statblock(actor) {
    const s = actor.system;
    const stats = [
      { label: "AC", value: this.ac(actor) ?? "—" },
      { label: "HP", value: `${s.attributes.hp.value}/${s.attributes.hp.max}` },
      ...this.defenses(actor),
      ...Object.entries(s.abilities ?? {}).map(([k, v]) => ({ label: k.toUpperCase(), value: signed(v.mod) })),
    ];
    const iwr = (list) => (list ?? []).map((x) => (x.value ? `${x.label ?? x.type} ${x.value}` : x.label ?? x.type)).join(", ");
    const rows = [
      ["Traits", traitText(s.traits)],
      ["Immunities", iwr(s.attributes?.immunities)],
      ["Weaknesses", iwr(s.attributes?.weaknesses)],
      ["Resistances", iwr(s.attributes?.resistances)],
      ["Skills", Object.values(actor.skills ?? {}).filter((x) => x.rank > 0 || x.mod > 0).map((x) => `${x.label} ${signed(x.mod)}`).join(", ")],
      ["Languages", traitText(s.details?.languages)],
    ].filter(([, v]) => v);
    const sections = [{ title: "Statistics", html: `<p>${rows.map(([k, v]) => `<strong>${k}</strong> ${foundry.utils.escapeHTML?.(v) ?? v}`).join("<br>")}</p>` }];
    const glyph = (i) => {
      const a = i.system.actionType?.value;
      const n = i.system.actions?.value;
      return a === "reaction" ? "⟲ Reaction" : a === "free" ? "◇ Free" : n ? `${"◆".repeat(n)}` : a === "passive" ? "" : a ?? "";
    };
    const actions = actor.itemTypes?.action ?? [];
    const passives = actions.filter((i) => i.system.actionType?.value === "passive");
    const active = actions.filter((i) => i.system.actionType?.value !== "passive");
    if (passives.length) sections.push({ title: "Abilities", entries: await this.itemEntries(passives) });
    const strikes = (s.actions ?? []).filter((a) => a.type === "strike");
    if (strikes.length) sections.push({ title: "Strikes", html: `<ul>${strikes.map((st) => `<li><strong>${st.label}</strong> ${st.variants?.map((v) => v.label).join(" / ") ?? ""}</li>`).join("")}</ul>` });
    if (active.length) sections.push({ title: "Actions", entries: await this.itemEntries(active, glyph) });
    const spells = actor.itemTypes?.spell ?? [];
    if (spells.length) sections.push({ title: "Spells", entries: await this.itemEntries(spells.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)), (i) => (i.isCantrip ? "Cantrip" : `Rank ${i.rank ?? i.system.level?.value ?? "?"}`)), open: false });
    const gear = [...(actor.itemTypes?.weapon ?? []), ...(actor.itemTypes?.armor ?? []), ...(actor.itemTypes?.equipment ?? []), ...(actor.itemTypes?.consumable ?? [])];
    if (gear.length) sections.push({ title: "Inventory", entries: await this.itemEntries(gear), open: false });
    const notes = [s.details?.publicNotes, s.details?.privateNotes, s.details?.biography?.appearance, s.details?.biography?.backstory].filter(Boolean).join("<hr>");
    if (notes) sections.push({ title: "Description & Lore", html: await enrich(notes, { relativeTo: actor }), open: false });
    return { name: actor.name, img: absUrl(actor.img), subtitle: this.subtitle(actor), stats, sections };
  }
}
