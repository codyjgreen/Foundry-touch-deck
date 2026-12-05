// D&D 5e (system 6.x on Foundry v14). Uses the (config, dialog, message) roll API.
import { BaseAdapter, num, signed, loc, traitText, d20Mode } from "./base.js";
import { absUrl, enrich, systemRollMode, isActive } from "../compat.js";
import { MODULE_ID, warn } from "../constants.js";

const C = () => CONFIG.DND5E;
const abilityLabel = (k, short = true) => {
  const a = C().abilities[k];
  return loc(short ? a?.abbreviation ?? k : a?.label ?? k).toUpperCase?.() ?? k;
};

export class Dnd5eAdapter extends BaseAdapter {
  id = "dnd5e";

  hpPath() { return "system.attributes.hp"; }
  ac(actor) { return num(actor.system.attributes?.ac?.value); }

  subtitle(actor) {
    const s = actor.system;
    if (actor.type === "npc") {
      const cr = s.details?.cr;
      const crTxt = cr == null ? "" : cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr);
      const type = s.details?.type?.value ? loc(C().creatureTypes?.[s.details.type.value]?.label ?? s.details.type.value) : "";
      return [crTxt && `CR ${crTxt}`, type].filter(Boolean).join(" · ");
    }
    const classes = actor.itemTypes?.class?.map((c) => `${c.name} ${c.system.levels}`).join(" / ");
    return [s.details?.level && `Level ${s.details.level}`, classes].filter(Boolean).join(" · ");
  }

  defenses(actor) {
    const s = actor.system;
    const out = [];
    if (s.skills?.prc?.passive != null) out.push({ label: "PP", value: s.skills.prc.passive });
    const walk = s.attributes?.movement?.walk;
    if (walk) out.push({ label: "Speed", value: walk });
    if (s.attributes?.init?.total != null) out.push({ label: "Init", value: signed(s.attributes.init.total) });
    if (s.attributes?.spell?.dc && actor.itemTypes?.spell?.length) out.push({ label: "Spell DC", value: s.attributes.spell.dc });
    return out;
  }

  partyInfo(actor) {
    const s = actor.system;
    const sk = (k) => s.skills?.[k]?.passive;
    return {
      passives: [["Perc", "prc"], ["Ins", "ins"], ["Inv", "inv"]].filter(([, k]) => sk(k) != null).map(([label, k]) => ({ label, value: sk(k) })),
      dc: actor.itemTypes?.spell?.length ? num(s.attributes?.spell?.dc) : null,
      speed: num(s.attributes?.movement?.walk),
      inspiration: !!s.attributes?.inspiration,
      exhaustion: num(s.attributes?.exhaustion) || 0,
      concentrating: !!actor.statuses?.has?.("concentrating"),
      level: num(s.details?.level),
    };
  }

  resources(actor) {
    const s = actor.system;
    const out = [];
    if (s.resources?.legact?.max) out.push({ label: "Leg. Act", value: s.resources.legact.value, max: s.resources.legact.max });
    if (s.resources?.legres?.max) out.push({ label: "Leg. Res", value: s.resources.legres.value, max: s.resources.legres.max });
    for (let l = 1; l <= 9; l++) {
      const slot = s.spells?.[`spell${l}`];
      if (slot?.max) out.push({ label: `L${l}`, value: slot.value, max: slot.max });
    }
    if (s.spells?.pact?.max) out.push({ label: "Pact", value: s.spells.pact.value, max: s.spells.pact.max });
    if (actor.type === "character" && s.attributes?.hp?.value === 0) {
      const d = s.attributes.death ?? {};
      out.push({ label: "Death ✓/✗", value: `${d.success ?? 0}/${d.failure ?? 0}` });
    }
    return out;
  }

  checks(actor) {
    const s = actor.system;
    const abilities = Object.keys(C().abilities).filter((k) => s.abilities?.[k]);
    return {
      saves: abilities.map((k) => {
        const save = s.abilities[k].save;
        return { key: k, label: abilityLabel(k), mod: num(typeof save === "object" ? save?.value : save) };
      }),
      abilities: abilities.map((k) => ({ key: k, label: abilityLabel(k), mod: num(s.abilities[k].mod) })),
      skills: Object.entries(C().skills)
        .filter(([k]) => s.skills?.[k])
        .map(([k, v]) => ({ key: k, label: loc(v.label), mod: num(s.skills[k].total), passive: s.skills[k].passive }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      other: [
        { kind: "initiative", key: "init", label: "Initiative", mod: num(s.attributes?.init?.total) },
        ...(actor.type === "character" && s.attributes?.hp?.value === 0 ? [{ kind: "death", key: "death", label: "Death Save", modLabel: "☠" }] : []),
        ...(actor.system.attributes?.concentration ? [{ kind: "concentration", key: "con", label: "Concentration", mod: num(s.abilities?.con?.save?.value) }] : []),
      ],
    };
  }

  /** Each attack/save/utility activity on weapons, features and prepared spells. */
  attacks(actor) {
    const out = [];
    const wanted = ["weapon", "feat", "spell", "consumable", "equipment"];
    for (const item of actor.items) {
      if (!wanted.includes(item.type)) continue;
      if (item.type === "spell" && item.system.level > 0 && item.system.preparation?.mode === "prepared" && !item.system.preparation?.prepared) continue;
      if (item.type === "equipment" && !item.system.activities?.size) continue;
      const activities = (item.system.activities?.contents ?? []).filter((a) => ["attack", "save", "damage", "heal", "utility", "cast"].includes(a.type));
      const rows = activities.map((a) => {
        const isAttack = a.type === "attack";
        const hasDamage = !!a.damage?.parts?.length || a.type === "damage";
        const toHit = a.labels?.toHit ?? "";
        const dmg = (a.labels?.damage ?? []).map((d) => d.formula ?? d.label).filter(Boolean).join(" + ");
        const save = a.type === "save" && a.save?.dc?.value ? `DC ${a.save.dc.value} ${[...(a.save.ability ?? [])].map((k) => abilityLabel(k)).join("/")}` : "";
        return {
          a, isAttack, hasDamage, toHit, dmg, save,
          // "Attack: 2d8 Piercing" -> "2d8 Piercing"; "Damage vs Undead" -> "vs Undead".
          variant: String(a.name || "").replace(/^(Attack|Save|Damage|Healing|Heal|Utility|Cast)\b[:\s-]*/i, "").replace(/\s*Damage$/i, "").trim(),
        };
      });
      // One item, several activities (Divine Smite: base damage and "vs Undead"): give each row its own
      // name so the list never shows the same title twice.
      const multi = rows.length > 1;
      const names = rows.map((r) => r.variant || String(r.a.name || "").trim() || r.dmg || r.a.type);
      for (const [i, r] of rows.entries()) {
        let suffix = names[i];
        if (multi && names.filter((n) => n === suffix).length > 1) suffix = `${suffix} ${names.slice(0, i + 1).filter((n) => n === suffix).length}`;
        out.push({
          id: `${item.id}:${r.a.id}`,
          label: multi ? `${item.name} · ${suffix}` : item.name,
          img: absUrl(item.img),
          detail: [r.toHit && `${r.toHit} to hit`, r.save, r.dmg].filter(Boolean).join(" · "),
          parts: r.isAttack ? ["attack", "damage", "crit"] : r.hasDamage ? ["use", "damage"] : ["use"],
          sort: r.isAttack ? 0 : item.type === "weapon" ? 1 : item.type === "spell" ? 3 : 2,
        });
      }
    }
    return out.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
  }

  async rollCheck(actor, { kind, key, mode, rollMode }) {
    const config = d20Mode(mode);
    const dialog = { configure: false };
    const message = { rollMode: systemRollMode(rollMode), create: true };
    switch (kind) {
      case "skill": return actor.rollSkill({ ...config, skill: key }, dialog, message);
      case "save": return actor.rollSavingThrow({ ...config, ability: key }, dialog, message);
      case "ability": return actor.rollAbilityCheck({ ...config, ability: key }, dialog, message);
      case "death": return actor.rollDeathSave(config, dialog, message);
      case "concentration": return actor.rollConcentration(config, dialog, message);
      case "initiative": {
        const advantageMode = mode === "adv" ? 1 : mode === "dis" ? -1 : 0;
        return actor.rollInitiative(
          { createCombatants: true, rerollInitiative: true, initiativeOptions: { advantageMode } },
          { advantageMode },
        );
      }
      default: throw new Error(`Unknown check kind "${kind}"`);
    }
  }

  async rollAttack(actor, { attackId, part, mode, rollMode }) {
    const [itemId, activityId] = String(attackId).split(":");
    const item = actor.items.get(itemId);
    const activity = item?.system.activities?.get(activityId);
    if (!activity) throw new Error("Attack not found on this actor");
    const dialog = { configure: false };
    const message = { rollMode: systemRollMode(rollMode), create: true };
    const adv = d20Mode(mode);

    if (part === "attack" && isActive("midi-qol") && game.settings.get(MODULE_ID, "useMidi") && globalThis.MidiQOL?.completeActivityUse) {
      try {
        return await MidiQOL.completeActivityUse(activity, { midiOptions: { ...adv, fastForward: true } }, dialog, message);
      } catch (e) {
        warn("Midi-QOL workflow failed; falling back to a plain attack roll", e);
      }
    }
    switch (part) {
      case "attack": return activity.rollAttack(adv, dialog, message);
      case "damage": return activity.rollDamage({ isCritical: false }, dialog, message);
      case "crit": return activity.rollDamage({ isCritical: true }, dialog, message);
      default: return activity.use({}, dialog, message);
    }
  }

  async adjustHp(actor, token, delta) {
    // Prefer the system's own damage/healing pipeline (handles temp HP, death saves, concentration).
    if (typeof actor.applyDamage === "function") {
      await actor.applyDamage(-delta);
      const hp = actor.system.attributes.hp;
      return { value: hp.value, max: hp.max, temp: hp.temp };
    }
    return super.adjustHp(actor, token, delta);
  }

  /** Same shape dnd5e's own chat-card "Apply" uses, so resistances, immunities and temp HP all count. */
  async applyDamage(actor, token, { total, parts, multiplier = 1, heal = false }) {
    if (typeof actor.applyDamage !== "function") return super.applyDamage(actor, token, { total, multiplier, heal });
    const healing = CONFIG.DND5E?.healingTypes ?? {};
    const damages = parts?.length
      ? parts.map((p) => {
          const isHeal = heal || (p.type && p.type in healing);
          return { value: Math.abs(p.total) * (isHeal ? -1 : 1), type: p.type ?? undefined, properties: new Set(p.properties ?? []) };
        })
      : [{ value: Math.abs(total) * (heal ? -1 : 1) }];
    await actor.applyDamage(damages, { multiplier, isDelta: true, ...(parts?.length ? {} : { ignore: true }) });
    const hp = actor.system.attributes.hp;
    return { value: hp.value, max: hp.max, temp: hp.temp };
  }

  /** Quick facts for the description popup, read from dnd5e's own labels (so they match the sheet). */
  itemFacts(item, activityId) {
    const str = (v) => (typeof v === "string" ? v.trim() : Array.isArray(v) ? v.map((x) => x?.formula ?? x?.label ?? x).filter((x) => typeof x === "string").join(" + ") : "");
    const act = (activityId && item.system.activities?.get(activityId)) || item.system.activities?.contents?.[0];
    const L = { ...(item.labels ?? {}) }, A = act?.labels ?? {};
    const u = item.system.uses;
    const s = item.system;
    const save = act?.type === "save" && act.save?.dc?.value ? `DC ${act.save.dc.value} ${[...(act.save.ability ?? [])].map((k) => abilityLabel(k)).join("/")}` : "";
    return [
      { label: "Type", value: item.type === "spell" ? [s.level ? `Level ${s.level}` : "Cantrip", str(L.school)].filter(Boolean).join(" ") : str(L.type) || "" },
      { label: "Activation", value: str(A.activation) || str(L.activation) },
      { label: "To hit", value: str(A.toHit) },
      { label: "Save", value: save },
      { label: "Damage", value: str(A.damage) || str(L.damage) },
      { label: "Range", value: str(A.range) || str(L.range) },
      { label: "Target", value: str(A.target) || str(L.target) },
      { label: "Duration", value: str(A.duration) || str(L.duration) },
      { label: "Components", value: str(L.components?.vsm) },
      { label: "Uses", value: u?.max ? `${u.value ?? u.max - (u.spent ?? 0)} / ${u.max}` : "" },
      { label: "Properties", value: [...(s.properties ?? [])].map((p) => loc(CONFIG.DND5E?.itemProperties?.[p]?.label ?? p)).join(", ") },
    ];
  }

  async statblock(actor) {
    const s = actor.system;
    const stats = [
      { label: "AC", value: this.ac(actor) ?? "—" },
      { label: "HP", value: `${s.attributes.hp.value}/${s.attributes.hp.max}` },
      ...Object.keys(C().abilities).filter((k) => s.abilities?.[k]).map((k) => ({
        label: abilityLabel(k),
        value: `${s.abilities[k].value} (${signed(s.abilities[k].mod)})`,
      })),
    ];
    const mv = s.attributes?.movement ?? {};
    const speed = ["walk", "fly", "swim", "climb", "burrow"].filter((m) => mv[m]).map((m) => `${m === "walk" ? "" : m + " "}${mv[m]} ${mv.units ?? "ft"}`).join(", ");
    const senses = s.attributes?.senses;
    const senseTxt = senses ? Object.entries(senses.ranges ?? senses).filter(([k, v]) => typeof v === "number" && v > 0).map(([k, v]) => `${k} ${v} ft`).concat(senses.special ? [senses.special] : []).join(", ") : "";
    const t = s.traits ?? {};
    const dmg = C().damageTypes ?? {};
    const rows = [
      ["Speed", speed],
      ["Saving Throws", Object.keys(C().abilities).filter((k) => s.abilities?.[k]?.proficient).map((k) => `${abilityLabel(k)} ${signed(s.abilities[k].save?.value ?? s.abilities[k].save)}`).join(", ")],
      ["Skills", Object.entries(s.skills ?? {}).filter(([, v]) => v.value > 0).map(([k, v]) => `${loc(C().skills[k]?.label)} ${signed(v.total)}`).join(", ")],
      ["Damage Vulnerabilities", traitText(t.dv, dmg)],
      ["Damage Resistances", traitText(t.dr, dmg)],
      ["Damage Immunities", traitText(t.di, dmg)],
      ["Condition Immunities", traitText(t.ci, C().conditionTypes ?? {})],
      ["Senses", [senseTxt, `passive Perception ${s.skills?.prc?.passive ?? "—"}`].filter(Boolean).join(", ")],
      ["Languages", traitText(t.languages, C().languages ?? {})],
      ["Challenge", actor.type === "npc" ? this.subtitle(actor) : ""],
    ].filter(([, v]) => v);
    const sections = [{
      title: "Statistics",
      html: `<p>${rows.map(([k, v]) => `<strong>${k}</strong> ${foundry.utils.escapeHTML?.(v) ?? v}`).join("<br>")}</p>`,
    }];

    // Group items by activation type like a printed statblock.
    const groups = { passive: [], action: [], bonus: [], reaction: [], legendary: [], lair: [], spells: [], other: [] };
    for (const item of actor.items) {
      if (["class", "subclass", "background", "race", "species"].includes(item.type)) continue;
      if (item.type === "spell") { groups.spells.push(item); continue; }
      const act = item.system.activities?.contents?.[0]?.activation?.type ?? item.system.activation?.type;
      if (["weapon", "feat"].includes(item.type) || act) (groups[act] ?? (act ? groups.other : groups.passive)).push(item);
      else groups.other.push(item);
    }
    const meta = (i) => {
      const u = i.system.uses;
      const recharge = u?.recovery?.find?.((r) => r.period === "recharge");
      return [recharge ? `Recharge ${recharge.formula}–6` : "", u?.max ? `${u.value ?? u.max - (u.spent ?? 0)}/${u.max}` : "", i.type === "spell" ? (i.system.level ? `Level ${i.system.level}` : "Cantrip") : ""].filter(Boolean).join(" · ");
    };
    const titles = { passive: "Traits", action: "Actions", bonus: "Bonus Actions", reaction: "Reactions", legendary: "Legendary Actions", lair: "Lair Actions", spells: "Spells", other: "Inventory & Other" };
    for (const [k, list] of Object.entries(groups)) {
      if (!list.length) continue;
      if (k === "spells") list.sort((a, b) => a.system.level - b.system.level || a.name.localeCompare(b.name));
      sections.push({ title: titles[k], entries: await this.itemEntries(list, meta), open: k !== "other" && k !== "spells" });
    }
    const bio = s.details?.biography?.value;
    if (bio) sections.push({ title: "Biography & Lore", html: await enrich(bio, { relativeTo: actor }), open: false });
    return { name: actor.name, img: absUrl(actor.img), subtitle: this.subtitle(actor), stats, sections };
  }
}
