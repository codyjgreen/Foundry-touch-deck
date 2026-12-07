// Message router between ONE Foundry bridge (the active GM client) and N deck clients.
//
// Envelope: { v:1, kind:"auth"|"req"|"res"|"evt"|"ping"|"pong", id?, ts, ... }
//   deck   -> relay : auth{session} | req{id, action, params}
//   relay  -> bridge: req{id: "<clientId>:<reqId>", action, params, from}
//   bridge -> relay : res{id, ok, data|error} | evt{topic, data}
//   relay  -> deck  : res{id: "<reqId>", ...} | evt{topic, data}
// Actions handled by the relay itself (never forwarded): "deck.get", "deck.save", "deck.worlds", "deck.peek", "relay.info", "relay.log",
// and the named-connection ones ("relay.clients", "relay.clientState", "relay.clientSet", "relay.clientIdentify", "relay.clientSignOut").
import crypto from "node:crypto";
import fs from "node:fs";
import { redactAddresses } from "./redact.js";

/** The release this relay came from: module/module.json sits next to relay/ in the repo and the portable zip. */
export const RELAY_VERSION = (() => {
  for (const rel of ["../../module/module.json", "../package.json"]) {
    try { return JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), "utf8")).version ?? null; } catch { /* next */ }
  }
  return null;
})();

export const PROTOCOL_VERSION = 1;
/**
 * Actions that legitimately take longer than the base request timeout (ms). Mirrored in
 * web/src/net/socket.js, which waits 2 s longer so the relay's TIMEOUT arrives first.
 */
export const LONG_ACTIONS = { "damage.prepare": 30_000, "sequence.run": 70_000, "setup.inspect": 15_000, "party.rest": 30_000, "encounter.search": 20_000, "encounter.place": 30_000 };
/** Foundry actions only the GM screen may run once one is set (see Status → Screens). */
export const GM_ONLY_ACTIONS = new Set(["effect.remove", "encounter.place", "session.reset", "sketch.clear", "sketch.walls", "sketch.room", "sketch.door", "sketch.trap", "trap.sighting", "trap.apply"]);
/** Friendly text for deck.save failures (the code stays machine-readable). */
const DECK_SAVE_MESSAGES = {
  CONFLICT: "Deck was changed on another device — reloaded.",
  WORLD_CHANGED: "Foundry switched worlds, so this deck now shows that world's layout. Your change wasn't saved.",
  TOO_LARGE: "This layout is too big to save, so remove some image keys or pages.",
  INVALID_DECKS: "That layout isn't valid, so it wasn't saved.",
  SAVE_FAILED: "The relay couldn't write the deck to disk. Check there's free space, then try again.",
};
const now = () => Date.now();

/**
 * How long a deck message was on the way. Decks stamp messages with their own monotonic clock (t / sentAt,
 * performance.now()), which shares no zero with ours, so we keep the smallest (relay time - deck time) seen on
 * this connection as "no delay" and measure each message against it. Pure apart from client.minLag.
 */
// Our side uses a monotonic clock too, so a wall-clock change on this computer can't age every tap at once.
// "No delay" is the smallest offset over the deck's last few pings (one every 3 s), not over the whole
// connection: if either clock jumps (an iPad's paused while asleep), it re-learns within ~30 s, and at once when
// the deck says it just woke up (ping with resume).
const mono = () => performance.now();
const LAG_WINDOW = 10;
export const lagSample = (t) => (typeof t === "number" && Number.isFinite(t) ? mono() - t : Infinity);
export function noteLag(client, t, reset = false) {
  const sample = lagSample(t);
  if (!Number.isFinite(sample)) return;
  if (reset || !Array.isArray(client.lags)) client.lags = [];
  client.lags.push(sample);
  if (client.lags.length > LAG_WINDOW) client.lags.shift();
  client.minLag = Math.min(...client.lags);
}
export function tapAge(client, msg) {
  if (typeof msg.sentAt !== "number" || !Number.isFinite(msg.sentAt) || typeof msg.ttl !== "number" || !(msg.ttl > 0)) return null;
  const sample = mono() - msg.sentAt;
  if (!(sample >= client.minLag)) { noteLag(client, msg.sentAt); return 0; }
  return sample - client.minLag;
}
// Resource limits, so one busy or misbehaving screen can't hog the relay mid-session.
export const LIMITS = {
  socketsPerIp: 24,           // an iPad with a few tabs is ~4; this only stops floods
  deckMessageBytes: 700_000,  // deck.save is capped at 512 KB; Foundry (the bridge) may send up to 2 MB
  reqWindowMs: 2000, reqPerWindow: 60, // per screen; a fast GM taps maybe 5 a second
  pendingPerClient: 40, pendingTotal: 400,
  slowPeerBytes: 8_000_000,   // a screen this far behind on updates is dropped; it reconnects and resyncs
};
const str = (v, n = 80) => (v == null ? null : String(v).slice(0, n));
/** Browser Origin header, e.g. "https://mygame.forge-vtt.com"; null for non-browser clients. */
const originOf = (req) => { const o = req.headers.origin; return typeof o === "string" && /^https?:\/\/[^/\s]+$/i.test(o) ? o.toLowerCase() : null; };
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ts: now(), ...msg })); };

export function createHub({ auth, decks, requestTimeoutMs = 8000, isBridgeAddrOk, isDeckAddrOk, pairingEnabled = true, log = console, limits: limitOverrides = {} }) {
  const L = { ...LIMITS, ...limitOverrides };
  let bridge = null; // { ws, info }
  const decksClients = new Map(); // clientId -> { id, ws, device, name, ip, since, view }
  const pending = new Map(); // relayReqId -> { clientId, reqId, timer }
  const pairRequests = new Map(); // pairId -> { ws, info, ip }
  // One layout per Foundry world (decks.js): the one Foundry last connected from, until it connects again.
  let deckWorld = decks.current?.()?.world ?? null;
  let deckDoc = decks.load(deckWorld, { title: decks.current?.()?.title });
  // Recent relay events for the deck's debug report (relay.log): connections, pairing, timeouts. No secrets.
  const events = [];
  const note = (text) => { events.push({ at: now(), text: String(text).slice(0, 240) }); if (events.length > 200) events.splice(0, events.length - 200); };

  // Screens whose sign-in has been revoked or has expired get nothing more, even before their socket closes.
  const live = (c) => !c.revoked && (auth.stillValid ? auth.stillValid(c.session, c.exp) : true);
  const broadcast = (msg) => {
    const json = JSON.stringify({ v: PROTOCOL_VERSION, ts: now(), ...msg }); // serialised once for every screen
    for (const c of decksClients.values()) {
      if (!live(c) || c.ws.readyState !== 1) continue;
      if (c.ws.bufferedAmount > L.slowPeerBytes) { note(`dropped slow screen ${c.name ?? c.device ?? c.id} (too far behind)`); c.ws.terminate(); continue; }
      c.ws.send(json);
    }
  };
  const ipSockets = new Map(); // ip -> open socket count
  // Sweep once a minute: a screen left connected past its session's expiry (or signed out elsewhere) is closed.
  const sweep = setInterval(() => {
    for (const c of decksClients.values()) if (!live(c)) { cutOff(c); send(c.ws, { kind: "evt", topic: "client.signout", data: { by: null } }); c.ws.close(4003, "session ended"); }
  }, 60_000);
  sweep.unref?.();
  const bridgeStatus = () => ({
    online: !!bridge,
    world: bridge?.info?.world ?? null,
    user: bridge?.info?.user ?? null,
    system: bridge?.info?.system ?? null,
    foundry: bridge?.info?.foundry ?? null,
    module: bridge?.info?.module ?? null,
  });

  // `origin` is the browser-set Origin header (a web page cannot fake it); user/world are self-reported.
  const pairList = () => [...pairRequests].map(([pairId, r]) => ({ pairId, origin: r.origin, user: str(r.info.user), world: str(r.info.world), system: str(r.info.system) }));

  // Named connections (Premium): every open deck screen with the name it goes by and what it's showing.
  const VIEW_KEYS = ["tab", "page", "pageName", "profile", "profileName", "look"];
  const cleanView = (v) => Object.fromEntries(VIEW_KEYS.filter((k) => v?.[k] != null).map((k) => [k, str(v[k], 60)]));
  const cleanName = (n) => { const t = typeof n === "string" ? n.replace(/\s+/g, " ").trim().slice(0, 40) : ""; return t || null; };
  // No IP addresses in the list: any signed-in screen can see it. (The relay log still has them.)
  // The GM role belongs to one tab: its sign-in plus a per-tab key, since tabs in one browser share a sign-in.
  const gmId = (c) => (c?.session ? `${c.session}|${c.key ?? ""}` : null);
  const isGm = (c) => !!gmId(c) && gmId(c) === auth.gmScreen?.();
  const clientList = () => [...decksClients.values()].map((c) => ({ id: c.id, name: c.name ?? c.device ?? "Screen", kind: c.device ?? null, since: c.since, view: c.view ?? {}, gm: isGm(c) }));
  const NOT_GM = "Only the GM screen can change other screens. Make this the GM screen in Status → Screens first.";
  const clientsChanged = () => broadcast({ kind: "evt", topic: "clients.updated", data: clientList() });
  const target = (client, id, clientId) => {
    const t = decksClients.get(clientId);
    // A screen whose sign-in has ended counts as gone: nothing more is sent to it.
    if (!t || !live(t)) { replyError(client.ws, id, "NOT_FOUND", "That screen has disconnected"); return null; }
    return t;
  };

  function replyError(ws, id, code, message) {
    send(ws, { kind: "res", id, ok: false, error: { code, message: message ?? code } });
  }

  function handleRelayAction(client, msg) {
    const { id, action } = msg;
    const params = msg.params && typeof msg.params === "object" && !Array.isArray(msg.params) ? msg.params : {};
    switch (action) {
      case "relay.pairList":
        return send(client.ws, { kind: "res", id, ok: true, data: pairList() });
      case "relay.pairAnswer": {
        const req = pairRequests.get(params.pairId);
        if (!req) return replyError(client.ws, id, "NOT_FOUND", "That pairing request has expired");
        // Approving hands over the bridge secret: once a GM screen is claimed, only it may say yes.
        if (params.allow && auth.gmScreen?.() && !isGm(client)) return replyError(client.ws, id, "NOT_GM", "Only the GM screen can approve Foundry. Approve it there, or deny it here.");
        pairRequests.delete(params.pairId);
        if (params.allow) {
          send(req.ws, { kind: "pair", ok: true, secret: auth.bridgeSecret() });
          log.info?.(`[hub] pairing approved from ${client.name ?? client.device} for ${req.origin ?? "non-browser client"}`);
        } else {
          send(req.ws, { kind: "pair", ok: false });
          req.ws.close(4003, "pairing denied");
        }
        broadcast({ kind: "evt", topic: "pair.updated", data: pairList() });
        return send(client.ws, { kind: "res", id, ok: true, data: { allowed: !!params.allow } });
      }
      case "relay.log":
        return send(client.ws, { kind: "res", id, ok: true, data: { events: events.slice(-150).map((e) => ({ ...e, text: redactAddresses(e.text) })), version: RELAY_VERSION, uptimeSec: Math.round(process.uptime()), node: process.version, platform: process.platform } });
      case "relay.info":
        return send(client.ws, { kind: "res", id, ok: true, data: { bridge: bridgeStatus(), decks: decksClients.size, version: RELAY_VERSION, protocol: PROTOCOL_VERSION } });
      case "relay.clients":
        return send(client.ws, { kind: "res", id, ok: true, data: { self: client.id, clients: clientList() } });
      case "relay.clientState": {
        // An empty name clears it, so the list falls back to the device kind.
        if (params.name !== undefined) client.name = cleanName(params.name);
        if (params.view) client.view = cleanView(params.view);
        send(client.ws, { kind: "res", id, ok: true, data: { self: client.id } });
        return clientsChanged();
      }
      case "relay.claimGm": {
        const r = auth.confirmPin?.(params.pin, client.ip) ?? { ok: false, error: "UNSUPPORTED" };
        if (!r.ok) return replyError(client.ws, id, r.error, r.error === "THROTTLED" ? `Too many wrong PINs. Try again in ${r.retryAfter} s.` : "That PIN isn't right.");
        auth.setGmScreen(gmId(client));
        note(`GM screen is now ${client.name ?? client.device ?? client.id}`);
        send(client.ws, { kind: "res", id, ok: true, data: {} });
        return clientsChanged();
      }
      case "relay.clientSet": {
        const t = target(client, id, params.clientId);
        if (!t) return;
        if (t !== client && !isGm(client)) return replyError(client.ws, id, "NOT_GM", NOT_GM);
        const change = {};
        if (params.name !== undefined) { const n = cleanName(params.name); if (!n) return replyError(client.ws, id, "BAD_NAME", "Give the screen a name"); t.name = n; change.name = n; }
        if (params.profile !== undefined) change.profile = params.profile ? str(params.profile, 40) : null;
        send(t.ws, { kind: "evt", topic: "client.set", data: { ...change, by: client.name ?? client.device ?? null } });
        note(`screen ${t.name ?? t.device ?? t.id} changed from ${client.name ?? client.device ?? "another screen"}: ${Object.keys(change).join(", ")}`);
        send(client.ws, { kind: "res", id, ok: true, data: {} });
        return clientsChanged();
      }
      case "relay.clientIdentify": {
        const t = target(client, id, params.clientId);
        if (!t) return;
        // The name shows for 4 s; at most one flash every 10 s per target, so no screen can keep another covered.
        if (now() - (t.identifiedAt ?? 0) < 10_000) return replyError(client.ws, id, "TOO_SOON", "That screen is already showing its name. Try again in a few seconds.");
        t.identifiedAt = now();
        send(t.ws, { kind: "evt", topic: "client.identify", data: { name: t.name ?? t.device ?? "This screen" } });
        return send(client.ws, { kind: "res", id, ok: true, data: {} });
      }
      case "relay.signOutSelf": {
        // This screen signs itself out for good: the session is revoked, so a copy of it can't sign back in.
        // Tabs sharing the sign-in go too.
        const same = [...decksClients.values()].filter((c) => c === client || (client.session && c.session === client.session));
        auth.revoke?.(client.session, client.exp);
        for (const c of same) cutOff(c); // no more commands or state, even during the close delay
        note(`screen ${client.name ?? client.device ?? client.id} signed itself out`);
        send(client.ws, { kind: "res", id, ok: true, data: {} });
        for (const c of same) if (c !== client) send(c.ws, { kind: "evt", topic: "client.signout", data: { by: client.name ?? client.device ?? null } });
        setTimeout(() => { for (const c of same) c.ws.close(4003, "signed out"); }, 300).unref?.();
        return;
      }
      case "relay.clientSignOut": {
        const t = target(client, id, params.clientId);
        if (!t) return;
        if (t.id === client.id) return replyError(client.ws, id, "SELF", "Use “Sign out this screen” in Status instead");
        if (!isGm(client)) return replyError(client.ws, id, "NOT_GM", NOT_GM);
        if (t.session && t.session === client.session) return replyError(client.ws, id, "SAME_LOGIN", "That tab shares this screen's sign-in, so signing it out would sign you out too. Close the tab instead.");
        // Every tab sharing that sign-in goes (they share one token), but never the screen asking.
        const sameLogin = [...decksClients.values()].filter((c) => c === t || (t.session && c.session === t.session && c !== client));
        for (const c of sameLogin) send(c.ws, { kind: "evt", topic: "client.signout", data: { by: client.name ?? client.device ?? null } });
        note(`screen ${t.name ?? t.device ?? t.id} signed out from ${client.name ?? client.device ?? "another screen"}${sameLogin.length > 1 ? ` (+${sameLogin.length - 1} tab${sameLogin.length > 2 ? "s" : ""} on the same sign-in)` : ""}`);
        // Revoke the token too, or a sleeping tab would simply sign back in when it reconnects.
        auth.revoke?.(t.session, t.exp);
        for (const c of sameLogin) cutOff(c);
        setTimeout(() => { for (const c of sameLogin) c.ws.close(4003, "signed out"); }, 300).unref?.();
        return send(client.ws, { kind: "res", id, ok: true, data: {} });
      }
      case "deck.get":
        return send(client.ws, { kind: "res", id, ok: true, data: deckDoc });
      case "deck.worlds":
        // Other worlds' layouts, to start this one from a copy.
        return send(client.ws, { kind: "res", id, ok: true, data: { current: deckWorld, worlds: (decks.list?.() ?? []).filter((w) => w.world !== deckWorld) } });
      case "deck.peek": {
        const doc = typeof params.world === "string" && params.world !== deckWorld ? decks.peek?.(params.world) : null;
        if (!doc) return replyError(client.ws, id, "NOT_FOUND", "That world has no saved layout.");
        return send(client.ws, { kind: "res", id, ok: true, data: doc });
      }
      case "deck.save":
        try {
          // A screen still showing the previous world's layout must never save it over this world's.
          if ((params.doc?.world ?? null) !== (deckDoc.world ?? null)) throw new Error("WORLD_CHANGED");
          deckDoc = decks.save(params.doc, deckDoc.rev, deckWorld, deckDoc.worldTitle ?? null);
          send(client.ws, { kind: "res", id, ok: true, data: deckDoc });
          for (const [cid, c] of decksClients) if (cid !== client.id && live(c)) send(c.ws, { kind: "evt", topic: "deck.updated", data: deckDoc });
        } catch (e) {
          // Known problems keep their code; anything else (a disk error) gets a stable code, never raw file paths.
          const code = Object.hasOwn(DECK_SAVE_MESSAGES, e.message) ? e.message : "SAVE_FAILED";
          if (code === "SAVE_FAILED") { note("deck save failed (disk error; details in the relay console)"); log.warn?.(`[hub] deck save failed: ${e.message}`); }
          replyError(client.ws, id, code, DECK_SAVE_MESSAGES[code]);
        }
        return;
      default:
        return replyError(client.ws, id, "UNKNOWN_ACTION");
    }
  }

  /**
   * The one place a forwarded request leaves the pending list (answer, timeout, Foundry or screen gone),
   * so its screen's count of waiting requests always goes back down. Returns the entry, or null.
   */
  function takePending(rid) {
    const p = pending.get(rid);
    if (!p) return null;
    pending.delete(rid);
    clearTimeout(p.timer);
    const c = decksClients.get(p.clientId);
    if (c) c.pendingCount = Math.max(0, (c.pendingCount ?? 1) - 1);
    return { ...p, client: c ?? null };
  }

  /** A screen whose sign-in ended: flagged at once (no more state or commands) and its waiting requests dropped. */
  function cutOff(c) {
    c.revoked = true;
    for (const [rid, p] of [...pending]) if (p.clientId === c.id) takePending(rid);
  }

  function forwardToBridge(client, msg) {
    if (!bridge) return replyError(client.ws, msg.id, "BRIDGE_OFFLINE", "Foundry is not connected (is the GM logged in with the module enabled?)");
    if (pending.size >= L.pendingTotal || client.pendingCount >= L.pendingPerClient) {
      return replyError(client.ws, msg.id, "BUSY", "Foundry is still working through earlier requests. Try again in a moment.");
    }
    const relayId = `${client.id}:${msg.id}`;
    if (pending.has(relayId)) return replyError(client.ws, msg.id, "BAD_REQUEST", "That request id is already in use.");
    const timer = setTimeout(() => {
      if (takePending(relayId)) { note(`timeout: ${msg.action} (from ${client.device ?? "deck"})`); replyError(client.ws, msg.id, "TIMEOUT", "Foundry did not answer in time"); }
    }, Object.hasOwn(LONG_ACTIONS, msg.action) ? Math.max(LONG_ACTIONS[msg.action], requestTimeoutMs) : requestTimeoutMs);
    pending.set(relayId, { clientId: client.id, reqId: msg.id, timer });
    client.pendingCount = (client.pendingCount ?? 0) + 1;
    send(bridge.ws, { kind: "req", id: relayId, action: msg.action, params: msg.params && typeof msg.params === "object" && !Array.isArray(msg.params) ? msg.params : {}, from: client.name ?? client.device });
  }

  function onBridgeMessage(msg) {
    if (msg.kind === "res") {
      const p = takePending(msg.id);
      if (!p) return;
      const c = p.client;
      if (c && live(c)) send(c.ws, { kind: "res", id: p.reqId, ok: !!msg.ok, data: msg.data, error: msg.error });
    } else if (msg.kind === "evt" && typeof msg.topic === "string") {
      broadcast({ kind: "evt", topic: msg.topic, data: msg.data });
    }
  }

  function attachBridge(ws, info) {
    if (bridge && bridge.ws !== ws) {
      log.info?.(`[hub] replacing previous bridge (${bridge.info?.user ?? "?"})`);
      send(bridge.ws, { kind: "evt", topic: "bridge.replaced", data: {} });
      bridge.ws.close(4000, "replaced");
    }
    bridge = { ws, info };
    useWorld(info);
    log.info?.(`[hub] bridge online: ${info.user} @ ${info.world} (${info.system})`);
    note(`Foundry connected: ${info.user ?? "?"} @ ${info.world ?? "?"} (${info.system ?? "?"}, Foundry ${info.foundry ?? "?"}, module ${info.module ?? "?"}, from ${info.origin ?? "?"})`);
    broadcast({ kind: "evt", topic: "bridge.status", data: bridgeStatus() });
  }

  /** Foundry connected from a world: show that world's layout on every screen (each world has its own). */
  function useWorld(info) {
    const title = str(info?.world);
    const key = str(info?.worldId) ?? title; // older modules only send the title
    if (!key || key === deckWorld) return;
    try {
      deckDoc = decks.load(key, { title, aliases: [title] });
      deckWorld = key;
      decks.setCurrent?.(key, title);
      note(`Deck layout switched to ${title ?? key}`);
      broadcast({ kind: "evt", topic: "deck.updated", data: deckDoc });
    } catch (e) {
      log.warn?.(`[hub] couldn't load the layout for ${key}: ${e.message}`);
      note("couldn't load this world's deck layout (details in the relay console)");
    }
  }

  function detachBridge(ws) {
    if (bridge?.ws !== ws) return;
    bridge = null;
    log.info?.("[hub] bridge offline");
    note(`Foundry disconnected${pending.size ? ` (${pending.size} request(s) cut off)` : ""}`);
    for (const rid of [...pending.keys()]) {
      const p = takePending(rid);
      // Already handed to Foundry: it may have happened, so the deck must not resend it blindly.
      if (p?.client && live(p.client)) replyError(p.client.ws, p.reqId, "BRIDGE_LOST", "Foundry disconnected before answering. Check Foundry: it may have happened.");
    }
    broadcast({ kind: "evt", topic: "bridge.status", data: bridgeStatus() });
  }

  /** Called for every new WebSocket. The first message must be `auth` within 5s. */
  function onConnection(ws, req) {
    const ip = req.socket.remoteAddress;
    const origin = originOf(req);
    let role = null;
    let client = null;
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });
    const authTimer = setTimeout(() => { if (!role) ws.close(4001, "auth timeout"); }, 5000);
    const open = (ipSockets.get(ip) ?? 0) + 1;
    ipSockets.set(ip, open);
    if (open > L.socketsPerIp) { note(`refused: too many connections from one address (${ip})`); ws.close(4029, "too many connections"); }
    let windowStart = now(), windowCount = 0;

    // One bad message must never take the relay (and every screen) down: errors become a reply and a log line.
    ws.on("message", (raw) => {
      try { onMessage(raw); }
      catch (e) {
        note(`message failed: ${e?.message ?? e}`);
        try { const m = JSON.parse(raw); if (m?.kind === "req" && m.id != null) replyError(ws, m.id, "BAD_REQUEST", "That request could not be handled."); } catch { /* not JSON */ }
      }
    });
    function onMessage(raw) {
      if (raw.length > 2_000_000) return ws.close(1009, "too large");
      if (role === "deck" && raw.length > L.deckMessageBytes) return ws.close(1009, "too large");
      if (role === "deck") {
        const t = now();
        if (t - windowStart > L.reqWindowMs) { windowStart = t; windowCount = 0; }
        if (++windowCount > L.reqPerWindow) {
          try { const m = JSON.parse(raw); if (m?.kind === "req" && m.id != null) replyError(ws, m.id, "RATE_LIMITED", "Too many taps at once. Wait a second and try again."); } catch { /* not JSON */ }
          return;
        }
      }
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== "object") return;
      if (msg.kind === "ping") {
        if (client && typeof msg.t === "number") noteLag(client, msg.t, msg.resume === true);
        return send(ws, { kind: "pong", id: msg.id });
      }

      if (!role) {
        if (msg.kind !== "auth") return ws.close(4001, "auth required");
        if (msg.role === "bridge") {
          if (!isBridgeAddrOk(ip)) { note(`Foundry refused: not on this computer (${ip})`); send(ws, { kind: "auth", ok: false, error: "BRIDGE_NOT_LOCAL" }); return ws.close(4003, "bridge must be local"); }
          if (msg.pair) {
            // No secret yet: park the socket until someone approves it on a (PIN-authenticated) deck.
            // The deck shows the requesting page's real Origin so a hostile tab can't pose as Foundry.
            if (!pairingEnabled) { send(ws, { kind: "auth", ok: false, error: "PAIRING_DISABLED" }); return ws.close(4003, "pairing disabled"); }
            clearTimeout(authTimer);
            if (pairRequests.size >= 3) return ws.close(4029, "too many pairing requests");
            for (const r of pairRequests.values()) if (r.origin === origin) return ws.close(4029, "pairing already pending for this origin");
            const pairId = crypto.randomUUID().slice(0, 8);
            pairRequests.set(pairId, { ws, info: msg.info ?? {}, ip, origin });
            role = "pairing";
            ws.once("close", () => { if (pairRequests.delete(pairId)) broadcast({ kind: "evt", topic: "pair.updated", data: pairList() }); });
            setTimeout(() => { if (pairRequests.has(pairId)) ws.close(4008, "pairing timed out"); }, 10 * 60_000).unref?.();
            send(ws, { kind: "auth", ok: false, pending: true, pairId });
            note(`pairing request from ${origin ?? "a non-browser client"}`);
            log.info?.(`[hub] pairing request from ${origin ?? "a non-browser client"} (${str(msg.info?.user) ?? "?"} @ ${str(msg.info?.world) ?? "?"}) — approve it on the deck only if that's your Foundry`);
            broadcast({ kind: "evt", topic: "pair.updated", data: pairList() });
            return;
          }
          if (!auth.verifyBridge(msg.secret)) { note(`Foundry refused: wrong bridge secret (from ${origin ?? ip})`); send(ws, { kind: "auth", ok: false, error: "BAD_SECRET" }); return ws.close(4003, "bad secret"); }
          role = "bridge";
          clearTimeout(authTimer);
          send(ws, { kind: "auth", ok: true, role, protocol: PROTOCOL_VERSION });
          attachBridge(ws, { ...(msg.info ?? {}), origin: origin ?? null });
          return;
        }
        if (msg.role === "deck") {
          if (!isDeckAddrOk(ip)) { send(ws, { kind: "auth", ok: false, error: "NOT_LAN" }); return ws.close(4003, "lan only"); }
          const s = auth.verifySession(msg.session);
          if (!s) { note(`deck refused: signed out or expired session (${ip})`); send(ws, { kind: "auth", ok: false, error: "BAD_SESSION" }); return ws.close(4003, "bad session"); }
          role = "deck";
          clearTimeout(authTimer);
          client = { id: crypto.randomUUID().slice(0, 8), ws, device: s.device, session: s.id, exp: s.exp, key: typeof msg.info?.key === "string" ? msg.info.key.slice(0, 40) : null, ip, since: now(), name: cleanName(msg.info?.name), view: cleanView(msg.info?.view), minLag: Infinity };
          noteLag(client, msg.t);
          decksClients.set(client.id, client);
          note(`deck connected: ${client.name ?? s.device ?? "device"} (${decksClients.size} open)`);
          send(ws, { kind: "auth", ok: true, role, protocol: PROTOCOL_VERSION, bridge: bridgeStatus(), deck: deckDoc, pairs: pairList(), clientId: client.id, clients: clientList() });
          clientsChanged();
          return;
        }
        return ws.close(4001, "unknown role");
      }

      if (role === "bridge") return onBridgeMessage(msg);
      if (role === "deck" && msg.kind === "req" && typeof msg.action === "string" && msg.id != null) {
        // Checked on every command, not just at sign-in: an expired or signed-out screen can't keep acting.
        if (!live(client)) {
          cutOff(client);
          replyError(ws, msg.id, "SIGNED_OUT", "This screen's sign-in has ended. Sign in again with the PIN.");
          return ws.close(4003, "session ended");
        }
        // A tap held up on the network (a stalled Wi-Fi) arrives after the deck already said "timed out": doing it
        // now would surprise the GM (a late Next turn or damage). Drop it instead.
        const age = tapAge(client, msg);
        if (age != null && age > msg.ttl - 500) {
          note(`dropped a late ${String(msg.action).slice(0, 40)} from ${client.name ?? "a deck"} (${Math.round(age / 1000)} s on the way)`);
          return replyError(ws, msg.id, "EXPIRED", "That tap arrived too late and was not done.");
        }
        if (/^(deck|relay)\./.test(msg.action)) return handleRelayAction(client, msg);
        // Once a GM screen is set, only it can delete effects, import monsters or clear the session recap.
        if (GM_ONLY_ACTIONS.has(msg.action) && auth.gmScreen?.() && !isGm(client)) {
          return replyError(ws, msg.id, "NOT_GM", "Only the GM screen can do that. Use the GM screen, or make this one the GM screen in Status → Screens.");
        }
        return forwardToBridge(client, msg);
      }
    }

    ws.on("close", () => {
      clearTimeout(authTimer);
      const left = (ipSockets.get(ip) ?? 1) - 1;
      if (left > 0) ipSockets.set(ip, left); else ipSockets.delete(ip);
      if (role === "bridge") detachBridge(ws);
      if (role === "deck" && client) {
        decksClients.delete(client.id);
        note(`deck disconnected: ${client.name ?? client.device ?? "device"} (${decksClients.size} open)`);
        clientsChanged();
        for (const [rid, p] of [...pending]) if (p.clientId === client.id) takePending(rid);
      }
    });
    ws.on("error", () => {});
  }

  return {
    onConnection,
    /** Image origins the thumbnail proxy may fetch: the Foundry server(s) the bridge reported. */
    allowedOrigins: () => new Set([bridge?.info?.origin].filter(Boolean)),
    status: () => ({ bridge: bridgeStatus(), decks: decksClients.size }),
    _internal: { pending },
  };
}
