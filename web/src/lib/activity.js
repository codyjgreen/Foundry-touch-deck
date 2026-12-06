// The deck's activity log: what was tapped, what Foundry said, connection drops, errors. Kept in localStorage so
// it survives a reload; shown on the status page and copied into the debug report. Pure (storage and clock injected).

export const ACTIVITY_MAX = 300;
/** Refusals that aren't failures worth flagging in the header: Foundry offline, or an optional module that isn't active. */
export const QUIET_CODES = new Set(["BRIDGE_OFFLINE", "NOT_AVAILABLE", "ALREADY_ROLLED"]);
/** Reads that happen all the time and say nothing about a problem when they succeed. */
const QUIET_OK = new Set(["state.get", "relay.info", "relay.log", "debug.info", "deck.get", "journal.sceneNotes", "items.search", "syrinscape.search", "fx.search"]);
const SECRET_KEYS = /pin|secret|session|token$|password/i;

/** A short, safe one-line summary of action params (no secrets, no huge blobs). */
export function summarize(params) {
  if (!params || typeof params !== "object") return "";
  const parts = [];
  for (const [k, v] of Object.entries(params)) {
    if (SECRET_KEYS.test(k) && k !== "tokenId") continue;
    let s;
    if (v == null) continue;
    else if (typeof v === "string") s = v.length > 40 ? `${v.slice(0, 37)}…` : v;
    else if (typeof v === "number" || typeof v === "boolean") s = String(v);
    else if (Array.isArray(v)) s = `[${v.length}]`;
    else s = "{…}";
    parts.push(`${k}=${s}`);
    if (parts.length >= 5) break;
  }
  return parts.join(" ");
}

/**
 * kind: "action" (ok), "error" (an action failed), "conn" (relay/Foundry up or down), "queue" (held taps),
 * "notice" (a message from Foundry), "app" (a deck-side error), "info" (deck opened and similar).
 */
export function createActivity({ max = ACTIVITY_MAX, now = () => Date.now(), storage = null, key = "ftd.activity" } = {}) {
  let items = [];
  try { items = JSON.parse(storage?.getItem(key) ?? "[]"); if (!Array.isArray(items)) items = []; } catch { items = []; }
  let saveTimer = null;
  const save = () => {
    if (!storage || saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; try { storage.setItem(key, JSON.stringify(items)); } catch { /* full or private mode */ } }, 500);
  };
  const listeners = new Set();
  const api = {
    get entries() { return items.slice(); },
    get errors() { return items.filter((x) => x.kind === "error" || x.kind === "app").length; },
    push(kind, text, extra = {}) {
      items.push({ at: now(), kind, text: String(text).slice(0, 300), ...extra });
      if (items.length > max) items = items.slice(-max);
      save();
      for (const fn of listeners) fn();
    },
    /** A finished request, logged unless it's a routine read that succeeded. */
    request(action, params, { ok, ms, code, message }) {
      if (ok && QUIET_OK.has(action)) return;
      const p = summarize(params);
      // "Already rolled" is a question for the GM (Roll again?), not a failure.
      if (!ok && code === "ALREADY_ROLLED") return api.push("action", `${action}${p ? ` ${p}` : ""}: asked before re-rolling`, { ms });
      if (ok) api.push("action", `${action}${p ? ` ${p}` : ""}`, { ms });
      else api.push("error", `${action}${p ? ` ${p}` : ""}: ${code ?? "ERROR"} ${message ?? ""}`.trim(), { ms, code });
    },
    clear() { items = []; save(); for (const fn of listeners) fn(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Plain text, oldest first: "14:03:07.120  error  door.set wallId=x: NOT_FOUND Door not found (42 ms)". */
    toText() {
      return items.map((x) => {
        const t = new Date(x.at);
        const hh = (n, w = 2) => String(n).padStart(w, "0");
        const time = `${hh(t.getHours())}:${hh(t.getMinutes())}:${hh(t.getSeconds())}.${hh(t.getMilliseconds(), 3)}`;
        return `${time}  ${x.kind.padEnd(6)}  ${x.text}${x.ms != null ? ` (${x.ms} ms)` : ""}`;
      }).join("\n");
    },
  };
  return api;
}
