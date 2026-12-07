// Sequence keys ("several actions in order") and the idempotent setters moods are built from.
// The deck compiles a mood into a sequence.run; this file never sees moods or the layout.
import { ActionError, need, sceneOrThrow, stringList } from "./errors.js";
import { setWeather } from "./integrations.js";

export const SEQUENCE_LIMITS = { steps: 20, delayMs: 10_000, budgetMs: 60_000, canvasWaitMs: 10_000, dataBytes: 2048 };
/** Actions that can't be a step: no nesting, and nothing that only reads or floods the deck with state. */
const NOT_A_STEP = new Set(["sequence.run", "state.get", "debug.stats", "ping", "setup.inspect",
  // GM-screen-only at the relay (hub.js GM_ONLY_ACTIONS), so not reachable through a sequence either.
  "effect.remove", "encounter.place", "session.reset", "encounter.search", "session.recap", "trap.sighting", "trap.apply",
  // Keeps a locked token's card coming; only the deck itself asks for it.
  "token.watch",
  // Deck housekeeping for cards shown on every deck.
  "concentration.dismiss", "party.requestCancel"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Check every step before running any of them, so a typo never leaves half a sequence done. */
export function validateSteps(steps, actions) {
  if (!Array.isArray(steps) || !steps.length) throw new ActionError("BAD_PARAMS", "A sequence needs at least one step");
  if (steps.length > SEQUENCE_LIMITS.steps) throw new ActionError("BAD_PARAMS", `A sequence can have at most ${SEQUENCE_LIMITS.steps} steps`);
  return steps.map((s, i) => {
    const n = i + 1;
    if (!s || typeof s !== "object" || typeof s.action !== "string" || !s.action) throw new ActionError("BAD_PARAMS", `Step ${n} has no action`);
    if (NOT_A_STEP.has(s.action)) throw new ActionError("BAD_PARAMS", `Step ${n}: "${s.action}" can't be used inside a sequence`);
    if (!Object.hasOwn(actions, s.action)) throw new ActionError("BAD_PARAMS", `Step ${n}: unknown action "${s.action}"`);
    if (s.params != null && (typeof s.params !== "object" || Array.isArray(s.params))) throw new ActionError("BAD_PARAMS", `Step ${n}: params must be an object`);
    const delay = s.delayMs == null || s.delayMs === "" ? 0 : Number(s.delayMs);
    if (!Number.isFinite(delay) || delay < 0 || delay > SEQUENCE_LIMITS.delayMs) throw new ActionError("BAD_PARAMS", `Step ${n}: the wait must be 0 to ${SEQUENCE_LIMITS.delayMs / 1000} seconds`);
    return { action: s.action, params: s.params ?? {}, delayMs: delay };
  });
}

/** Before a scene.view to another scene, start listening for the new canvas (resolves false after the wait). */
function canvasReadyWaiter(params) {
  const target = params.sceneId ? game.scenes.get(params.sceneId) : params.name ? game.scenes.getName(params.name) : null;
  if (!target || canvas?.scene?.id === target.id) return null;
  let hookId = null;
  let timer = null;
  const promise = new Promise((resolve) => {
    hookId = Hooks.once("canvasReady", () => { clearTimeout(timer); resolve(true); });
    timer = setTimeout(() => { Hooks.off?.("canvasReady", hookId); resolve(false); }, SEQUENCE_LIMITS.canvasWaitMs);
  });
  return { promise, cancel: () => { clearTimeout(timer); Hooks.off?.("canvasReady", hookId); } };
}

/** A dispatch() result, or a TIMEOUT failure once the sequence's time budget runs out. */
function withBudget(promise, ms) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, error: { code: "TIMEOUT", message: "Ran out of time (a sequence may take up to 60 seconds)" } }), Math.max(0, ms));
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Small results go back to the deck (party roll totals, weather state); big ones are dropped. */
function compactData(data) {
  if (data == null) return undefined;
  try { return JSON.stringify(data).length <= SEQUENCE_LIMITS.dataBytes ? data : undefined; } catch { return undefined; }
}

/** Show/hide embedded placeables (lights, ambient sounds) so exactly the wanted ones are on. One update. */
async function setPlaceables(scene, collection, docType, { on, off, exact }) {
  const onIds = new Set(stringList(on, "on"));
  const offIds = new Set(stringList(off, "off"));
  const updates = [];
  const known = new Set();
  for (const d of collection) {
    known.add(d.id);
    const want = onIds.has(d.id) ? true : offIds.has(d.id) ? false : exact ? false : null;
    if (want !== null && !d.hidden !== want) updates.push({ _id: d.id, hidden: !want });
  }
  if (updates.length) await scene.updateEmbeddedDocuments(docType, updates);
  const missing = [...onIds, ...offIds].filter((id) => !known.has(id)).length;
  return { changed: updates.length, missing };
}

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);

export const SEQUENCE_ACTIONS = {
  /**
   * Run up to 20 actions in order. Each step: { action, params, delayMs? } (a wait before it, 0–10 s).
   * stopOnError (default true) stops at the first failing step. The whole run has a 60 s budget.
   * → { ok, completed, total, stopped, results: [{ action, ok, data?, error? }] }
   */
  "sequence.run": async ({ steps, stopOnError = true } = {}, bridge) => {
    // Lazy: actions.js imports this file to build its registry.
    const { ACTIONS, dispatch } = await import("./actions.js");
    const list = validateSteps(steps, ACTIONS);
    const deadline = Date.now() + SEQUENCE_LIMITS.budgetMs;
    const results = [];
    let stopped = false;
    for (const step of list) {
      if (step.delayMs) {
        if (Date.now() + step.delayMs > deadline) {
          results.push({ action: step.action, ok: false, error: { code: "TIMEOUT", message: "Ran out of time (a sequence may take up to 60 seconds)" } });
          stopped = true;
          break;
        }
        await sleep(step.delayMs);
      }
      const waiter = step.action === "scene.view" ? canvasReadyWaiter(step.params) : null;
      const res = await withBudget(dispatch(step.action, step.params, bridge), deadline - Date.now());
      // Later steps (lights, sounds) belong to the new scene, so wait until its canvas is drawn.
      if (waiter) { if (res.ok) await withBudget(waiter.promise, deadline - Date.now()); waiter.cancel(); }
      const entry = { action: step.action, ok: !!res.ok };
      if (res.ok) { const data = compactData(res.data); if (data !== undefined) entry.data = data; }
      else entry.error = res.error;
      results.push(entry);
      if (!res.ok && (stopOnError || res.error?.code === "TIMEOUT")) { stopped = true; break; }
    }
    const completed = results.filter((r) => r.ok).length;
    return { ok: completed === list.length, completed, total: list.length, stopped, results };
  },

  /** Lights by id: `on` shown, `off` hidden; with `exact`, every other light on the viewed scene is hidden too. */
  "light.set": async ({ on, off, exact = false } = {}) => {
    const scene = sceneOrThrow();
    const r = await setPlaceables(scene, scene.lights, "AmbientLight", { on, off, exact: !!exact });
    return { ...r, lit: scene.lights.filter((l) => !l.hidden).length };
  },

  /** Ambient sounds by id, the same way as light.set. */
  "audio.ambientSet": async ({ on, off, exact = false } = {}) => {
    const scene = sceneOrThrow();
    return setPlaceables(scene, scene.sounds, "AmbientSound", { on, off, exact: !!exact });
  },

  /**
   * Make these tracks and playlists play; with stopOthers (default) stop everything else.
   * Anything already playing is left alone, so a track never restarts from the top.
   * tracks: [{ playlistId, soundId, name? }], playlists: [{ playlistId, name? }]
   */
  "audio.only": async ({ tracks = [], playlists = [], stopOthers = true } = {}) => {
    if (!Array.isArray(tracks) || !Array.isArray(playlists) || tracks.some((t) => !isObj(t)) || playlists.some((p) => !isObj(p))) {
      throw new ActionError("BAD_PARAMS", "tracks and playlists must be lists");
    }
    const whole = new Map(); // playlistId -> playlist
    const bySound = new Map(); // playlistId -> { playlist, sounds: Map<soundId, sound> }
    let missing = 0;
    for (const x of playlists.slice(0, 50)) {
      const p = (x.playlistId && game.playlists.get(x.playlistId)) || (x.name && game.playlists.getName(x.name));
      if (p) whole.set(p.id, p); else missing++;
    }
    for (const x of tracks.slice(0, 50)) {
      const p = x.playlistId ? game.playlists.get(x.playlistId) : null;
      const s = p ? (x.soundId && p.sounds.get(x.soundId)) || (x.name && p.sounds.find((t) => t.name === x.name)) : null;
      if (!s) { missing++; continue; }
      const entry = bySound.get(p.id) ?? { playlist: p, sounds: new Map() };
      entry.sounds.set(s.id, s);
      bySound.set(p.id, entry);
    }
    let stopped = 0;
    let started = 0;
    if (stopOthers) {
      for (const p of game.playlists.contents) {
        if (whole.has(p.id)) continue;
        const keep = bySound.get(p.id);
        if (keep) {
          for (const s of p.sounds.contents) if (s.playing && !keep.sounds.has(s.id)) { await p.stopSound(s); stopped++; }
        } else if (p.playing) { await p.stopAll(); stopped++; }
      }
    }
    for (const p of whole.values()) if (!p.playing) { await p.playAll(); started++; }
    for (const { playlist, sounds } of bySound.values()) {
      if (whole.has(playlist.id)) continue;
      for (const s of sounds.values()) if (!s.playing) { await playlist.playSound(s); started++; }
    }
    return { started, stopped, missing };
  },

  /** FXMaster: exactly these presets on the viewed scene (only the difference is toggled). */
  "weather.set": async ({ presets } = {}) => setWeather(stringList(need(presets, "presets"), "presets", 50)),
};
