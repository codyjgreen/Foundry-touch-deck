// Taps made while the deck can't reach Foundry (Wi-Fi blip, Foundry tab reloading) wait here and are sent, in
// order, when it's back. Only taps that change the game are held, and only for a short while: a stale
// "damage" or "next turn" firing minutes later would be worse than losing it. Pure: no store import.

export const QUEUE_MAX = 20;
export const QUEUE_TTL_MS = 30_000;
/** Errors that mean "not reachable right now" rather than "Foundry said no". */
export const OFFLINE_CODES = new Set(["DISCONNECTED", "BRIDGE_OFFLINE"]);

const PREFIXES = ["combat.", "door.", "light.", "audio.", "token.", "weather.", "fx.", "tmfx.", "time.", "view.ping"];
const EXACT = new Set(["scene.darkness", "game.pause", "macro.execute", "actor.hp", "actor.condition", "tile.trigger", "region.behavior", "targets.damage", "sequence.run"]);

/** Is this a tap worth holding until the connection is back? */
export function queueable(action) {
  return EXACT.has(action) || PREFIXES.some((p) => action.startsWith(p));
}

/** A queue with injected time, so tests can step the clock. */
export function createQueue({ now = () => Date.now(), max = QUEUE_MAX, ttl = QUEUE_TTL_MS } = {}) {
  let items = [];
  return {
    get size() { return items.length; },
    get items() { return items.slice(); },
    /** Hold a tap; returns false when it can't be held (not a game-changing tap, or the queue is full). */
    add(action, params) {
      if (!queueable(action) || items.length >= max) return false;
      items.push({ action, params, at: now() });
      return true;
    },
    clear() { const n = items.length; items = []; return n; },
    /** Forget taps past their time; returns how many were dropped. */
    expire() { const before = items.length; items = items.filter((x) => now() - x.at <= ttl); return before - items.length; },
    /**
     * Send what's still fresh, in order, through send(action, params). Returns { sent, dropped, failed }.
     * Stops at the first tap that fails because the connection is gone again (those stay queued).
     */
    async flush(send) {
      const fresh = items.filter((x) => now() - x.at <= ttl);
      const dropped = items.length - fresh.length;
      items = fresh;
      let sent = 0, failed = 0;
      while (items.length) {
        const x = items[0];
        try { await send(x.action, x.params); sent++; items.shift(); }
        catch (e) {
          if (OFFLINE_CODES.has(e?.code)) break;
          failed++; items.shift();
        }
      }
      return { sent, dropped, failed };
    },
  };
}
