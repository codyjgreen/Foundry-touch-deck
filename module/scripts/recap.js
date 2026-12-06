// Session recap: while the GM plays, a small log of what happened (fights, who was defeated, damage and healing,
// natural 20s and 1s, knock-downs, XP, loot and coin, in-game time). One tap on the deck turns it into a summary
// to paste into Discord or a journal. The log lives in this browser's storage (not in the world), so it costs
// the world nothing and survives a reload. "Start a new session" clears it.

import { deckCombat } from "./combatPick.js";
import { getAdapter } from "./systems/index.js";
import { isDriver } from "./driver.js";
import { isPlayerCharacter } from "./state.js";

const KEY = "foundry-touch-deck.session";
const MAX_EVENTS = 3000;
const LOOT_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack", "treasure"]);
const COINS = ["pp", "gp", "ep", "sp", "cp"];

// ---------- Pure: turning the log into a summary ----------

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const tally = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) ?? 0) + 1); return m; };
const counted = (m) => [...m].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(", ");
const sumBy = (events, kind, who = "name", what = "amount") => {
  const m = new Map();
  for (const e of events) if (e.k === kind) m.set(e[who], (m.get(e[who]) ?? 0) + (e[what] ?? 0));
  return [...m].sort((a, b) => b[1] - a[1]);
};
function duration(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}
function gameTime(seconds) {
  const s = Math.abs(seconds);
  const out = s >= 86400 ? plural(Math.round(s / 8640) / 10, "day") : s >= 3600 ? plural(Math.round(s / 360) / 10, "hour") : s >= 60 ? plural(Math.round(s / 60), "minute") : plural(s, "second");
  return seconds < 0 ? `${out} back` : out;
}

/**
 * The recap as plain text (Discord-friendly) plus counts, from a session log { startedAt, events }.
 * Events: { t, k: "fight"|"fightEnd"|"defeated"|"down"|"dmg"|"heal"|"crit"|"fumble"|"xp"|"item"|"coin"|"time", … }.
 */
export function summarize(log, { now = Date.now(), world = null } = {}) {
  const ev = log?.events ?? [];
  const lines = [];
  const date = new Date(log?.startedAt ?? now).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  lines.push(`**Session recap${world ? ` — ${world}` : ""}** (${date}, ${duration(now - (log?.startedAt ?? now))} at the table)`);
  const fights = ev.filter((e) => e.k === "fightEnd");
  const rounds = fights.reduce((n, e) => n + (e.rounds ?? 0), 0);
  const defeated = tally(ev.filter((e) => e.k === "defeated").map((e) => e.name));
  if (fights.length || defeated.size) {
    lines.push(`⚔️ ${plural(fights.length, "fight")}${rounds ? ` (${plural(rounds, "round")})` : ""}${defeated.size ? `. Defeated: ${counted(defeated)}` : ""}.`);
  }
  const dmg = sumBy(ev.filter((e) => e.pc), "dmg");
  if (dmg.length) lines.push(`🩸 Damage taken: ${dmg.map(([n, a]) => `${n} ${a}`).join(", ")}.`);
  const heal = sumBy(ev.filter((e) => e.pc), "heal");
  if (heal.length) lines.push(`💚 Healing received: ${heal.map(([n, a]) => `${n} ${a}`).join(", ")}.`);
  const downs = ev.filter((e) => e.k === "down" && e.pc);
  if (downs.length) lines.push(`💀 Dropped to 0 HP: ${counted(tally(downs.map((e) => e.name)))}.`);
  const crits = tally(ev.filter((e) => e.k === "crit").map((e) => e.name));
  const fumbles = tally(ev.filter((e) => e.k === "fumble").map((e) => e.name));
  if (crits.size || fumbles.size) lines.push(`🎲 ${crits.size ? `Natural 20s: ${counted(crits)}` : ""}${crits.size && fumbles.size ? ". " : ""}${fumbles.size ? `Natural 1s: ${counted(fumbles)}` : ""}.`);
  const xp = sumBy(ev, "xp");
  if (xp.length) {
    const same = xp.every(([, a]) => a === xp[0][1]);
    lines.push(`⭐ XP: ${same && xp.length > 1 ? `+${xp[0][1]} each (${xp.map(([n]) => n).join(", ")})` : xp.map(([n, a]) => `${n} +${a}`).join(", ")}.`);
  }
  const items = new Map();
  for (const e of ev) if (e.k === "item") items.set(e.name, [...(items.get(e.name) ?? []), e.item]);
  const coin = new Map();
  for (const e of ev) if (e.k === "coin") { const c = coin.get(e.name) ?? {}; c[e.coin] = (c[e.coin] ?? 0) + e.amount; coin.set(e.name, c); }
  const loot = [...new Set([...items.keys(), ...coin.keys()])].map((n) => {
    const parts = [...(items.get(n) ? [counted(tally(items.get(n)))] : []), ...COINS.filter((c) => coin.get(n)?.[c]).map((c) => `${coin.get(n)[c] > 0 ? "+" : ""}${coin.get(n)[c]} ${c}`)];
    return parts.length ? `${n}: ${parts.join(", ")}` : null;
  }).filter(Boolean);
  if (loot.length) lines.push(`💰 Loot: ${loot.join("; ")}.`);
  const time = ev.filter((e) => e.k === "time").reduce((n, e) => n + (e.seconds ?? 0), 0);
  if (time) lines.push(`🕰️ In-game time passed: ${gameTime(time)}.`);
  if (lines.length === 1) lines.push("Nothing recorded yet this session.");
  return {
    text: lines.join("\n"),
    startedAt: log?.startedAt ?? now,
    counts: { fights: fights.length, rounds, defeated: [...defeated.values()].reduce((a, b) => a + b, 0), events: ev.length },
  };
}

/** How many natural 20s and 1s a message's rolls have: { nat20, nat1 }, kept d20s only (each d20 counts). */
export function naturals(rolls) {
  let nat20 = 0, nat1 = 0;
  for (const r of rolls ?? []) {
    for (const d of (r.dice ?? []).filter((x) => x.faces === 20)) {
      for (const x of d.results ?? []) {
        if (x.active === false || x.discarded) continue; // the dropped die of advantage/disadvantage
        if (x.result === 20) nat20++;
        if (x.result === 1) nat1++;
      }
    }
  }
  return { nat20, nat1 };
}

// ---------- Foundry side: recording ----------

// One log per world (several worlds can share a browser). Only the active GM's browser records.
const key = () => `${KEY}.${game.world?.id ?? "world"}`;
function load() {
  try { const v = JSON.parse(localStorage.getItem(key()) ?? "null"); if (v?.events) return v; } catch { /* fresh */ }
  return { startedAt: Date.now(), events: [] };
}
let log = null;
let saveTimer = null;
const save = () => { try { localStorage.setItem(key(), JSON.stringify(log)); } catch { /* storage full: keep in memory */ } };
function push(e) {
  log ??= load();
  log.events.push({ t: Date.now(), ...e });
  if (log.events.length > MAX_EVENTS) log.events.splice(0, log.events.length - MAX_EVENTS);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 1000);
}
/** Rounds a fight lasted. Ending it right after "Next turn" rolled into a new round doesn't count that round. Pure. */
export function roundsFought(round, turn) {
  const r = Number(round) || 0;
  return r <= 1 ? r : r - (Number(turn) === 0 ? 1 : 0);
}
const isActiveGM = () => isDriver(); // the one GM browser driving the deck records, so nothing counts twice

// What each creature had when last seen: { hp (value + temp), value, xp, coin }. Kept by the recorder itself and
// compared on every committed update, so changes made by players (whose pre-update hooks run on their own
// computers) count too. Unlinked tokens have their own uuid, so they never double count with their base actor.
const seenState = new Map();
function snapshot(actor) {
  let hp = null;
  try { const h = getAdapter().hp(actor, null); if (h) hp = { value: h.value, total: h.value + (h.temp || 0) }; } catch { /* no HP */ }
  const xp = Number(foundry.utils.getProperty(actor, "system.details.xp.value"));
  return { hp, xp: Number.isFinite(xp) ? xp : null, coin: { ...(foundry.utils.getProperty(actor, "system.currency") ?? {}) } };
}
const remember = (actor) => { if (actor?.uuid && !seenState.has(actor.uuid)) seenState.set(actor.uuid, snapshot(actor)); };
function seedAll() {
  for (const a of game.actors ?? []) remember(a);
  for (const t of canvas?.tokens?.placeables ?? []) remember(t.actor);
  for (const c of deckCombat()?.combatants ?? []) remember(c.actor);
}

/** What changed between two snapshots, as log events. Pure. */
export function diffEvents(name, pc, before, after) {
  const out = [];
  if (before?.hp && after?.hp && after.hp.total !== before.hp.total) {
    const d = after.hp.total - before.hp.total;
    out.push({ k: d < 0 ? "dmg" : "heal", name, amount: Math.abs(d), pc });
  }
  if (before?.hp && after?.hp && after.hp.value <= 0 && before.hp.value > 0) out.push({ k: "down", name, pc });
  if (pc && before?.xp != null && after?.xp != null && after.xp > before.xp) out.push({ k: "xp", name, amount: after.xp - before.xp });
  if (pc && before?.coin && after?.coin) {
    for (const c of COINS) { const d = (Number(after.coin[c]) || 0) - (Number(before.coin[c]) || 0); if (d) out.push({ k: "coin", name, coin: c, amount: d }); }
  }
  return out;
}

/**
 * Creatures whose HP is being put back by an undo (damage.undo marks them while it restores). Their next HP change
 * takes the undone hit (or heal) out of the log instead of counting as healing (or damage).
 */
export const undoing = new Set();

/**
 * Apply an undo's HP change to the log: each dmg/heal it would add removes the newest opposite event of the same
 * size for that creature (and a knock-down it reverses removes the newest "down"). Other events are kept. Pure:
 * edits `events` in place and returns it.
 */
export function retractEvents(events, undoEvents, before, after) {
  const dropLast = (match) => { for (let i = events.length - 1; i >= 0; i--) if (match(events[i])) { events.splice(i, 1); return true; } return false; };
  for (const e of undoEvents) {
    if (e.k === "dmg" || e.k === "heal") {
      const opposite = e.k === "dmg" ? "heal" : "dmg";
      dropLast((x) => x.k === opposite && x.name === e.name && x.amount === e.amount);
    } else if (e.k !== "down") events.push(e);
  }
  const name = undoEvents[0]?.name;
  if (name && before?.hp && after?.hp && before.hp.value <= 0 && after.hp.value > 0) dropLast((x) => x.k === "down" && x.name === name);
  return events;
}

let incoming = new Map(); // actor uuid -> { name, items, timer }: new items, waiting to see if it's an import

export function registerRecapHooks() {
  seedAll(); // registered at ready, so seed now
  Hooks.on("canvasReady", seedAll);
  Hooks.on("createToken", (doc) => remember(doc.actor));
  Hooks.on("createActor", (actor) => remember(actor));
  Hooks.on("updateActor", (actor) => {
    if (!actor?.uuid) return;
    const before = seenState.get(actor.uuid);
    const after = snapshot(actor);
    seenState.set(actor.uuid, after);
    if (!isActiveGM() || !before) return; // first sighting: nothing to compare with yet
    const events = diffEvents(actor.name, isPlayerCharacter(actor), before, after);
    if (undoing.has(actor.uuid)) {
      log ??= load();
      retractEvents(log.events, events, before, after);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 1000);
      return;
    }
    for (const e of events) push(e);
  });
  // New items on a character are loot, unless a dozen arrive at once (importing or rebuilding a sheet).
  Hooks.on("createItem", (item) => {
    if (!isActiveGM()) return;
    const actor = item.parent;
    if (!actor || !isPlayerCharacter(actor) || !LOOT_TYPES.has(item.type)) return;
    const qty = Number(item.system?.quantity) || 1;
    const b = incoming.get(actor.uuid) ?? { name: actor.name, items: [], timer: null };
    b.items.push(qty > 1 ? `${item.name} ×${qty}` : item.name);
    clearTimeout(b.timer);
    b.timer = setTimeout(() => {
      incoming.delete(actor.uuid);
      if (b.items.length <= 12) for (const it of b.items) push({ k: "item", name: b.name, item: it });
    }, 1500);
    incoming.set(actor.uuid, b);
  });
  Hooks.on("createChatMessage", (msg) => {
    if (!isActiveGM() || !msg.rolls?.length) return;
    const { nat20, nat1 } = naturals(msg.rolls);
    if (!nat20 && !nat1) return;
    const actor = msg.speakerActor ?? ChatMessage.getSpeakerActor?.(msg.speaker);
    if (!actor || !isPlayerCharacter(actor)) return; // the party's highs and lows, not every goblin's
    for (let i = 0; i < nat20; i++) push({ k: "crit", name: actor.name });
    for (let i = 0; i < nat1; i++) push({ k: "fumble", name: actor.name });
  });
  Hooks.on("deleteCombat", (combat) => {
    if (!isActiveGM() || !combat.started) return;
    push({ k: "fightEnd", rounds: roundsFought(combat.round, combat.turn) });
    for (const c of combat.combatants) {
      if (isPlayerCharacter(c.actor)) continue;
      let down = c.isDefeated;
      try { const hp = c.actor ? getAdapter().hp(c.actor, c.token?.object ?? null) : null; down ||= !!hp && hp.max > 0 && hp.value <= 0; } catch { /* ignore */ }
      if (down) push({ k: "defeated", name: c.name });
    }
  });
  Hooks.on("updateWorldTime", (_t, delta) => { if (isActiveGM() && delta) push({ k: "time", seconds: delta }); });
}

export const RECAP_ACTIONS = {
  /** The session so far as text (see summarize). */
  "session.recap": () => summarize(log ?? load(), { world: game.world?.title ?? null }),
  /** Start a new session: the log is cleared from now. Returns the recap of the session that ended. */
  "session.reset": () => {
    // Items still waiting to be counted belong to the session that's ending.
    for (const b of incoming.values()) { clearTimeout(b.timer); if (b.items.length <= 12) for (const it of b.items) push({ k: "item", name: b.name, item: it }); }
    incoming = new Map();
    const ended = summarize(log ?? load(), { world: game.world?.title ?? null });
    log = { startedAt: Date.now(), events: [] };
    clearTimeout(saveTimer);
    save();
    return { ended };
  },
};
