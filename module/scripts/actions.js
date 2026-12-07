// Action registry: deck request `action` -> handler(params, ctx). Only these actions exist;
// there is intentionally no "eval arbitrary code" action — use Macros for custom logic.
import { build, ALL_KEYS, stats, partyActors, isPlayerCharacter, partySource, isDown } from "./state.js";
import { getAdapter } from "./systems/index.js";
import { absUrl, enrich, showJournal, stripHtml, messageOptions, systemRollMode, userSpeaker, hiddenAwareMode, normalizeMode } from "./compat.js";
import { ActionError, need, sceneOrThrow, toggle } from "./errors.js";
import { DAMAGE_ACTIONS, rememberHpChange } from "./damage.js";
import { MODULE_VERSION } from "./constants.js";
import { deckCombat, addCombatants, sceneCombat } from "./combatPick.js";
export { addCombatants }; // used to live here
import { checkExpect, currentContext } from "./expect.js";
import { SEQUENCE_ACTIONS } from "./sequence.js";
import { SETUP_ACTIONS } from "./setup.js";
import { TABLE_ACTIONS } from "./tabletools.js";
import { COMBAT_ACTIONS } from "./combat.js";
import { TIMER_ACTIONS } from "./timers.js";
import { TRAP_ACTIONS } from "./traps.js";
import { RECAP_ACTIONS } from "./recap.js";
import { ENCOUNTER_ACTIONS } from "./encounter.js";
import { WATCH_ACTIONS } from "./watch.js";
import { REQUEST_ACTIONS, announcePartyRoll } from "./requests.js";
import { LOOT_ACTIONS } from "./loot.js";
import { EXTRA_ACTIONS } from "./extras.js";
import { SKETCH_ACTIONS } from "./sketch.js";
import { docsWithTag, triggerTile, playEffect, stopEffects, requestGroupRoll, hasDfreds, convenientEffectApplied, setConvenientEffect, searchEffects, effectRoots, browseEffects, weatherState, toggleWeather, stopWeather, PILE_OPS, makePiles, assignXP, convertToLootable, setBreak } from "./integrations.js";

const STATE_TO_DS = { closed: 0, open: 1, locked: 2 };

// Plain-text cache for journal search (big worlds have thousands of pages).
const textCache = new Map();
const TEXT_CACHE_MAX = 4000;
/** Journals a module created to store its own data, not something a GM reads. */
export function isInternalJournal(j) {
  const name = String(j.name ?? "");
  return name.startsWith("_") || /^[a-z]+(?:[A-Z][a-z0-9]*)+$/.test(name);
}

function pageText(p) {
  const content = p.text?.content;
  if (!content) return "";
  const key = `${p.uuid}@${p._stats?.modifiedTime ?? content.length}`;
  let t = textCache.get(key);
  if (t === undefined) {
    t = stripHtml(content).toLowerCase();
    // Bounded: an edited page leaves its old key behind, so drop the oldest entries past the cap.
    if (textCache.size >= TEXT_CACHE_MAX) for (const k of [...textCache.keys()].slice(0, TEXT_CACHE_MAX / 4)) textCache.delete(k);
    textCache.set(key, t);
  }
  return t;
}


function tokenFrom(params) {
  const id = params.tokenId;
  const token = id ? canvas.tokens.get(id) : canvas.tokens.controlled[0];
  if (!token) throw new ActionError("NO_TOKEN", id ? "Token is not on the viewed scene" : "Select a token first");
  if (!token.actor) throw new ActionError("NO_ACTOR", "Token has no actor");
  return token;
}

/** Actor from { tokenId } (token on the viewed scene), { actorId } (e.g. a party member off-scene), or the selection. */
function actorFrom(params) {
  if (params.actorId && !params.tokenId) {
    const actor = game.actors.get(params.actorId);
    if (!actor) throw new ActionError("NOT_FOUND", "Actor not found");
    return { actor, token: null };
  }
  const token = tokenFrom(params);
  return { actor: token.actor, token };
}

const combatOrThrow = () => deckCombat() ?? (() => { throw new ActionError("NO_COMBAT", "No combat on this scene"); })();
function combatantOrThrow(combat, id) {
  const c = combat.combatants.get(need(id, "combatantId"));
  if (!c) throw new ActionError("NOT_FOUND", "Combatant not found");
  return c;
}
function setTargets(ids, mode) {
  if (canvas.tokens.setTargets) return canvas.tokens.setTargets(ids, { mode });
  // Older cores: per-token API.
  if (mode === "replace") for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
  for (const id of ids) canvas.tokens.get(id)?.setTarget(mode !== "release", { releaseOthers: false });
}

async function getDoc(uuid, name, collection) {
  if (uuid) return fromUuid(uuid);
  if (name) return collection.getName(name);
  return null;
}

const CORE_ACTIONS = {
  // ---- state ----------------------------------------------------------------
  "state.get": () => build(ALL_KEYS), // a one-screen answer: never the broadcast baseline (see hooks.js)
  ping: () => ({ pong: Date.now() }),
  /** Read-only performance snapshot: per-slice build cost and outgoing traffic. */
  "debug.stats": ({ profile = false } = {}) => {
    const out = { ...stats, uptimeS: Math.round((Date.now() - stats.since) / 1000), sizes: {} };
    if (profile) {
      for (const k of ALL_KEYS) {
        const t0 = performance.now();
        const slice = build([k]);
        out.sizes[k] = { bytes: JSON.stringify(slice).length, ms: +(performance.now() - t0).toFixed(2) };
      }
    }
    return out;
  },

  // ---- tokens & canvas ------------------------------------------------------
  "token.control": ({ tokenId, pan }) => {
    const t = canvas.tokens.get(need(tokenId, "tokenId"));
    if (!t) throw new ActionError("NOT_FOUND", "Token not on the viewed scene");
    // Foundry refuses while it waits for something on the map (placing a spell's area): say so instead of "ok".
    if (t.control({ releaseOthers: true }) === false && !t.controlled) throw new ActionError("BUSY", "Foundry is waiting for you on the map (placing an area?). Right-click in Foundry to cancel it, then try again.");
    if (pan) canvas.animatePan({ x: t.center.x, y: t.center.y, duration: 400 });
    return { ok: true };
  },
  "token.release": () => { canvas.tokens.releaseAll(); return { ok: true }; },
  /** Target or untarget one token (adds to the current targets unless releaseOthers). */
  "token.target": ({ tokenId, on, releaseOthers = false }) => {
    const t = canvas.tokens.get(need(tokenId, "tokenId"));
    if (!t) throw new ActionError("NOT_FOUND", "Token not on the viewed scene");
    const next = toggle(game.user.targets.has(t), on);
    setTargets([t.id], next ? (releaseOthers ? "replace" : "acquire") : "release");
    // Always send the targets afterwards: quick clear-then-target taps could leave a deck showing an older list.
    Hooks.callAll("foundry-touch-deck.refresh", "targets");
    return { targeted: next };
  },
  "token.untargetAll": () => { setTargets([], "replace"); Hooks.callAll("foundry-touch-deck.refresh", "targets"); return { ok: true }; },
  "token.hide": async ({ tokenId, hidden }) => {
    const t = canvas.tokens.get(need(tokenId, "tokenId"));
    if (!t) throw new ActionError("NOT_FOUND", "Token not on the viewed scene");
    const next = toggle(t.document.hidden, hidden);
    await t.document.update({ hidden: next });
    return { hidden: next };
  },
  "token.pan": (p) => { const t = tokenFrom(p); canvas.animatePan({ x: t.center.x, y: t.center.y, duration: 400 }); return { ok: true }; },
  "canvas.pan": ({ x, y, scale }) => { canvas.animatePan({ x: Number(x), y: Number(y), scale, duration: 400 }); return { ok: true }; },
  "document.open": async ({ uuid }) => {
    const doc = await fromUuid(need(uuid, "uuid"));
    if (!doc?.sheet) throw new ActionError("NOT_FOUND", "Document not found");
    doc.sheet.render(true);
    return { ok: true };
  },

  // ---- actors & rolls -------------------------------------------------------
  "actor.statblock": async (p) => {
    const { actor, token } = actorFrom(p);
    return getAdapter().statblock(actor, token);
  },
  /** Description popup for an attack/feature/spell/item. itemId may be "<itemId>:<activityId>" as in attacks[]. */
  "item.describe": async (p) => {
    const { actor } = actorFrom(p);
    const [itemId, activityId] = String(need(p.itemId, "itemId")).split(":");
    const item = actor.items.get(itemId);
    if (!item) throw new ActionError("NOT_FOUND", "Item not found on this actor");
    return getAdapter().describeItem(actor, item, activityId);
  },
  "actor.hp": async (p) => {
    const delta = Number(p.delta);
    if (!Number.isFinite(delta) || delta === 0) throw new ActionError("BAD_PARAMS", "delta must be a non-zero number");
    const { actor, token } = actorFrom(p); // actorId: party members who aren't on the viewed scene
    const adapter = getAdapter();
    const before = adapter.hpSnapshot?.(actor, token) ?? null;
    const hp = await adapter.adjustHp(actor, token, delta);
    const after = adapter.hpSnapshot?.(actor, token) ?? null;
    // Undo like target damage: restores `before` unless HP changed again since.
    const undoId = before && after ? rememberHpChange([{ actorUuid: actor.uuid ?? null, actorId: actor.id, tokenId: token?.id ?? null, name: token?.name ?? actor.name, before, after }]) : null;
    return hp && typeof hp === "object" ? { ...hp, undoId } : { hp, undoId };
  },
  /**
   * Turn a condition on/off. statusId is a core status id ("prone") or "dfreds:<effect name>"
   * for a DFReds Convenient Effect ("dfreds:Bless"). on: true | false | "toggle".
   */
  "actor.condition": async (p) => {
    const statusId = String(need(p.statusId, "statusId"));
    const dfreds = statusId.startsWith("dfreds:");
    if (dfreds && !hasDfreds()) throw new ActionError("NOT_AVAILABLE", "DFReds Convenient Effects is not active");
    if (!dfreds && !CONFIG.statusEffects?.find?.((s) => s.id === statusId)) throw new ActionError("NOT_FOUND", `Unknown condition "${statusId}"`);
    // No token/actor given (a deck key): every selected token, like the Token tab. "toggle" is decided by
    // the first one, and the rest are set to match, so a mixed selection ends up all on or all off.
    // Each entry remembers how to find it again ({tokenId} or {actorId}), so the deck can undo exactly these.
    const picked = !p.tokenId && !p.actorId && canvas.tokens.controlled.length > 1
      ? [...new Map(canvas.tokens.controlled.filter((t) => t.actor).map((t) => [t.actor.uuid ?? t.id, { actor: t.actor, ref: { tokenId: t.id } }])).values()]
      : (() => { const { actor, token } = actorFrom(p); return [{ actor, ref: token ? { tokenId: token.id } : { actorId: actor.id } }]; })();
    const actors = picked.map((x) => x.actor);
    const changed = [];
    const name = statusId.slice("dfreds:".length);
    const has = (actor) => (dfreds ? convenientEffectApplied(name, actor.uuid) : !!actor.statuses?.has(statusId));
    const next = toggle(has(actors[0]), p.on);
    let refused = 0;
    for (const { actor, ref } of picked) {
      if (has(actor) === next) continue;
      if (dfreds) await setConvenientEffect({ name, uuid: actor.uuid, on: next });
      else await actor.toggleStatusEffect(statusId, { active: next });
      // Read it back: an immune creature (or a system/module rule) can quietly refuse the change.
      if (!dfreds && has(actor) !== next) refused++; // DFReds applies asynchronously, so only core statuses are re-read
      else changed.push(ref);
    }
    const label = CONFIG.statusEffects?.find?.((s) => s.id === statusId)?.name ?? name;
    if (refused && refused === actors.length) {
      throw new ActionError("NOT_APPLIED", `${game.i18n?.localize?.(label) ?? label} didn't ${next ? "stick" : "come off"}${actors.length > 1 ? " on any of them" : ""}: ${next ? "the creature may be immune" : "something else is keeping it on"}.`);
    }
    const out = actors.length > 1 ? { statusId, on: next, count: actors.length - refused } : { statusId, on: next };
    if (refused) out.refused = refused;
    out.changed = changed; // what Undo should flip back (creatures that already matched aren't in it)
    return out;
  },

  /** Roll the same check for several actors at once (default: the whole party, blind). Returns totals to the deck. */
  "party.roll": async ({ actorIds, kind, key, mode, rollMode = "blind", label }) => {
    need(kind, "kind");
    const adapter = getAdapter();
    const ids = Array.isArray(actorIds) && actorIds.length ? actorIds : partyActors().map((a) => a.id);
    if (!ids.length) throw new ActionError("NO_PARTY", "Nobody is in the party yet. Choose the party in Deck > Edit deck > Add pages ▾ > Suggested pages > Choose the party…");
    const results = [];
    // Secret (Blind / GM / Self): no chat card per character, which players would still see as "privately rolled
    // some dice". One summary goes to the GMs only instead.
    const secret = normalizeMode(rollMode) !== "public";
    const explicit = Array.isArray(actorIds) && actorIds.length;
    for (const id of ids.slice(0, 16)) {
      const token = canvas.tokens.placeables.find((t) => t.actor?.id === id) ?? null;
      const actor = game.actors.get(id) ?? token?.actor ?? null; // an unlinked token's actor isn't in game.actors
      if (!actor) continue;
      if (!explicit && kind !== "death" && isDown(actor)) { results.push({ actorId: id, name: actor.name, total: null, down: true }); continue; }
      try {
        const r = await adapter.rollCheck(actor, { kind, key, mode, rollMode, token, reroll: true, chat: !secret }); // a party roll is an explicit re-roll
        results.push({ actorId: id, name: actor.name, total: adapter.rollTotal(r) });
      } catch (e) {
        results.push({ actorId: id, name: actor.name, total: null, error: e.message });
      }
    }
    if (secret && results.some((r) => r.total != null)) {
      const rows = results.filter((r) => r.total != null).sort((a, b) => b.total - a.total)
        .map((r) => `<li><strong>${stripHtml(r.name)}</strong>: ${r.total}</li>`).join("");
      try {
        await ChatMessage.create({ speaker: userSpeaker(), content: `<p>Secret party roll (${stripHtml(String(key ?? kind))})</p><ul>${rows}</ul>`,
          whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
      } catch (e) { console.warn("Touch Deck | secret roll summary", e); }
    }
    if (!results.length) throw new ActionError("NOT_FOUND", "None of the party's characters could be found to roll. Check who's in the party (Edit deck > Add pages ▾ > Suggested pages > Choose the party…).");
    if (results.every((r) => r.total == null && !r.down)) throw new ActionError("ROLL_FAILED", `Nobody in the party could roll that: ${results[0].error ?? "unknown error"}`);
    results.sort((a, b) => (b.total ?? -999) - (a.total ?? -999));
    if (!explicit) announcePartyRoll({ label: label ?? null, kind, key: key ?? null, results });
    return { results };
  },

  "table.roll": async ({ tableId, rollMode = "gm" }) => {
    const table = game.tables.get(need(tableId, "tableId"));
    if (!table) throw new ActionError("NOT_FOUND", "Roll table not found");
    // Draw without Foundry's own card (it would speak as the selected token), then post it as the GM.
    const res = await table.draw({ displayChat: false, rollMode: systemRollMode(rollMode) });
    if (res?.results?.length && typeof table.toMessage === "function") {
      await table.toMessage(res.results, {
        roll: res.roll,
        messageData: { speaker: userSpeaker() },
        messageOptions: { rollMode: systemRollMode(rollMode), ...messageOptions(rollMode) },
      });
    }
    return {
      table: table.name,
      total: res?.roll?.total ?? null,
      results: (res?.results ?? []).map((r) => r.name || stripHtml(r.description ?? r.text ?? "") || "(empty)"),
    };
  },

  "game.pause": ({ paused }) => {
    const next = toggle(game.paused, paused);
    game.togglePause(next, { broadcast: true });
    return { paused: next };
  },
  /** Rolls in Foundry; also returns the total so the deck's Token tab can show the newest result. */
  "roll.check": async (p) => {
    const t = tokenFrom(p);
    const adapter = getAdapter();
    const r = await adapter.rollCheck(t.actor, { kind: need(p.kind, "kind"), key: p.key, mode: p.mode, rollMode: hiddenAwareMode(p.rollMode, t), token: t, reroll: p.reroll === true });
    const roll = Array.isArray(r) ? r[0] : r?.rolls?.[0] ?? r;
    let total = null;
    try { total = adapter.rollTotal(r); } catch { total = null; }
    return {
      ok: true, kind: "check", total,
      formula: typeof roll?.formula === "string" ? roll.formula : null,
      crit: !!roll?.isCritical, fumble: !!roll?.isFumble,
    };
  },
  /** Rolls in Foundry as before; also returns what was rolled (hit/miss vs targets, damage parts) for the deck. */
  "roll.attack": async (p) => {
    const t = tokenFrom(p);
    const part = p.part ?? "attack";
    const adapter = getAdapter();
    const result = await adapter.rollAttack(t.actor, { attackId: need(p.attackId, "attackId"), part, mode: p.mode, rollMode: hiddenAwareMode(p.rollMode, t), token: t });
    let summary = {};
    try { summary = adapter.rollSummary(result, part); } catch (e) { console.warn("Touch Deck | could not summarize roll", e); }
    if (summary.kind === "damage") { try { summary.save = adapter.attackSave(t.actor, p.attackId); } catch { summary.save = null; } }
    if (result?.ftdAreaSkipped) summary.note = "Area not placed: use \"Place template\" on its chat card in Foundry.";
    return { ok: true, ...summary };
  },
  "item.recharge": async ({ tokenId, itemId }) => {
    const t = tokenFrom({ tokenId });
    const adapter = getAdapter();
    if (!adapter.rollRecharge) throw new ActionError("NOT_SUPPORTED", "Recharge rolls aren't supported for this system");
    return adapter.rollRecharge(t.actor, need(itemId, "itemId"));
  },
  "roll.formula": async ({ formula, flavor, tokenId, rollMode }) => {
    need(formula, "formula");
    if (!Roll.validate(formula)) throw new ActionError("BAD_PARAMS", `Invalid formula: ${formula}`);
    const token = tokenId ? canvas.tokens.get(tokenId) : null;
    const msg = await getAdapter().rollFormula({ formula, flavor, actor: token?.actor, token, mode: rollMode });
    const roll = msg?.rolls?.[0];
    return { ok: true, formula, total: typeof roll?.total === "number" ? roll.total : null };
  },

  // ---- combat ---------------------------------------------------------------
  "combat.start": async () => {
    // The fight on the scene the GM is looking at; never an old one from another scene.
    let combat = deckCombat();
    if (!combat) {
      const scene = sceneOrThrow();
      combat = await sceneCombat(scene);
      await addCombatants(combat, scene, canvas.tokens.controlled.map((t) => t.document));
    }
    if (!combat.active && combat.activate) await combat.activate();
    if (!combat.started && combat.combatants.size) await combat.startCombat();
    return { id: combat.id, started: combat.started };
  },
  /** Add tokens (default: the selected ones) to the combat, creating an encounter if there is none. */
  "combat.add": async ({ tokenIds } = {}) => {
    const scene = sceneOrThrow();
    const tokens = Array.isArray(tokenIds) && tokenIds.length
      ? tokenIds.map((id) => canvas.tokens.get(id)?.document).filter(Boolean)
      : canvas.tokens.controlled.map((t) => t.document);
    if (!tokens.length) throw new ActionError("NO_TOKEN", "Select a token first");
    const combat = await sceneCombat(scene);
    return { id: combat.id, added: await addCombatants(combat, scene, tokens) };
  },
  "combat.remove": async ({ combatantId }) => {
    const c = combatantOrThrow(combatOrThrow(), combatantId);
    await c.delete();
    return { removed: c.id };
  },
  "combat.next": async () => { const c = combatOrThrow(); await c.nextTurn(); return { round: c.round, turn: c.turn }; },
  "combat.prev": async () => { const c = combatOrThrow(); await c.previousTurn(); return { round: c.round, turn: c.turn }; },
  /** Roll initiative for everyone who hasn't rolled yet, PCs included. */
  "combat.rollAll": async () => {
    const combat = combatOrThrow();
    const ids = combat.combatants.filter((c) => c.initiative == null).map((c) => c.id);
    if (ids.length) await combat.rollInitiative(ids);
    return { rolled: ids.length };
  },
  "combat.roll": async ({ combatantId }) => {
    const combat = combatOrThrow();
    const c = combatantOrThrow(combat, combatantId);
    await combat.rollInitiative([c.id]);
    return { ok: true };
  },
  "combat.setInit": async ({ combatantId, value }) => {
    const combat = combatOrThrow();
    const c = combatantOrThrow(combat, combatantId);
    const v = value === null || value === "" || value === undefined ? null : Number(value);
    if (v !== null && !Number.isFinite(v)) throw new ActionError("BAD_PARAMS", "value must be a number");
    await combat.setInitiative(c.id, v);
    return { initiative: v };
  },
  "combat.defeated": async ({ combatantId, defeated }) => {
    const c = combatantOrThrow(combatOrThrow(), combatantId);
    const next = toggle(c.isDefeated, defeated);
    await c.update({ defeated: next });
    // Like Foundry's tracker: also set the defeated status (dnd5e: "dead" overlay) on the actor.
    const status = CONFIG.specialStatusEffects?.DEFEATED;
    if (status && c.actor?.toggleStatusEffect) await c.actor.toggleStatusEffect(status, { active: next, overlay: true });
    return { defeated: next };
  },
  /** Clear every initiative (deck confirms with a hold). */
  "combat.reset": async () => { await combatOrThrow().resetAll(); return { ok: true }; },
  // Not Foundry's rollNPC(): that treats any PC without a player owner as an NPC.
  "combat.rollNPC": async () => {
    const combat = combatOrThrow();
    const ids = combat.combatants.filter((c) => c.initiative == null && !isPlayerCharacter(c.actor)).map((c) => c.id);
    if (ids.length) await combat.rollInitiative(ids);
    return { rolled: ids.length };
  },
  "combat.end": async () => { await deckCombat()?.delete(); return { ok: true }; }, // deck already confirmed

  // ---- doors ----------------------------------------------------------------
  "door.set": async ({ wallId, state }) => {
    const wall = sceneOrThrow().walls.get(need(wallId, "wallId"));
    if (!wall?.door) throw new ActionError("NOT_FOUND", "Door not found");
    if (!(state in STATE_TO_DS)) throw new ActionError("BAD_PARAMS", "state must be open, closed or locked");
    await wall.update({ ds: STATE_TO_DS[state] });
    return { state };
  },
  "door.reveal": async ({ wallId, hide }) => {
    const wall = sceneOrThrow().walls.get(need(wallId, "wallId"));
    if (!wall) throw new ActionError("NOT_FOUND", "Door not found");
    await wall.update({ door: hide ? CONST.WALL_DOOR_TYPES.SECRET : CONST.WALL_DOOR_TYPES.DOOR });
    return { ok: true };
  },
  "door.all": async ({ state }) => {
    const scene = sceneOrThrow();
    if (!(state in STATE_TO_DS)) throw new ActionError("BAD_PARAMS", "state must be open, closed or locked");
    const updates = scene.walls.filter((w) => w.door > 0 && w.ds !== STATE_TO_DS[state]).map((w) => ({ _id: w.id, ds: STATE_TO_DS[state] }));
    await scene.updateEmbeddedDocuments("Wall", updates);
    return { changed: updates.length };
  },
  "door.group": async ({ tag, state }) => {
    const scene = sceneOrThrow();
    const walls = docsWithTag(need(tag, "tag"), scene.walls.filter((w) => w.door > 0));
    if (!walls.length) throw new ActionError("NOT_FOUND", `No doors tagged "${tag}"`);
    if (!(state in STATE_TO_DS)) throw new ActionError("BAD_PARAMS", "state must be open, closed or locked");
    await scene.updateEmbeddedDocuments("Wall", walls.map((w) => ({ _id: w.id, ds: STATE_TO_DS[state] })));
    return { changed: walls.length };
  },

  // ---- lights & darkness ----------------------------------------------------
  "light.toggle": async ({ lightId, on }) => {
    const l = sceneOrThrow().lights.get(need(lightId, "lightId"));
    if (!l) throw new ActionError("NOT_FOUND", "Light not found");
    const next = toggle(!l.hidden, on);
    await l.update({ hidden: !next });
    return { on: next };
  },
  "light.group": async ({ group, on, kind }) => {
    const scene = sceneOrThrow();
    need(group, "group");
    // kind "area" = lights whose nearest map note is `group` (no tagging needed).
    const lights = kind === "area"
      ? (() => { const ids = new Set(build(["lights"]).lights.filter((l) => l.area === group).map((l) => l.id)); return scene.lights.filter((l) => ids.has(l.id)); })()
      : docsWithTag(group, scene.lights.contents);
    if (!lights.length) throw new ActionError("NOT_FOUND", `No lights in group "${group}"`);
    const anyOn = lights.some((l) => !l.hidden);
    const next = on === "toggle" || on == null ? !anyOn : !!on;
    await scene.updateEmbeddedDocuments("AmbientLight", lights.map((l) => ({ _id: l.id, hidden: !next })));
    return { on: next, count: lights.length };
  },
  "light.all": async ({ on }) => {
    const scene = sceneOrThrow();
    const next = !!on;
    await scene.updateEmbeddedDocuments("AmbientLight", scene.lights.map((l) => ({ _id: l.id, hidden: !next })));
    return { on: next };
  },
  "scene.darkness": async ({ value, animate }) => {
    // Number(null) is 0 (daylight), so a missing value is refused rather than read as "full light".
    if (value == null || value === "" || !Number.isFinite(Number(value))) throw new ActionError("BAD_PARAMS", "Darkness needs a number from 0 (daylight) to 1 (night)");
    const v = Math.max(0, Math.min(1, Number(value)));
    await sceneOrThrow().update({ "environment.darknessLevel": v }, animate ? { animateDarkness: 2000 } : {});
    return { darkness: v };
  },
  "scene.view": async ({ sceneId, name }) => {
    const s = sceneId ? game.scenes.get(sceneId) : game.scenes.getName(need(name, "sceneId or name"));
    if (!s) throw new ActionError("NOT_FOUND", "Scene not found");
    await s.view();
    return { ok: true };
  },
  "scene.activate": async ({ sceneId, name }) => {
    const s = sceneId ? game.scenes.get(sceneId) : game.scenes.getName(need(name, "sceneId or name"));
    if (!s) throw new ActionError("NOT_FOUND", "Scene not found");
    await s.activate();
    return { ok: true };
  },

  // ---- audio ----------------------------------------------------------------
  "audio.playlist": async ({ playlistId, name, play }) => {
    const p = playlistId ? game.playlists.get(playlistId) : game.playlists.getName(need(name, "playlistId or name"));
    if (!p) throw new ActionError("NOT_FOUND", "Playlist not found");
    const next = toggle(p.playing, play);
    await (next ? p.playAll() : p.stopAll());
    return { playing: next };
  },
  "audio.track": async ({ playlistId, soundId, play }) => {
    const p = game.playlists.get(need(playlistId, "playlistId"));
    const s = p?.sounds.get(need(soundId, "soundId"));
    if (!s) throw new ActionError("NOT_FOUND", "Track not found");
    const next = toggle(s.playing, play);
    await (next ? p.playSound(s) : p.stopSound(s));
    return { playing: next };
  },
  "audio.ambient": async ({ soundId, on }) => {
    const a = sceneOrThrow().sounds.get(need(soundId, "soundId"));
    if (!a) throw new ActionError("NOT_FOUND", "Ambient sound not found");
    const next = toggle(!a.hidden, on);
    await a.update({ hidden: !next });
    return { on: next };
  },
  "audio.stopAll": async () => {
    await Promise.all(game.playlists.playing.map((p) => p.stopAll()));
    return { ok: true };
  },

  // ---- tiles & regions ------------------------------------------------------
  "tile.trigger": async ({ tileId, name }) => {
    const scene = sceneOrThrow();
    const tile = tileId ? scene.tiles.get(tileId) : scene.tiles.find((t) => t.flags?.["monks-active-tiles"]?.name === name);
    if (!tile) throw new ActionError("NOT_FOUND", "Tile not found");
    await triggerTile(tile);
    return { ok: true };
  },
  "region.behavior": async ({ regionId, behaviorId, disabled }) => {
    const region = sceneOrThrow().regions.get(need(regionId, "regionId"));
    const b = region?.behaviors.get(need(behaviorId, "behaviorId"));
    if (!b) throw new ActionError("NOT_FOUND", "Region behavior not found");
    const next = toggle(b.disabled, disabled);
    await b.update({ disabled: next });
    return { disabled: next };
  },

  // ---- journals -------------------------------------------------------------
  "journal.search": ({ query = "", limit = 60 }) => {
    const q = String(query).trim().toLowerCase();
    const out = [];
    for (const j of game.journal.contents) {
      // Modules park data in journals ("sequencerDatabase", "_monks-data"); keep those out of browsing.
      if (isInternalJournal(j) && j.name.toLowerCase() !== q) continue;
      const nameHit = !q || j.name.toLowerCase().includes(q);
      const pages = q ? j.pages.filter((p) => p.name.toLowerCase().includes(q) || pageText(p).includes(q)) : [];
      if (nameHit || pages.length) {
        out.push({ uuid: j.uuid, name: j.name, folder: j.folder?.name ?? null, pages: pages.slice(0, 8).map((p) => ({ uuid: p.uuid, name: p.name })), score: nameHit ? 0 : 1 });
      }
    }
    out.sort((a, b) => a.score - b.score || (a.folder ?? "").localeCompare(b.folder ?? "") || a.name.localeCompare(b.name));
    return out.slice(0, Math.min(Number(limit) || 60, 200));
  },
  /** Map pins on the viewed scene that link to journals ("J13. Coral Maze" -> its page). */
  "journal.sceneNotes": () => {
    const scene = canvas?.scene;
    if (!scene) return [];
    return scene.notes.contents
      .map((n) => {
        const entry = game.journal.get(n.entryId);
        const page = n.pageId ? entry?.pages.get(n.pageId) : null;
        const target = page ?? entry;
        if (!target) return null;
        // Title = the linked page/entry name; note = the pin's own label ("02.1"), shown as secondary text.
        const title = (target.name || "").trim();
        const note = (n.text || "").trim();
        return { label: note || title, title: title || note, note: note && note !== title ? note : null, uuid: target.uuid, x: n.x, y: n.y };
      })
      .filter(Boolean)
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  },
  "journal.page": async ({ uuid }) => {
    let doc = await fromUuid(need(uuid, "uuid"));
    if (!doc) throw new ActionError("NOT_FOUND", "Journal not found");
    const entry = doc.documentName === "JournalEntry" ? doc : doc.parent;
    const sorted = entry.pages.contents.sort((a, b) => a.sort - b.sort);
    if (doc.documentName === "JournalEntry") doc = sorted[0];
    if (!doc) return { uuid: entry.uuid, entryUuid: entry.uuid, entryName: entry.name, name: entry.name, type: "text", html: "<p><em>Empty journal.</em></p>", pages: [] };
    return {
      uuid: doc.uuid, name: doc.name, type: doc.type,
      entryUuid: entry.uuid, entryName: entry.name,
      html: doc.text?.content ? await enrich(doc.text.content, { relativeTo: doc }) : "",
      src: absUrl(doc.src), rawSrc: doc.src, caption: doc.image?.caption ?? null,
      pages: sorted.map((p) => ({ uuid: p.uuid, name: p.name })),
    };
  },
  "journal.show": async ({ uuid, name, force = true }) => {
    const doc = await getDoc(uuid, name, game.journal);
    if (!doc) throw new ActionError("NOT_FOUND", "Journal not found");
    const shown = await showJournal(doc, { force });
    if (shown === null) throw new ActionError("NO_PLAYERS", "No players are online to show it to.");
    return { ok: true };
  },

  // ---- macros & integrations ------------------------------------------------
  "macro.execute": async ({ id, name, args = {} }) => {
    const macro = (id && game.macros.get(id)) || (name && game.macros.getName(name));
    if (!macro) throw new ActionError("NOT_FOUND", `Macro not found: ${name ?? id}`);
    const token = canvas.tokens.controlled[0];
    const result = await macro.execute({ actor: token?.actor, token, args, ...(args && typeof args === "object" ? args : {}) });
    return { ok: true, result: typeof result === "object" ? undefined : result };
  },
  "fx.play": (p) => playEffect(p),
  "fx.stop": (p) => stopEffects(p),
  "tokenbar.request": (p) => requestGroupRoll(p),
  "fx.search": (p) => ({ ...searchEffects(p), roots: effectRoots() }),
  "fx.browse": (p) => browseEffects(p),

  // ---- FXMaster weather ---------------------------------------------------------
  "weather.list": () => weatherState(),
  "weather.toggle": ({ name }) => toggleWeather(String(need(name, "name"))),
  "weather.stop": () => stopWeather(),

  // ---- Item Piles -----------------------------------------------------------------
  /** op: close (toggle) | lock (toggle) | rattle | show | hide | revert | delete, on one token. */
  "pile.op": async ({ tokenId, op }) => {
    const fn = PILE_OPS[need(op, "op")];
    if (!fn) throw new ActionError("BAD_PARAMS", `Unknown loot pile operation "${op}"`);
    const t = canvas.tokens.get(need(tokenId, "tokenId"));
    if (!t) throw new ActionError("NOT_FOUND", "Token not on the viewed scene");
    await fn(t.document);
    Hooks.callAll("foundry-touch-deck.refresh", "selected", "tokens");
    return { ok: true, op };
  },
  "pile.create": async ({ tokenIds } = {}) => {
    const docs = selectedDocs(tokenIds);
    await makePiles(docs);
    Hooks.callAll("foundry-touch-deck.refresh", "selected", "tokens");
    return { created: docs.length };
  },

  // ---- Monk's TokenBar extras, Monk's Break Time ------------------------------------
  /** XP for the party tokens on the viewed scene (TokenBar divides it per its settings). */
  "tokenbar.xp": async ({ xp, reason }) => {
    const n = Number(xp);
    if (!Number.isFinite(n) || n <= 0) throw new ActionError("BAD_PARAMS", "xp must be a positive number");
    const party = new Set(partyActors().map((a) => a.id));
    const tokens = canvas.tokens.placeables.filter((t) => party.has(t.actor?.id));
    if (!tokens.length) throw new ActionError("NO_TOKEN", "No party tokens on the viewed scene");
    return assignXP({ xp: n, reason, tokens });
  },
  "tokenbar.lootable": async ({ tokenIds } = {}) => convertToLootable(selectedDocs(tokenIds).map((d) => d.object ?? d)),
  "break.start": () => setBreak(true),
  "break.end": () => setBreak(false),
};

/** Token documents from ids, else the selection. Throws when there are none. */
function selectedDocs(tokenIds) {
  const docs = Array.isArray(tokenIds) && tokenIds.length
    ? tokenIds.map((id) => canvas.tokens.get(id)?.document).filter(Boolean)
    : canvas.tokens.controlled.map((t) => t.document);
  if (!docs.length) throw new ActionError("NO_TOKEN", "Select a token first");
  return docs;
}

/** Every action the deck can call. Feature registries live in their own files. */
const DEBUG_ACTIONS = {
  /** Everything useful for a bug report, no secrets: versions, modules, this scene, party source, recent failures. */
  "debug.info": async () => {
    const sc = canvas?.scene;
    const party = partyActors();
    return {
      foundry: game.version, system: { id: game.system.id, version: game.system.version }, world: game.world.title,
      module: MODULE_VERSION, user: game.user.name, isGM: game.user.isGM, activeGM: game.users.activeGM?.name ?? null,
      modules: [...game.modules.entries()].filter(([, m]) => m.active).map(([id, m]) => `${m.id ?? id}@${m.version ?? "?"}`).sort(),
      scene: sc ? { name: sc.name, active: !!sc.active, ...Object.fromEntries(["tokens", "lights", "sounds", "tiles", "regions", "notes"].map((k) => [k, sc[k]?.size ?? 0])),
        doors: (sc.walls?.filter?.((w) => w.door) ?? []).length } : null,
      combat: (() => { const c = deckCombat(); return c ? { started: c.started, round: c.round, combatants: c.combatants.size, scene: c.scene?.name ?? null, trackerViewing: game.combat && game.combat !== c ? game.combat.scene?.name ?? "(no scene)" : null } : null; })(),
      party: { names: party.map((a) => a.name), source: { chosen: "chosen by the GM", assigned: "characters assigned to players", owned: "player-owned characters", scene: "fallback: character tokens on the viewed scene" }[partySource()] },
      users: game.users.map((u) => `${u.name}${u.isGM ? " (GM)" : ""}${u.active ? " online" : ""}${u.character ? ` → ${u.character.name}` : ""}`),
      failures: recentFailures.slice(-30),
    };
  },
};

export const ACTIONS = { ...DEBUG_ACTIONS, ...CORE_ACTIONS, ...DAMAGE_ACTIONS, ...SEQUENCE_ACTIONS, ...SETUP_ACTIONS, ...TABLE_ACTIONS, ...COMBAT_ACTIONS, ...TIMER_ACTIONS, ...RECAP_ACTIONS, ...ENCOUNTER_ACTIONS, ...WATCH_ACTIONS, ...REQUEST_ACTIONS, ...EXTRA_ACTIONS, ...LOOT_ACTIONS, ...SKETCH_ACTIONS, ...TRAP_ACTIONS };

/** The last 50 failed actions, for the deck's debug report (debug.info). */
const recentFailures = [];

/** Run an action; always resolves to a protocol response body. */
export async function dispatch(action, params, bridge) {
  // Own keys only, so names like "constructor" or "toString" are unknown actions, not odd successes.
  const fn = typeof action === "string" && Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!fn) return { ok: false, error: { code: "UNKNOWN_ACTION", message: `Unknown action "${action}"` } };
  try {
    // A held tap sent late says what it was meant for; refuse it if the game has moved on (see expect.js).
    const p = checkExpect(params ?? {}, currentContext({
      sceneId: canvas?.scene?.id, combat: deckCombat(),
      selectedIds: (canvas?.tokens?.controlled ?? []).map((t) => t.id), targetIds: [...(game.user?.targets ?? [])].map((t) => t.id),
    }));
    const data = await fn(p, bridge);
    return { ok: true, data: data ?? null };
  } catch (e) {
    console.error(`Touch Deck | action ${action} failed`, e);
    recentFailures.push({ at: Date.now(), action, code: e.code ?? "ACTION_FAILED", message: String(e.message ?? e).slice(0, 200), where: e.code ? null : String(e.stack ?? "").split("\n").slice(1, 3).map((l) => l.trim()).join(" | ").slice(0, 240) });
    if (recentFailures.length > 50) recentFailures.splice(0, recentFailures.length - 50);
    return { ok: false, error: { code: e.code ?? "ACTION_FAILED", message: e.message ?? String(e) } };
  }
}
