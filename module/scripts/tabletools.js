// Table tools: world time (with calendar modules), party rests, "Reveal & fight", the players' view
// (pull to scene, ping), track volume, and two optional modules (Token Magic FX, Scene Transitions).
import { getAdapter } from "./systems/index.js";
import { ActionError, need, sceneOrThrow } from "./errors.js";
import { partyActors, isPlayerCharacter } from "./state.js";
import { addCombatants } from "./actions.js";
import { worldTime } from "./time.js";
import { hasTokenMagic, hasTransitions } from "./integrations.js";

// ---- helpers ------------------------------------------------------------------------------------
function placeablesFor(target) {
  if (target === "targets") return [...game.user.targets];
  return canvas?.tokens?.controlled ?? [];
}
const MAX_ADVANCE = 30 * 24 * 3600; // a month either way per tap
const tmfx = () => {
  if (!hasTokenMagic()) throw new ActionError("NOT_AVAILABLE", "Token Magic FX is not active");
  return globalThis.TokenMagic;
};

export const TABLE_ACTIONS = {
  // ---- time ---------------------------------------------------------------------------------------
  /** Move world time on (or back). Calendar modules and effect durations follow core time. */
  "time.advance": async ({ seconds }) => {
    const n = Number(seconds);
    if (!Number.isFinite(n) || n === 0 || Math.abs(n) > MAX_ADVANCE) throw new ActionError("BAD_PARAMS", "seconds must be a non-zero number up to 30 days");
    await game.time.advance(Math.round(n));
    return worldTime();
  },

  // ---- rests --------------------------------------------------------------------------------------
  /** What a short or long rest would give each character, before anyone rests. Estimates from the sheets. */
  "party.restPreview": async ({ kind, actorIds }) => {
    if (kind !== "short" && kind !== "long") throw new ActionError("BAD_PARAMS", 'kind must be "short" or "long"');
    const adapter = getAdapter();
    if (!adapter.canRest()) throw new ActionError("NOT_SUPPORTED", "Rests aren't supported for this game system");
    const actors = (Array.isArray(actorIds) && actorIds.length ? actorIds.map((id) => game.actors.get(id)).filter(Boolean) : partyActors()).slice(0, 16);
    return {
      kind,
      actors: actors.map((a) => {
        let gains = [];
        try { gains = adapter.restPreview(a, kind) ?? []; } catch (e) { console.warn("Touch Deck | rest preview", e); }
        const hp = adapter.hp(a, null);
        return { actorId: a.id, name: a.name, img: a.img, hp: hp ? [hp.value, hp.max] : null, gains };
      }),
    };
  },

  /** Short or long rest for the party (or the actors given), no dialogs, with what changed per character. */
  "party.rest": async ({ kind, actorIds, advance = false }) => {
    if (kind !== "short" && kind !== "long") throw new ActionError("BAD_PARAMS", 'kind must be "short" or "long"');
    const adapter = getAdapter();
    if (!adapter.canRest()) throw new ActionError("NOT_SUPPORTED", "Rests aren't supported for this game system");
    const actors = (Array.isArray(actorIds) && actorIds.length ? actorIds.map((id) => game.actors.get(id)).filter(Boolean) : partyActors()).slice(0, 16);
    if (!actors.length) throw new ActionError("NO_TARGETS", "No player characters to rest. Assign characters to players in Foundry.");
    const results = [];
    for (const actor of actors) {
      try {
        const before = adapter.restSnapshot(actor, null);
        await adapter.rest(actor, kind);
        const after = adapter.restSnapshot(actor, null);
        const hp = adapter.hp(actor, null);
        let changes = [];
        try { changes = adapter.restChanges(before, after); } catch { changes = []; }
        results.push({ actorId: actor.id, name: actor.name, ok: true, hp: hp ? [hp.value, hp.max] : null, changes });
      } catch (e) { results.push({ actorId: actor.id, name: actor.name, ok: false, error: e.message ?? String(e) }); }
    }
    let time = null;
    if (advance && results.some((r) => r.ok)) {
      await game.time.advance(kind === "long" ? 8 * 3600 : 3600);
      time = worldTime();
    }
    return { kind, results, time };
  },

  // ---- encounter staging --------------------------------------------------------------------------
  /**
   * Reveal & fight: unhide the ambush (the given tokens, else the selected hidden ones, else every hidden
   * non-player token on the viewed scene), add them to combat, roll their initiative and start.
   */
  "encounter.reveal": async ({ tokenIds, addToCombat = true, rollNpc = true, start = true }) => {
    const scene = sceneOrThrow();
    const all = canvas.tokens.placeables;
    let docs;
    if (Array.isArray(tokenIds) && tokenIds.length) docs = tokenIds.map((id) => canvas.tokens.get(id)?.document).filter(Boolean);
    else {
      const selHidden = (canvas.tokens.controlled ?? []).filter((t) => t.document.hidden).map((t) => t.document);
      docs = selHidden.length ? selHidden : all.filter((t) => t.document.hidden && !isPlayerCharacter(t.actor)).map((t) => t.document);
    }
    docs = docs.slice(0, 40);
    if (!docs.length) throw new ActionError("NO_TARGETS", "No hidden tokens on this scene. Hide the ambush in Foundry first, or select the tokens to reveal.");
    const hidden = docs.filter((d) => d.hidden);
    if (hidden.length) await scene.updateEmbeddedDocuments("Token", hidden.map((d) => ({ _id: d.id, hidden: false })));
    const out = { revealed: hidden.length, added: 0, rolled: 0, started: false, names: docs.map((d) => d.name) };
    if (!addToCombat) return out;
    let combat = game.combat;
    // A fight already running on another scene isn't joined: that would mix two places in one tracker.
    if (combat?.scene && combat.scene.id !== scene.id) throw new ActionError("OTHER_SCENE", `Revealed ${hidden.length}, but a fight is running on ${combat.scene.name}. End it there, then start this one.`);
    if (!combat) combat = await Combat.create({ scene: scene.id, active: true });
    out.added = await addCombatants(combat, scene, docs);
    if (rollNpc) {
      const ids = new Set(docs.map((d) => d.id));
      const toRoll = combat.combatants.filter((c) => ids.has(c.tokenId) && c.initiative == null && !isPlayerCharacter(c.actor)).map((c) => c.id);
      if (toRoll.length) await combat.rollInitiative(toRoll);
      out.rolled = toRoll.length;
    }
    if (start && !combat.started && combat.combatants.size) { await combat.startCombat(); out.started = true; }
    else out.started = !!combat.started;
    return out;
  },

  // ---- the players' view --------------------------------------------------------------------------
  /** Bring every connected player to the scene the GM is viewing (Foundry's "Pull to scene"). */
  "view.pull": async ({ sceneId } = {}) => {
    const scene = sceneId ? game.scenes.get(sceneId) : canvas?.scene;
    if (!scene) throw new ActionError("NOT_FOUND", "Scene not found");
    const online = game.users.filter((u) => u.active && !u.isGM);
    const players = online.filter((u) => u.viewedScene !== scene.id);
    for (const u of players) game.socket.emit("pullToScene", scene.id, u.id);
    return { scene: scene.navName || scene.name, pulled: players.map((u) => u.name), online: online.length };
  },
  /** Ping a spot on the map for everyone (the selected token by default); pull = move their view there too. */
  "view.ping": async ({ tokenId, x, y, pull = true } = {}) => {
    sceneOrThrow();
    let point = null;
    if (Number.isFinite(Number(x)) && Number.isFinite(Number(y)) && x != null && y != null) point = { x: Number(x), y: Number(y) };
    else {
      const t = tokenId ? canvas.tokens.get(tokenId) : canvas.tokens.controlled?.[0] ?? [...game.user.targets][0];
      if (!t) throw new ActionError("NO_TARGETS", "Select a token to show your players where to look");
      point = { x: t.center.x, y: t.center.y };
    }
    if (typeof canvas.ping !== "function") throw new ActionError("NOT_SUPPORTED", "This Foundry version can't ping from the deck");
    await canvas.ping(point, { pull: !!pull });
    return { ok: true, ...point };
  },

  // ---- volume ---------------------------------------------------------------------------------------
  /** Set a track's volume (0–1) for everyone, or every track in a playlist when soundId is left out. */
  "audio.volume": async ({ playlistId, soundId, volume }) => {
    const p = game.playlists.get(need(playlistId, "playlistId"));
    if (!p) throw new ActionError("NOT_FOUND", "Playlist not found");
    const v = Number(volume);
    if (volume == null || !Number.isFinite(v) || v < 0 || v > 1) throw new ActionError("BAD_PARAMS", "volume must be between 0 and 1");
    const sounds = soundId ? [p.sounds.get(soundId)].filter(Boolean) : p.sounds.contents;
    if (!sounds.length) throw new ActionError("NOT_FOUND", "Track not found");
    await p.updateEmbeddedDocuments("PlaylistSound", sounds.map((s) => ({ _id: s.id, volume: v })));
    return { volume: v, tracks: sounds.length };
  },

  // ---- Token Magic FX --------------------------------------------------------------------------------
  /** Preset names from the main library (glow, fire, electric…). */
  "tmfx.presets": async () => {
    const T = tmfx();
    const list = T.getPresets?.("tmfx-main") ?? T.getPresets?.() ?? [];
    return { presets: list.map((p) => (typeof p === "string" ? p : p?.name)).filter(Boolean).sort((a, b) => a.localeCompare(b)).slice(0, 200) };
  },
  /** Turn a preset on or off on the selected tokens (or the targets). on: true / false / "toggle". */
  "tmfx.apply": async ({ preset, target = "selected", on = "toggle" }) => {
    const T = tmfx();
    need(preset, "preset");
    const tokens = placeablesFor(target);
    if (!tokens.length) throw new ActionError("NO_TARGETS", target === "targets" ? "Target a token first" : "Select a token first");
    let params = null;
    try { params = T.getPreset?.({ name: preset, library: "tmfx-main" }) ?? null; } catch { params = null; }
    if (!params) { try { params = T.getPreset?.(preset) ?? null; } catch { params = null; } }
    if (!params) throw new ActionError("NOT_FOUND", `No Token Magic preset called "${preset}"`);
    const first = !!T.hasFilterId?.(tokens[0], preset);
    const next = on === "toggle" ? !first : !!on;
    for (const t of tokens.slice(0, 20)) {
      const has = !!T.hasFilterId?.(t, preset);
      if (next && !has) await T.addUpdateFilters(t, params);
      if (!next && has) await T.deleteFilters(t, preset);
    }
    return { on: next, tokens: tokens.length };
  },
  "tmfx.clear": async ({ target = "selected" } = {}) => {
    const T = tmfx();
    const tokens = placeablesFor(target);
    if (!tokens.length) throw new ActionError("NO_TARGETS", target === "targets" ? "Target a token first" : "Select a token first");
    for (const t of tokens.slice(0, 20)) await T.deleteFilters(t);
    return { cleared: tokens.length };
  },

  // ---- Scene Transitions ----------------------------------------------------------------------------
  /** A title card for everyone (text over an image, with optional sound), then the scene if one is given. */
  "scene.transition": async ({ sceneId, text = "", bgImg, audio, seconds = 4 }) => {
    if (!hasTransitions()) throw new ActionError("NOT_AVAILABLE", "Scene Transitions is not active");
    const scene = sceneId ? game.scenes.get(sceneId) : null;
    if (sceneId && !scene) throw new ActionError("NOT_FOUND", "Scene not found");
    const delay = Math.max(1, Math.min(30, Number(seconds) || 4)) * 1000;
    const opts = {
      sceneID: scene?.id ?? false, content: String(text).slice(0, 2000), bgImg: bgImg || scene?.background?.src || "",
      ...(audio ? { audio } : {}), fadeIn: 400, delay, fadeOut: 400, skippable: true, gmHide: false, fromSocket: false,
    };
    await game.modules.get("scene-transitions").api.macro(opts, true);
    return { ok: true, scene: scene ? scene.navName || scene.name : null };
  },
};
