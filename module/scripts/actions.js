// Action registry: deck request `action` -> handler(params, ctx). Only these actions exist;
// there is intentionally no "eval arbitrary code" action — use Macros for custom logic.
import { build, ALL_KEYS, stats, partyActors, isPlayerCharacter } from "./state.js";
import { getAdapter } from "./systems/index.js";
import { absUrl, enrich, showJournal, stripHtml, messageOptions, systemRollMode, userSpeaker } from "./compat.js";
import { docsWithTag, triggerTile, playEffect, stopEffects, requestGroupRoll, hasDfreds, convenientEffectApplied, setConvenientEffect, searchEffects, effectRoots, weatherState, toggleWeather, stopWeather, PILE_OPS, makePiles, assignXP, convertToLootable, setBreak } from "./integrations.js";

const STATE_TO_DS = { closed: 0, open: 1, locked: 2 };

// Plain-text cache for journal search (big worlds have thousands of pages).
const textCache = new Map();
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
  if (t === undefined) { t = stripHtml(content).toLowerCase(); textCache.set(key, t); }
  return t;
}

class ActionError extends Error {
  constructor(code, message) { super(message ?? code); this.code = code; }
}
const need = (v, what) => { if (v == null || v === "") throw new ActionError("BAD_PARAMS", `Missing ${what}`); return v; };
const sceneOrThrow = () => canvas?.scene ?? (() => { throw new ActionError("NO_SCENE", "No scene is being viewed on the GM client"); })();

function tokenFrom(params) {
  const id = params.tokenId;
  const token = id ? canvas.tokens.get(id) : canvas.tokens.controlled[0];
  if (!token) throw new ActionError("NO_TOKEN", id ? "Token is not on the viewed scene" : "Select a token first");
  if (!token.actor) throw new ActionError("NO_ACTOR", "Token has no actor");
  return token;
}
const toggle = (cur, want) => (want === "toggle" || want == null ? !cur : !!want);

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

const combatOrThrow = () => game.combat ?? (() => { throw new ActionError("NO_COMBAT", "No active combat"); })();
function combatantOrThrow(combat, id) {
  const c = combat.combatants.get(need(id, "combatantId"));
  if (!c) throw new ActionError("NOT_FOUND", "Combatant not found");
  return c;
}
/** Add token documents to a combat, skipping ones already in it. Returns how many were added. */
async function addCombatants(combat, scene, tokens) {
  const existing = new Set(combat.combatants.map((c) => c.tokenId));
  const fresh = tokens.filter((t) => !existing.has(t.id));
  if (!fresh.length) return 0;
  if (TokenDocument.createCombatants) await TokenDocument.createCombatants(fresh, { combat });
  else await combat.createEmbeddedDocuments("Combatant", fresh.map((t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
  return fresh.length;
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

export const ACTIONS = {
  // ---- state ----------------------------------------------------------------
  "state.get": (_p, bridge) => {
    const full = build(ALL_KEYS);
    bridge?.onFullState?.(full);
    return full;
  },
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
    t.control({ releaseOthers: true });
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
    return { targeted: next };
  },
  "token.untargetAll": () => { setTargets([], "replace"); return { ok: true }; },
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
    return getAdapter().adjustHp(actor, token, delta);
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
    const actors = !p.tokenId && !p.actorId && canvas.tokens.controlled.length > 1
      ? [...new Map(canvas.tokens.controlled.filter((t) => t.actor).map((t) => [t.actor.uuid ?? t.id, t.actor])).values()]
      : [actorFrom(p).actor];
    const name = statusId.slice("dfreds:".length);
    const has = (actor) => (dfreds ? convenientEffectApplied(name, actor.uuid) : !!actor.statuses?.has(statusId));
    const next = toggle(has(actors[0]), p.on);
    for (const actor of actors) {
      if (has(actor) === next) continue;
      if (dfreds) await setConvenientEffect({ name, uuid: actor.uuid, on: next });
      else await actor.toggleStatusEffect(statusId, { active: next });
    }
    return actors.length > 1 ? { statusId, on: next, count: actors.length } : { statusId, on: next };
  },

  /** Roll the same check for several actors at once (default: the whole party, blind). Returns totals to the deck. */
  "party.roll": async ({ actorIds, kind, key, mode, rollMode = "blind" }) => {
    need(kind, "kind");
    const adapter = getAdapter();
    const ids = Array.isArray(actorIds) && actorIds.length ? actorIds : partyActors().map((a) => a.id);
    const results = [];
    for (const id of ids.slice(0, 16)) {
      const actor = game.actors.get(id);
      if (!actor) continue;
      const token = canvas.tokens.placeables.find((t) => t.actor?.id === id) ?? null;
      try {
        const r = await adapter.rollCheck(actor, { kind, key, mode, rollMode, token });
        results.push({ actorId: id, name: actor.name, total: adapter.rollTotal(r) });
      } catch (e) {
        results.push({ actorId: id, name: actor.name, total: null, error: e.message });
      }
    }
    results.sort((a, b) => (b.total ?? -999) - (a.total ?? -999));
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
    const r = await adapter.rollCheck(t.actor, { kind: need(p.kind, "kind"), key: p.key, mode: p.mode, rollMode: p.rollMode, token: t });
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
    const result = await adapter.rollAttack(t.actor, { attackId: need(p.attackId, "attackId"), part, mode: p.mode, rollMode: p.rollMode, token: t });
    let summary = {};
    try { summary = adapter.rollSummary(result, part); } catch (e) { console.warn("Touch Deck | could not summarize roll", e); }
    return { ok: true, ...summary };
  },
  /**
   * Apply damage (or healing). Recipients: explicit `tokenIds` (viewed scene) and/or `uuids` (token or
   * actor uuids, e.g. a dnd5e roll's own targets), else the GM's current targets. `parts` from a damage
   * roll keep the damage types so resistances apply; otherwise `amount` is used. multiplier: 0.5 half, 2 double.
   */
  "targets.damage": async ({ tokenIds, uuids, amount, parts, multiplier = 1, heal = false }) => {
    const explicit = (Array.isArray(tokenIds) && tokenIds.length) || (Array.isArray(uuids) && uuids.length);
    const recipients = explicit ? damageRecipients(tokenIds, uuids) : [...game.user.targets].filter((t) => t.actor).map((t) => ({ actor: t.actor, token: t, name: t.name, tokenId: t.id }));
    if (!explicit && !recipients.length) throw new ActionError("NO_TARGETS", "Target a token first");
    const m = Number(multiplier);
    if (!Number.isFinite(m) || m < 0 || m > 4) throw new ActionError("BAD_PARAMS", "multiplier must be between 0 and 4");
    const cleanParts = Array.isArray(parts)
      ? parts.filter((x) => Number.isFinite(Number(x?.total))).slice(0, 20).map((x) => ({
          total: Number(x.total), type: typeof x.type === "string" ? x.type : null,
          properties: Array.isArray(x.properties) ? x.properties.filter((s) => typeof s === "string").slice(0, 10) : [],
        }))
      : null;
    const total = cleanParts?.length ? cleanParts.reduce((n, x) => n + x.total, 0) : Number(amount);
    if (!Number.isFinite(total) || total === 0) throw new ActionError("BAD_PARAMS", "Nothing to apply");
    const adapter = getAdapter();
    const applied = [];
    for (const r of recipients.slice(0, 20)) {
      const hp = await adapter.applyDamage(r.actor, r.token, { total, parts: cleanParts, multiplier: m, heal: !!heal });
      applied.push({ tokenId: r.tokenId, name: r.name, hp });
    }
    if (!applied.length) throw new ActionError("NO_TARGETS", "None of those tokens could be found");
    return { applied, total: Math.floor(Math.abs(total) * m) };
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
    let combat = game.combat;
    if (!combat) {
      const scene = sceneOrThrow();
      combat = await Combat.create({ scene: scene.id, active: true });
      await addCombatants(combat, scene, canvas.tokens.controlled.map((t) => t.document));
    }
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
    const combat = game.combat ?? await Combat.create({ scene: scene.id, active: true });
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
  "combat.end": async () => { await game.combat?.delete(); return { ok: true }; }, // deck already confirmed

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
    const v = Math.max(0, Math.min(1, Number(value)));
    if (!Number.isFinite(v)) throw new ActionError("BAD_PARAMS", "value must be 0–1");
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
    await showJournal(doc, { force });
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

/**
 * Who `targets.damage` hits: tokens on the viewed scene by id, plus token/actor uuids (a dnd5e roll's
 * own targets may be a linked actor's uuid, or a token on another scene). De-duplicated by actor.
 */
function damageRecipients(tokenIds = [], uuids = []) {
  const out = [];
  const seen = new Set();
  const push = (actor, token, name) => {
    if (!actor) return;
    const key = token?.id ? `t:${token.id}` : `a:${actor.uuid ?? actor.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ actor, token: token ?? null, name: name ?? token?.name ?? actor.name, tokenId: token?.id ?? null });
  };
  for (const id of (Array.isArray(tokenIds) ? tokenIds : []).slice(0, 20)) {
    if (typeof id !== "string") continue;
    const t = canvas.tokens.get(id);
    if (t?.actor) push(t.actor, t);
  }
  const sync = globalThis.fromUuidSync;
  for (const uuid of (Array.isArray(uuids) ? uuids : []).slice(0, 20)) {
    if (typeof uuid !== "string" || !/^(Scene|Actor|Compendium)\./.test(uuid)) continue;
    // A token on the viewed scene first (its placeable carries the right synthetic actor).
    const tm = uuid.match(/(?:^|\.)Token\.([^.]+)/);
    const onCanvas = tm ? canvas.tokens.get(tm[1]) : null;
    if (onCanvas?.actor) { push(onCanvas.actor, onCanvas); continue; }
    let doc = null;
    try { doc = sync?.(uuid) ?? null; } catch { doc = null; }
    if (!doc) {
      const am = uuid.match(/^Actor\.([^.]+)$/);
      doc = am ? game.actors.get(am[1]) : null;
    }
    if (!doc) continue;
    if (doc.documentName === "Token") { push(doc.actor, doc.object ?? null, doc.name); continue; }
    const actor = doc.documentName === "Actor" ? doc : doc.actor;
    if (!actor) continue;
    const token = actor.token?.object ?? canvas.tokens.placeables.find((t) => t.actor?.id === actor.id && t.document?.actorLink) ?? null;
    push(actor, token);
  }
  return out;
}

/** Token documents from ids, else the selection. Throws when there are none. */
function selectedDocs(tokenIds) {
  const docs = Array.isArray(tokenIds) && tokenIds.length
    ? tokenIds.map((id) => canvas.tokens.get(id)?.document).filter(Boolean)
    : canvas.tokens.controlled.map((t) => t.document);
  if (!docs.length) throw new ActionError("NO_TOKEN", "Select a token first");
  return docs;
}

/** Run an action; always resolves to a protocol response body. */
export async function dispatch(action, params, bridge) {
  const fn = ACTIONS[action];
  if (!fn) return { ok: false, error: { code: "UNKNOWN_ACTION", message: `Unknown action "${action}"` } };
  try {
    const data = await fn(params ?? {}, bridge);
    return { ok: true, data: data ?? null };
  } catch (e) {
    console.error(`Touch Deck | action ${action} failed`, e);
    return { ok: false, error: { code: e.code ?? "ACTION_FAILED", message: e.message ?? String(e) } };
  }
}
