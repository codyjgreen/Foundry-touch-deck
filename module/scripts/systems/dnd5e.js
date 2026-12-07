// D&D 5e (system 6.x on Foundry v14). Uses the (config, dialog, message) roll API.
import { deckCombat, withCombat } from "../combatPick.js";
import { BaseAdapter, num, signed, loc, traitText, d20Mode } from "./base.js";
import { absUrl, enrich, systemRollMode, isActive, messageOptions } from "../compat.js";
import { MODULE_ID, warn } from "../constants.js";
import { ActionError } from "../errors.js";

const C = () => CONFIG.DND5E;
/** An actor's items as an array (Foundry collections, plain Maps or arrays). */
const itemList = (actor) => actor?.items?.contents ?? (typeof actor?.items?.values === "function" ? [...actor.items.values()] : Array.isArray(actor?.items) ? actor.items : []);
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

  async rollCheck(actor, { kind, key, mode, rollMode, token, reroll = false, configure = false, combatId = null, chat = true }) {
    const config = d20Mode(mode);
    // configure: show dnd5e's own roll dialog (advantage, bonus), for a player rolling their own dice.
    const dialog = { configure: !!configure };
    const message = { rollMode: systemRollMode(rollMode), create: chat !== false };
    // An unknown key would otherwise roll a bare d20 with no bonus and look like a real result.
    const abilities = CONFIG.DND5E?.abilities ?? {};
    const skills = CONFIG.DND5E?.skills ?? {};
    if ((kind === "save" || kind === "ability") && !Object.hasOwn(abilities, String(key))) throw new ActionError("BAD_PARAMS", `"${key}" isn't an ability here. Use one of: ${Object.keys(abilities).join(", ")}.`);
    if (kind === "skill" && !Object.hasOwn(skills, String(key))) throw new ActionError("BAD_PARAMS", `"${key}" isn't a skill here. Use one of: ${Object.keys(skills).join(", ")}.`);
    switch (kind) {
      case "skill": return actor.rollSkill({ ...config, skill: key }, dialog, message);
      case "save": return actor.rollSavingThrow({ ...config, ability: key }, dialog, message);
      case "ability": return actor.rollAbilityCheck({ ...config, ability: key }, dialog, message);
      case "death": return actor.rollDeathSave(config, dialog, message);
      case "concentration": return actor.rollConcentration(config, dialog, message);
      case "initiative": {
        // A request for a fight that has since ended must not roll into whatever fight is up now.
        let target = combatId ? game.combats?.get?.(combatId) : deckCombat();
        if (combatId && !target) throw new ActionError("NO_COMBAT", "That fight has ended.");
        // No fight on the viewed scene yet: start one there, rather than letting dnd5e roll into whatever the
        // tracker happens to show.
        if (!target && typeof Combat?.create === "function") {
          const scene = canvas?.scene;
          if (!scene) throw new ActionError("NO_SCENE", "Open a scene in Foundry first.");
          target = await Combat.create({ scene: scene.id, active: true });
        }
        return withCombat(target, async () => {
        // dnd5e adds and rolls into game.combat; withCombat points that at the deck's fight, not the tracker's.
        const combatantOf = () => game.combat?.combatants?.find?.((c) => (token?.id && c.tokenId === token.id) || (!token && c.actor?.id === actor.id)) ?? null;
        const before = combatantOf();
        // Re-rolling replaces a number the table already heard, so it has to be asked for.
        if (before?.initiative != null && !reroll) {
          throw new ActionError("ALREADY_ROLLED", `${before.name} already has initiative ${before.initiative}. Roll again to replace it.`);
        }
        const advantageMode = mode === "adv" ? 1 : mode === "dis" ? -1 : 0;
        // v14: messageMode sits beside messageOptions (Combat#rollInitiative); before v14: messageOptions.rollMode.
        const mo = messageOptions(rollMode);
        await actor.rollInitiative(
          { createCombatants: true, rerollInitiative: true, initiativeOptions: { advantageMode, ...mo, messageOptions: mo.rollMode ? { rollMode: mo.rollMode } : {} } },
          { advantageMode },
        );
        // Foundry hands back the combat, not the roll: report the number the tracker now shows.
        const c = combatantOf();
        return { total: typeof c?.initiative === "number" ? c.initiative : null, formula: null };
        });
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
      default: {
        // Nothing left to spend (a breath weapon waiting for its recharge): dnd5e would quietly do nothing.
        const left = (u) => (u?.max ? Number(u.value ?? (u.max - (u.spent ?? 0))) : Infinity);
        // Only the pools this activity actually spends (a free second activity on a charged item still works).
        // No consumption info (older dnd5e): assume both, as before.
        const targets = activity.consumption?.targets;
        // A target counts when it costs something (not "0") and applies now (combat-only targets outside a fight don't).
        const inFight = !!deckCombat()?.started;
        const costs = (x) => { const v = Number(x?.value ?? 1); return !Number.isFinite(v) || v > 0; };
        const spends = (type) => !Array.isArray(targets) || targets.some((x) => x?.type === type && costs(x) && (!x.combatOnly || inFight)
          && (type !== "itemUses" || !x.target || x.target === item.id));
        if ((spends("itemUses") && left(item.system.uses) <= 0) || (spends("activityUses") && left(activity.uses) <= 0)) {
          const recharge = item.system.uses?.recovery?.find?.((r) => r.period === "recharge");
          if (recharge) throw new ActionError("RECHARGING", `${item.name} hasn't recharged (${recharge.formula}–6).`);
          throw new ActionError("NO_USES", `${item.name} has no uses left.`);
        }
        // An area (Fireball, a breath weapon) would wait for the GM to place it on the map, and the deck with it.
        // Skip placing it here: the chat card's "Place template" button still does it in Foundry.
        const area = !!activity.target?.template?.type;
        const r = await activity.use(area ? { create: { measuredTemplate: false } } : {}, dialog, message);
        // dnd5e returns nothing when the use was refused (couldn't spend what it needs) or cancelled by a module.
        if (r === false || r == null) throw new ActionError("NOT_USED", `${item.name} wasn't used: Foundry or a module stopped it. Check Foundry.`);
        if (area && r && typeof r === "object") try { r.ftdAreaSkipped = true; } catch { /* frozen */ }
        return r;
      }
    }
  }

  /** Roll a monster ability's recharge (5–6 and the like). → { total, recharged } */
  async rollRecharge(actor, itemId) {
    const item = actor.items.get(itemId);
    if (!item) throw new ActionError("NOT_FOUND", "Item not found on this actor");
    const uses = item.system.uses;
    const roll = await (uses?.rollRecharge?.({ apply: true }) ?? item.rollRecharge?.());
    if (roll === undefined && !uses?.rollRecharge && !item.rollRecharge) throw new ActionError("NOT_SUPPORTED", "This dnd5e version can't roll recharge from the deck");
    const r = Array.isArray(roll) ? roll[0] : roll;
    return { total: typeof r?.total === "number" ? r.total : null, recharged: Number(item.system.uses?.value) > 0 };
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

  /** dnd5e damage descriptions: typed parts keep their type (resistances apply); a bare amount ignores them. */
  damageList({ total, parts, heal = false }) {
    const healing = CONFIG.DND5E?.healingTypes ?? {};
    return parts?.length
      ? parts.map((p) => {
          const isHeal = heal || (p.type && p.type in healing);
          return { value: Math.abs(p.total) * (isHeal ? -1 : 1), type: p.type ?? undefined, properties: new Set(p.properties ?? []) };
        })
      : [{ value: Math.abs(total) * (heal ? -1 : 1) }];
  }

  /** Same shape dnd5e's own chat-card "Apply" uses, so resistances, immunities and temp HP all count. */
  async applyDamage(actor, token, { total, parts, multiplier = 1, heal = false }) {
    if (typeof actor.applyDamage !== "function") return super.applyDamage(actor, token, { total, multiplier, heal });
    const damages = this.damageList({ total, parts, heal });
    await actor.applyDamage(damages, { multiplier, isDelta: true, ...(parts?.length ? {} : { ignore: true }) });
    const hp = actor.system.attributes.hp;
    return { value: hp.value, max: hp.max, temp: hp.temp };
  }

  // ---- group damage with saves ----------------------------------------
  /** The save behind a damage card: the save activity that rolled it, else (guessed) the item's save activity. */
  messageSave(m) {
    let activity = null;
    try { activity = m.getAssociatedActivity?.() ?? null; } catch { activity = null; }
    const uuid = m.flags?.dnd5e?.activity?.uuid;
    if (!activity && uuid && globalThis.fromUuidSync) { try { activity = fromUuidSync(uuid) ?? null; } catch { activity = null; } }
    return this.activitySave(activity);
  }

  /** The save for a dnd5e activity: its own if it's a save activity, else (guessed) its item's save activity. */
  activitySave(activity, itemHint = null) {
    if (!activity) return null;
    const item = activity.item ?? activity.parent?.parent ?? itemHint;
    const fromSave = (a, guessed) => {
      const ab = a?.save?.ability;
      const abilities = ab instanceof Set ? [...ab] : Array.isArray(ab) ? ab : typeof ab === "string" && ab ? [ab] : [];
      if (!abilities.length) return null;
      const onSave = a.damage?.onSave;
      return {
        abilities, dc: num(a.save?.dc?.value), onSave: ["half", "none", "full"].includes(onSave) ? onSave : "half",
        item: item?.name ?? null, ...(guessed ? { guessed: true } : {}),
      };
    };
    if (activity.type === "save") return fromSave(activity, false);
    const acts = item?.system?.activities;
    const list = acts ? (typeof acts.find === "function" ? [acts.find((a) => a.type === "save")] : Object.values(acts).filter((a) => a?.type === "save")) : [];
    return list[0] ? fromSave(list[0], true) : null;
  }

  /** The save behind an attack id ("itemId:activityId") on this actor, for the Token tab's damage card. */
  attackSave(actor, attackId) {
    const [itemId, activityId] = String(attackId ?? "").split(":");
    const item = actor?.items?.get(itemId);
    const activity = item?.system?.activities?.get?.(activityId);
    return activity ? this.activitySave(activity, item) : null;
  }

  canRest() { return true; }

  /** The numbers a rest touches: HP, hit dice left, spell slots left, exhaustion, item uses left. */
  restSnapshot(actor) {
    const s = actor.system ?? {};
    const slots = Object.values(s.spells ?? {}).reduce((n, v) => n + (v?.max ? Number(v.value) || 0 : 0), 0);
    const uses = {};
    for (const i of itemList(actor)) if (i.system?.uses?.max) uses[i.id] = { name: i.name, value: Number(i.system.uses.value) || 0 };
    return { hp: num(s.attributes?.hp?.value), hd: num(s.attributes?.hd?.value), slots, exhaustion: num(s.attributes?.exhaustion) ?? 0, uses };
  }

  restChanges(before, after) {
    const out = [];
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    if (after.hp !== before.hp) out.push(`HP ${before.hp} → ${after.hp}`);
    if (after.hd > before.hd) out.push(`${plural(after.hd - before.hd, "hit die")} back`.replace("hit dies", "hit dice"));
    if (after.slots > before.slots) out.push(`${plural(after.slots - before.slots, "spell slot")} back`);
    if (after.exhaustion < before.exhaustion) out.push(`exhaustion ${before.exhaustion} → ${after.exhaustion}`);
    const back = Object.entries(after.uses ?? {}).filter(([id, u]) => u.value > (before.uses?.[id]?.value ?? u.value)).map(([, u]) => u.name);
    if (back.length) out.push(`${back.length > 3 ? `${back.slice(0, 3).join(", ")} and ${back.length - 3} more` : back.join(", ")} recharged`);
    return out;
  }

  /** What a rest should give, from the sheet and the rest rules (dnd5e's own rest does the real work). */
  restPreview(actor, kind) {
    const s = actor.system ?? {};
    const cfg = C().restTypes?.[kind] ?? {};
    const out = [];
    const hp = s.attributes?.hp;
    if (kind === "long" && hp && (cfg.recoverHitPoints ?? true) && hp.value < hp.max) out.push(`HP ${hp.value} → ${hp.max}`);
    if (kind === "short" && hp && hp.value < hp.max) out.push(`HP ${hp.value}/${hp.max} (players spend hit dice)`);
    const hd = s.attributes?.hd;
    if (kind === "long" && hd?.max && hd.value < hd.max && (cfg.recoverHitDice ?? true)) {
      const back = Math.min(hd.max - hd.value, Math.max(1, Math.floor(hd.max / 2)));
      out.push(`up to ${back} hit ${back === 1 ? "die" : "dice"}`);
    }
    const spells = Object.entries(s.spells ?? {}).filter(([k, v]) => v?.max && v.value < v.max && (kind === "long" || k === "pact"));
    const slotCount = spells.reduce((n, [, v]) => n + (v.max - v.value), 0);
    if (slotCount) out.push(`${slotCount} spell slot${slotCount === 1 ? "" : "s"}`);
    const periods = cfg.recoverPeriods ?? (kind === "long" ? ["lr", "sr"] : ["sr"]);
    const items = itemList(actor).filter((i) => {
      const u = i.system?.uses;
      if (!u?.max || (Number(u.value) || 0) >= Number(u.max)) return false;
      return (u.recovery ?? []).some((r) => periods.includes(r.period) || (kind === "long" && r.period === "day"));
    });
    if (items.length) out.push(`${items.length > 3 ? `${items.slice(0, 3).map((i) => i.name).join(", ")} and ${items.length - 3} more` : items.map((i) => i.name).join(", ")} recharge`);
    const ex = Number(s.attributes?.exhaustion) || 0;
    if (kind === "long" && ex > 0 && (cfg.exhaustionDelta ?? -1) < 0) out.push(`exhaustion ${ex} → ${Math.max(0, ex + (cfg.exhaustionDelta ?? -1))}`);
    return out;
  }
  /** dnd5e rests with no dialog, posting the usual chat card. Short rests spend no hit dice (the players do that). */
  async rest(actor, kind) {
    const fn = kind === "long" ? actor.longRest : actor.shortRest;
    if (typeof fn !== "function") throw new Error(`${actor.name} can't rest`);
    const res = await fn.call(actor, { dialog: false, chat: true, ...(kind === "long" ? { newDay: true } : {}), advanceTime: false });
    if (res === false) throw new Error("The rest was cancelled");
    return true;
  }

  saveOptions() {
    return Object.entries(C().abilities ?? {}).map(([key, v]) => ({ key, label: loc(typeof v === "string" ? v : v.label ?? key) || key }));
  }

  async rollSave(actor, { key, dc, mode, rollMode }) {
    if (typeof actor.rollSavingThrow !== "function") throw new Error(`${actor.name} can't roll saves`);
    const res = await actor.rollSavingThrow(
      { ability: key, ...(dc != null ? { target: dc } : {}), ...d20Mode(mode) },
      { configure: false },
      { rollMode: systemRollMode(rollMode), create: true },
    );
    const roll = Array.isArray(res) ? res[0] : res?.rolls?.[0] ?? res;
    if (!roll || typeof roll.total !== "number") throw new Error("The save was cancelled");
    const nat = num(roll.dice?.[0]?.total ?? roll.d20?.total);
    const outcome = typeof roll.isSuccess === "boolean" ? (roll.isSuccess ? "success" : "failure") : dc != null ? (roll.total >= dc ? "success" : "failure") : null;
    return { total: roll.total, formula: roll.formula ?? null, nat, outcome };
  }

  /** dnd5e's own calculation (resistance, immunity, vulnerability), without changing anything. */
  estimateDamage(actor, { total, parts, multiplier = 1, heal = false }) {
    if (typeof actor.calculateDamage !== "function") return super.estimateDamage(actor, { total, multiplier });
    try {
      const out = actor.calculateDamage(this.damageList({ total, parts, heal }), { multiplier, ...(parts?.length ? {} : { ignore: true }) });
      if (!Array.isArray(out)) return null;
      const sum = out.reduce((n, d) => n + (Number(d.value) || 0), 0);
      return Math.max(0, Math.floor(Math.abs(sum)));
    } catch { return super.estimateDamage(actor, { total, multiplier }); }
  }

  hpSnapshot(actor, token) {
    const hp = actor.system?.attributes?.hp;
    if (!hp) return super.hpSnapshot(actor, token);
    return { value: num(hp.value) ?? 0, temp: num(hp.temp) ?? 0, tempmax: num(hp.tempmax) ?? 0 };
  }

  async restoreHp(actor, token, snap) {
    if (!actor.system?.attributes?.hp) return super.restoreHp(actor, token, snap);
    await actor.update({ "system.attributes.hp.value": snap.value, "system.attributes.hp.temp": snap.temp ?? 0, "system.attributes.hp.tempmax": snap.tempmax ?? 0 });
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
