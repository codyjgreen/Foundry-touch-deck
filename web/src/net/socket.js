// WebSocket client: PIN login, auth, request/response with timeouts, auto-reconnect.
const SESSION_KEY = "ftd.session";
const listeners = new Map(); // topic -> Set<fn>
const pending = new Map();
let ws = null;
let seq = 0;
let backoff = 500;
let reconnectTimer = null;
let statusCb = () => {};

export const getSession = () => localStorage.getItem(SESSION_KEY);
export const clearSession = () => localStorage.removeItem(SESSION_KEY);

export async function login(pin) {
  const device = /iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 ? "iPad"
    : /iPhone|Android/.test(navigator.userAgent) ? "Phone" : "Browser";
  const r = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin, device }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(body.error === "THROTTLED" ? `Too many attempts — wait ${body.retryAfter}s` : "Wrong PIN");
  }
  localStorage.setItem(SESSION_KEY, body.session);
  return body.session;
}

export function on(topic, fn) {
  if (!listeners.has(topic)) listeners.set(topic, new Set());
  listeners.get(topic).add(fn);
  return () => listeners.get(topic)?.delete(fn);
}
const emit = (topic, data) => {
  listeners.get(topic)?.forEach((fn) => fn(data));
  listeners.get("*")?.forEach((fn) => fn(topic, data));
};

export function connect(onStatus) {
  if (onStatus) statusCb = onStatus;
  clearTimeout(reconnectTimer);
  if (ws && ws.readyState <= 1) return;
  const session = getSession();
  if (!session) return statusCb("login");
  statusCb("connecting");
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ v: 1, kind: "auth", role: "deck", session }));
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.kind === "auth") {
      if (!m.ok) { clearSession(); statusCb("login", m.error); return; }
      backoff = 500;
      statusCb("online");
      emit("hello", m);
    } else if (m.kind === "res") {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      clearTimeout(p.timer);
      m.ok ? p.resolve(m.data) : p.reject(Object.assign(new Error(m.error?.message ?? m.error?.code ?? "Error"), { code: m.error?.code }));
    } else if (m.kind === "evt") {
      emit(m.topic, m.data);
    }
  };
  ws.onclose = (ev) => {
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(Object.assign(new Error("Disconnected"), { code: "DISCONNECTED" })); }
    pending.clear();
    ws = null;
    if (ev.code === 4003 && !getSession()) return; // login screen already shown
    statusCb("offline");
    reconnectTimer = setTimeout(() => connect(), backoff);
    backoff = Math.min(backoff * 2, 8000);
  };
}

/** Send an action; resolves with `data` or rejects with Error{code}. */
export function request(action, params = {}, { timeout = 10_000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== 1) return reject(Object.assign(new Error("Not connected"), { code: "DISCONNECTED" }));
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Object.assign(new Error("Timed out"), { code: "TIMEOUT" })); }, timeout);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ v: 1, kind: "req", id, action, params }));
  });
}

// iPad Safari suspends sockets when the screen sleeps; reconnect immediately on wake.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && (!ws || ws.readyState > 1)) { backoff = 500; connect(); }
});
