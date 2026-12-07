// Which GM browser drives the deck. Only one browser may hold the relay connection and run the "once per world"
// jobs (timer and lair notices, the recap). Foundry's own "active GM" is simply the lowest user id online, so a
// co-GM (or the owner's second GM account) logging in used to switch the deck off silently. Instead, GM browsers
// with the module on tell each other whether they are paired with the relay, and the paired one wins.
//
// Every browser tab is its own candidate (two tabs of one GM must not both drive). Rank:
//   0 = paired and reaching the relay (or not tried yet), 1 = paired but the relay keeps refusing / can't be
//   reached from here (a stale secret or URL), 2 = enabled but not paired, null = deck off in this browser.
// Ties: lowest user id (like Foundry's own choice), then the tab that has been open longest (it keeps driving).
// Tabs say hello every few seconds; one that goes quiet (closed, crashed, asleep) stops counting.

import { MODULE_ID } from "./constants.js";
import { setting } from "./settings.js";

const SOCKET = `module.${MODULE_ID}`;
const SETTLE_MS = 1500; // how long a fresh browser listens for the others before deciding
const HELLO_MS = 10_000; // re-announce this often
const PEER_TTL_MS = 25_000; // a tab not heard from for this long is gone
const UNHEALTHY_MS = 20_000; // paired but not online for this long while driving: give way
const UNHEALTHY_RETRY_MS = 120_000; // then try again after this (the relay may be back)

const instance = { id: Math.random().toString(36).slice(2, 10), since: Date.now() };
const peers = new Map(); // instanceId -> { userId, rank, since, seen }
let settled = false;
let lastDriver;
let onChangeFn = () => {};
let unhealthyAt = 0; // when this browser was found unable to drive the relay (0 = fine)
let trying = 0; // since when this browser has been trying to reach the relay without success
let timers = [];

/** This browser's rank. Pure. */
export function rankOf({ enabled, secret, unhealthy = false }) {
  if (!enabled) return null;
  if (!secret) return 2;
  return unhealthy ? 1 : 0;
}

/** The winning candidate among [{ userId, rank, since?, instanceId? }], counting only GMs online. Pure. */
export function pickDriver(candidates, onlineGmIds) {
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const live = candidates.filter((c) => c.rank != null && onlineGmIds.has(c.userId));
  live.sort((a, b) => a.rank - b.rank || cmp(a.userId, b.userId) || (a.since ?? 0) - (b.since ?? 0) || cmp(a.instanceId ?? "", b.instanceId ?? ""));
  return live[0] ?? null;
}

const isUnhealthy = () => !!unhealthyAt;
const myRank = () => (game.user?.isGM ? rankOf({ enabled: setting("enabled"), secret: setting("secret"), unhealthy: isUnhealthy() }) : null);
const onlineGmIds = () => new Set((game.users?.contents ?? [...(game.users ?? [])]).filter((u) => u.isGM && u.active).map((u) => u.id));

function candidates() {
  const now = Date.now();
  for (const [id, p] of peers) if (now - p.seen > PEER_TTL_MS) peers.delete(id);
  const out = [...peers].map(([instanceId, p]) => ({ instanceId, ...p }));
  if (game.user) out.push({ instanceId: instance.id, userId: game.user.id, rank: myRank(), since: instance.since });
  return out;
}

/** The user whose browser drives the deck, or null if nobody can. */
export function currentDriver() {
  return pickDriver(candidates(), onlineGmIds())?.userId ?? null;
}

/** True in exactly one GM browser tab: the one that should run the bridge and the once-per-world jobs. */
export function isDriver() {
  return !!game.user?.isGM && settled && pickDriver(candidates(), onlineGmIds())?.instanceId === instance.id;
}

function announce(ask = false) {
  if (!game.user?.isGM || typeof game.socket?.emit !== "function") return;
  game.socket.emit(SOCKET, { type: "driverHello", from: game.user.id, instance: instance.id, since: instance.since, rank: myRank(), ask });
}

function changed() {
  const win = settled ? pickDriver(candidates(), onlineGmIds()) : undefined;
  const key = win === undefined ? undefined : win ? `${win.userId}:${win.instanceId}` : null;
  if (key !== lastDriver && settled && game.user?.isGM && myRank() != null) {
    // Say it on screen: a deck that stops for no visible reason is the worst case at the table.
    const mine = win?.instanceId === instance.id;
    if (win && !mine) {
      const name = game.users.get(win.userId)?.name;
      ui.notifications?.info(win.userId === game.user.id ? "Touch Deck runs from another tab of yours." : `Touch Deck runs from ${name}'s browser while they're online.`);
    } else if (mine && lastDriver) ui.notifications?.info("Touch Deck now runs from this browser.");
  }
  lastDriver = key;
  onChangeFn();
}

/**
 * The bridge in this browser reports its status ("online", "connecting", "pairing", "error", "idle"). A paired
 * browser that can't get online for a while (wrong secret, relay URL only reachable from another computer)
 * gives way to another GM's browser that can.
 */
let healthTimer = null;
function demote() {
  clearTimeout(healthTimer); healthTimer = null;
  if (unhealthyAt) return;
  unhealthyAt = Date.now();
  announce(); changed();
}
export function noteBridgeStatus(status) {
  if (status === "online" || status === "idle" || status === "pairing") { // pairing: waiting on a person, not failing
    trying = 0; clearTimeout(healthTimer); healthTimer = null;
    if (status === "online" && unhealthyAt) { unhealthyAt = 0; announce(); changed(); }
    return;
  }
  if (status === "error") return demote();
  // Still trying: a real timer, since a socket stuck connecting may not report again for a long time.
  if (!trying) trying = Date.now();
  if (!healthTimer && !unhealthyAt) {
    healthTimer = setTimeout(() => { healthTimer = null; if (trying) demote(); }, UNHEALTHY_MS);
    healthTimer.unref?.();
  }
}

/** The relay handed the bridge to another browser: ask everyone again, then whoever wins (re)connects. */
export function bridgeReplaced() {
  announce(true);
  setTimeout(changed, SETTLE_MS);
}

/** Start listening. onChange runs whenever the driver may have changed (call isDriver() inside it). */
export function registerDriver(onChange) {
  onChangeFn = onChange ?? onChangeFn;
  if (typeof game.socket?.on === "function") {
    game.socket.on(SOCKET, (msg) => {
      if (msg?.type !== "driverHello" || !msg.from || !msg.instance || msg.instance === instance.id) return;
      if (!game.users.get(msg.from)?.isGM) return;
      const rank = [0, 1, 2].includes(msg.rank) ? msg.rank : null;
      const prev = peers.get(msg.instance);
      peers.set(msg.instance, { userId: msg.from, rank, since: Number(msg.since) || Date.now(), seen: Date.now() });
      if (msg.ask) announce(false);
      if (!prev || prev.rank !== rank) changed();
    });
  }
  Hooks.on("userConnected", (user, connected) => {
    if (!connected) for (const [id, p] of peers) if (p.userId === user.id) peers.delete(id);
    changed();
  });
  announce(true);
  // Keep saying hello; and drop tabs that went quiet (closed without a disconnect, laptop asleep).
  const hello = setInterval(() => {
    announce(false);
    const before = peers.size;
    candidates();
    if (peers.size !== before) changed();
    // A browser that gave way retries after a while (the relay may be reachable again), but never by pushing
    // aside a browser that is driving fine: only when no healthy paired one is around.
    if (unhealthyAt && Date.now() - unhealthyAt >= UNHEALTHY_RETRY_MS) {
      if ([...peers.values()].some((p) => p.rank === 0)) unhealthyAt = Date.now();
      else { unhealthyAt = 0; trying = 0; announce(); changed(); }
    }
  }, HELLO_MS);
  hello.unref?.(); // Node (tests): don't keep the process alive
  timers.push(hello);
  // Give the other GM browsers (another GM, or another tab of this one) a moment to answer before deciding.
  if (typeof game.socket?.emit !== "function") { settled = true; changed(); }
  else setTimeout(() => { settled = true; changed(); }, SETTLE_MS);
}

/** Settings changed in this browser (enabled / paired): start fresh, tell the others and re-decide. */
export function driverSettingsChanged() {
  unhealthyAt = 0; trying = 0;
  announce(false);
  changed();
}

/** Tests only. */
export function _resetDriver() {
  peers.clear(); settled = false; lastDriver = undefined; onChangeFn = () => {}; unhealthyAt = 0; trying = 0;
  clearTimeout(healthTimer); healthTimer = null;
  for (const t of timers) clearInterval(t);
  timers = [];
}
export function _settleNow() { settled = true; }
export const _instance = instance;
