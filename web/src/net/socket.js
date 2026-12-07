// WebSocket client: PIN login, auth, request/response with timeouts, auto-reconnect.
import { deviceLabel } from "../lib/device.js";
const SESSION_KEY = "ftd.session";
const listeners = new Map(); // topic -> Set<fn>
const pending = new Map();
let ws = null;
let seq = 0;
let backoff = 500;
let reconnectTimer = null;
let statusCb = () => {};
let authInfo = () => undefined;
/** Extra details sent with the handshake (this screen's name and what it's showing). */
export function setAuthInfo(fn) { authInfo = fn; }

export const getSession = () => localStorage.getItem(SESSION_KEY);
export const clearSession = () => localStorage.removeItem(SESSION_KEY);

export async function login(pin) {
  const device = deviceLabel(navigator.userAgent, navigator.maxTouchPoints);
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

// A stalled network (packets held, socket still "open") looked fine for 10 s. Ping every 3 s; with no answer
// for 7 s, drop the socket so the deck shows "offline", holds taps and reconnects.
const PING_EVERY = 3000;
const STALL_AFTER = 7000;
let heartbeat = null;
let lastPong = 0;
function startHeartbeat(sock) {
  clearInterval(heartbeat);
  lastPong = performance.now();
  heartbeat = setInterval(() => {
    if (ws !== sock || sock.readyState !== 1) { clearInterval(heartbeat); return; }
    if (document.visibilityState === "hidden") { lastPong = performance.now(); return; } // asleep: not a stall
    if (performance.now() - lastPong > STALL_AFTER) {
      clearInterval(heartbeat);
      // Over a stalled link even the close handshake hangs: act as closed now, then close it.
      const onclose = sock.onclose;
      sock.onclose = null;
      onclose?.call(sock, { code: 4000 });
      try { sock.close(4000, "stalled"); } catch { /* gone */ }
      return;
    }
    try { sock.send(JSON.stringify({ v: 1, kind: "ping", id: 0, t: performance.now() })); } catch { /* closing */ }
  }, PING_EVERY);
}

// Back from the background (an iPad screen waking): timers may not have run while hidden, so the last answer
// looks old. Give the link a fresh deadline and ping straight away, telling the relay to re-learn the clock
// offset (a sleeping iPad's clock may have paused) before any tap is measured against it.
function wakeProbe() {
  if (!ws || ws.readyState !== 1) return;
  lastPong = performance.now();
  try { ws.send(JSON.stringify({ v: 1, kind: "ping", id: 0, t: performance.now(), resume: true })); } catch { /* closing */ }
}
if (typeof window !== "undefined") window.addEventListener("pageshow", wakeProbe);

export function connect(onStatus) {
  if (onStatus) statusCb = onStatus;
  clearTimeout(reconnectTimer);
  if (ws && ws.readyState <= 1) return;
  const session = getSession();
  if (!session) return statusCb("login");
  statusCb("connecting");
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    let info;
    try { info = authInfo(); } catch { info = undefined; }
    ws.send(JSON.stringify({ v: 1, kind: "auth", role: "deck", session, info, t: performance.now() }));
  };
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.kind === "pong") { lastPong = performance.now(); return; }
    if (m.kind === "auth") {
      if (!m.ok) { clearSession(); statusCb("login", m.error); return; }
      backoff = 500;
      statusCb("online");
      startHeartbeat(ws);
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
    clearInterval(heartbeat);
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(Object.assign(new Error("Connection lost before Foundry answered. Check Foundry: it may have happened."), { code: "CONNECTION_LOST" })); } // sent: outcome unknown
    pending.clear();
    ws = null;
    if (ev.code === 4003 && !getSession()) return; // login screen already shown
    statusCb("offline");
    reconnectTimer = setTimeout(() => connect(), backoff);
    backoff = Math.min(backoff * 2, 8000);
  };
}

/**
 * Actions the relay gives a longer budget (relay/src/hub.js LONG_ACTIONS). We wait 2 s more than the
 * relay so its TIMEOUT (a clearer message) arrives before ours.
 */
export const LONG_ACTIONS = { "damage.prepare": 30_000, "sequence.run": 70_000, "setup.inspect": 15_000, "party.rest": 30_000, "encounter.search": 20_000, "encounter.place": 30_000 };
const timeoutFor = (action) => (Object.hasOwn(LONG_ACTIONS, action) ? LONG_ACTIONS[action] + 2000 : 10_000);

/** Called after every request with (action, params, { ok, ms, code, message }): the activity log listens. */
const settledListeners = new Set();
export function onRequestSettled(fn) { settledListeners.add(fn); return () => settledListeners.delete(fn); }
const settled = (action, params, info) => { for (const fn of settledListeners) { try { fn(action, params, info); } catch { /* never break a request */ } } };

/** Send an action; resolves with `data` or rejects with Error{code}. */
export function request(action, params = {}, opts = {}) {
  const t0 = performance.now();
  return rawRequest(action, params, opts).then(
    (data) => { settled(action, params, { ok: true, ms: Math.round(performance.now() - t0) }); return data; },
    (e) => { settled(action, params, { ok: false, ms: Math.round(performance.now() - t0), code: e.code, message: e.message }); throw e; },
  );
}
function rawRequest(action, params = {}, { timeout = timeoutFor(action) } = {}) {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== 1) return reject(Object.assign(new Error("Not connected"), { code: "DISCONNECTED" }));
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Object.assign(new Error("Timed out"), { code: "TIMEOUT" })); }, timeout);
    pending.set(id, { resolve, reject, timer });
    // sentAt (this page's monotonic clock) + ttl: the relay drops a tap that took longer than we wait for it.
    ws.send(JSON.stringify({ v: 1, kind: "req", id, action, params, sentAt: performance.now(), ttl: timeout }));
  });
}

// iPad Safari suspends sockets when the screen sleeps; reconnect immediately on wake.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (!ws || ws.readyState > 1) { backoff = 500; connect(); } else wakeProbe();
});
