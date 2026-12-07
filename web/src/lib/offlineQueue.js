// Taps made while the deck can't reach Foundry (Wi-Fi blip, Foundry tab reloading) wait here and are sent, in
// order, when it's back. Only taps that change the game are held, and only for a short while: a stale
// "damage" or "next turn" firing minutes later would be worse than losing it. Pure: no store import.

export const QUEUE_MAX = 20;
export const QUEUE_TTL_MS = 90_000; // longer than a GM reload on a big world (QA: 35–77 s)
/** Errors that mean "never reached Foundry" (safe to hold and send later) rather than "Foundry said no". */
export const OFFLINE_CODES = new Set(["DISCONNECTED", "BRIDGE_OFFLINE"]);
/** Sent, but the connection dropped before the answer: it may have happened, so never resend these automatically. */
export const UNKNOWN_CODES = new Set(["CONNECTION_LOST", "BRIDGE_LOST", "TIMEOUT"]);

const PREFIXES = ["combat.", "door.", "light.", "audio.", "token.", "weather.", "fx.", "tmfx.", "time.", "view.ping"];
const EXACT = new Set(["scene.darkness", "game.pause", "macro.execute", "actor.hp", "actor.condition", "tile.trigger", "region.behavior", "targets.damage", "sequence.run"]);

const ALL_KEYS = ["sceneId", "combat", "selected", "targets"];
/** What each kind of tap depends on (first match wins). Music, pause and time depend on nothing. */
const DEPENDS = [
  [["audio.", "game.pause", "time."], []],
  [["combat."], ["combat"]],
  [["door.", "light.", "weather.", "fx.", "tmfx.", "tile.trigger", "region.behavior", "scene.darkness", "view.ping"], ["sceneId"]],
  [["targets.damage"], ["sceneId", "targets"]],
];
export function contextKeys(action) {
  const hit = DEPENDS.find(([prefixes]) => prefixes.some((p) => action === p || (p.endsWith(".") && action.startsWith(p))));
  return hit ? hit[1] : ALL_KEYS; // tokens, macros, sequences, HP and conditions: everything
}

/**
 * What a held tap depended on when it was made (only the parts that matter for this action): the scene, the
 * combat turn, the selected tokens (in order: the first is the one most actions use) and the targets.
 * If any of these differ when Foundry is back, the tap is dropped rather than applied to the wrong turn or token.
 * Without an action, the whole context (to compare against).
 */
export function tapContext(st, action = null) {
  const ids = (list, sort) => { const a = (list ?? []).map((t) => t?.id ?? t?.tokenId ?? ""); return (sort ? a.sort() : a).join(","); };
  const c = st?.combat;
  const all = { sceneId: st?.scene?.id ?? null, combat: c ? `${c.id}:${c.round}:${c.turn}` : null, selected: ids(st?.selected, false), targets: ids(st?.targets, true) };
  if (!action) return all;
  return Object.fromEntries(contextKeys(action).map((k) => [k, all[k]]));
}
/** Does the held context a still match b? Only the parts a recorded are compared. */
export function sameContext(a, b) {
  return !!a && !!b && Object.keys(a).every((k) => ALL_KEYS.includes(k) && (a[k] ?? null) === (b[k] ?? null));
}

/** Is this a tap worth holding until the connection is back? */
export function queueable(action) {
  return EXACT.has(action) || PREFIXES.some((p) => action.startsWith(p));
}

/** A queue with injected time, so tests can step the clock. */
export function createQueue({ now = () => Date.now(), max = QUEUE_MAX, ttl = QUEUE_TTL_MS } = {}) {
  let items = [];
  let gen = 0; // bumped by clear(), so a tap in flight during Discard isn't put back
  return {
    get size() { return items.length; },
    get items() { return items.slice(); },
    /** Hold a tap; returns false when it can't be held (not a game-changing tap, or the queue is full). */
    add(action, params, ctx = null) {
      if (!queueable(action) || items.length >= max) return false;
      items.push({ action, params, at: now(), ctx });
      return true;
    },
    clear() { const n = items.length; items = []; gen++; return n; },
    /** Forget taps past their time; returns how many were dropped. */
    expire() { const before = items.length; items = items.filter((x) => now() - x.at <= ttl); return before - items.length; },
    /**
     * Send what's still fresh, in order, through send(action, params). Returns { sent, dropped, failed, unknown }.
     * Each tap is checked again just before it goes (age, and stillValid(ctx): e.g. the GM has changed scene).
     * Stops at the first tap that fails because the connection is gone again (those stay queued); a tap that was
     * sent but lost its answer is counted as unknown and not retried.
     */
    async flush(send, { stillValid = () => true } = {}) {
      const fresh = items.filter((x) => now() - x.at <= ttl);
      const dropped = items.length - fresh.length;
      items = fresh;
      let sent = 0, failed = 0, unknown = 0, skipped = dropped;
      while (items.length) {
        // Taken off the queue before sending, so expire()/clear() during the send can't drop the wrong tap.
        const x = items.shift();
        const g = gen;
        if (now() - x.at > ttl || !stillValid(x.ctx)) { skipped++; continue; }
        try { await send(x.action, x.params, x.ctx); sent++; }
        catch (e) {
          if (OFFLINE_CODES.has(e?.code)) { if (g === gen) items.unshift(x); break; } // never reached Foundry: keep it, in order (unless discarded meanwhile)
          if (e?.code === "STALE") skipped++; // Foundry saw the game had moved on: same as dropping it here
          else if (UNKNOWN_CODES.has(e?.code)) unknown++; else failed++;
        }
      }
      return { sent, dropped: skipped, failed, unknown };
    },
  };
}
