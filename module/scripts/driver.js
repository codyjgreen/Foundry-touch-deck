// Which GM browser drives the deck. Only one browser may hold the relay connection and run the "once per world"
// jobs (timer and lair notices, the recap). Foundry's own "active GM" is simply the lowest user id online, so a
// co-GM (or the owner's second GM account) logging in used to switch the deck off silently. Instead, GM browsers
// with the module on tell each other whether they are paired with the relay, and the paired one wins.
//
// Rank: 0 = paired (has a bridge secret), 1 = enabled but not paired yet, null = deck off in this browser.
// Ties go to the lowest user id, like Foundry's own choice.

import { MODULE_ID } from "./constants.js";
import { setting } from "./settings.js";

const SOCKET = `module.${MODULE_ID}`;
const SETTLE_MS = 1500; // how long a fresh browser listens for the others before deciding

const peers = new Map(); // userId -> rank (other GM browsers)
let settled = false;
let lastDriver;
let onChangeFn = () => {};

/** This browser's rank from its settings. Pure. */
export function rankOf({ enabled, secret }) {
  if (!enabled) return null;
  return secret ? 0 : 1;
}

/** The driving user id among candidates [{ userId, rank }], counting only GMs who are online. Pure. */
export function pickDriver(candidates, onlineGmIds) {
  const live = candidates.filter((c) => c.rank != null && onlineGmIds.has(c.userId));
  live.sort((a, b) => a.rank - b.rank || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  return live[0]?.userId ?? null;
}

const myRank = () => (game.user?.isGM ? rankOf({ enabled: setting("enabled"), secret: setting("secret") }) : null);
const onlineGmIds = () => new Set((game.users?.contents ?? [...(game.users ?? [])]).filter((u) => u.isGM && u.active).map((u) => u.id));

/** The user whose browser drives the deck, or null if nobody can. */
export function currentDriver() {
  const cands = [...peers].map(([userId, rank]) => ({ userId, rank }));
  if (game.user) cands.push({ userId: game.user.id, rank: myRank() });
  return pickDriver(cands, onlineGmIds());
}

/** True in exactly one GM browser: the one that should run the bridge and the once-per-world jobs. */
export function isDriver() {
  return !!game.user?.isGM && settled && currentDriver() === game.user.id;
}

function announce(ask = false) {
  if (!game.user?.isGM || typeof game.socket?.emit !== "function") return;
  game.socket.emit(SOCKET, { type: "driverHello", from: game.user.id, rank: myRank(), ask });
}

function changed() {
  const d = settled ? currentDriver() : undefined;
  if (d !== lastDriver && settled && game.user?.isGM && myRank() != null) {
    // Say it on screen: a deck that stops for no visible reason is the worst case at the table.
    const name = d ? game.users.get(d)?.name : null;
    if (d && d !== game.user.id) ui.notifications?.info(`Touch Deck runs from ${name}'s browser while they're online.`);
    else if (d === game.user.id && lastDriver) ui.notifications?.info("Touch Deck now runs from this browser.");
  }
  lastDriver = d;
  onChangeFn();
}

/** Start listening. onChange runs whenever the driver may have changed (call isDriver() inside it). */
export function registerDriver(onChange) {
  onChangeFn = onChange ?? onChangeFn;
  if (typeof game.socket?.on === "function") {
    game.socket.on(SOCKET, (msg) => {
      if (msg?.type !== "driverHello" || !msg.from || msg.from === game.user?.id) return;
      if (!game.users.get(msg.from)?.isGM) return;
      peers.set(msg.from, msg.rank === 0 || msg.rank === 1 ? msg.rank : null);
      if (msg.ask) announce(false);
      changed();
    });
  }
  Hooks.on("userConnected", (user, connected) => {
    if (!connected) peers.delete(user.id);
    changed();
  });
  announce(true);
  // Alone (the usual case): decide now. Otherwise give the other GM browsers a moment to answer.
  const others = [...onlineGmIds()].some((id) => id !== game.user?.id);
  if (!others || typeof game.socket?.emit !== "function") { settled = true; changed(); }
  else setTimeout(() => { settled = true; changed(); }, SETTLE_MS);
}

/** Settings changed in this browser (enabled / paired): tell the others and re-decide. */
export function driverSettingsChanged() {
  announce(false);
  changed();
}

/** Tests only. */
export function _resetDriver() { peers.clear(); settled = false; lastDriver = undefined; onChangeFn = () => {}; }
export function _settleNow() { settled = true; }
