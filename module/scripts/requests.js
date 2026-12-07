// Roll requests: the GM asks the party for a check from the deck, and each player gets a prompt in Foundry to roll
// it with their own dice (the system's own roll dialog, so they pick advantage themselves). Results come back to
// the deck as they arrive. A character with no player online is reported as such, so the GM can roll for them.
//
// Messages go over the module's socket (module.json "socket": true), between the GM's browser and the players'.

import { MODULE_ID } from "./constants.js";
import { ActionError, need } from "./errors.js";
import { getAdapter } from "./systems/index.js";
import { partyActors, isDown } from "./state.js";
import { deckCombat, addCombatants } from "./combatPick.js";

const SOCKET = `module.${MODULE_ID}`;
const EXPIRE_MS = 10 * 60_000;
const pending = new Map(); // requestId -> { actors: Map<actorId, userId>, at }
const openPrompts = new Map(); // player side: `${requestId}:${actorId}` -> the open dialog
const cancelledPrompts = new Set(); // player side: prompts the GM took back

const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * Who should be asked to roll for each character: an online non-GM player who owns it, preferring the player
 * whose assigned character it is. Pure (users and actors are passed in). → [{ actor, user | null }]
 */
export function pickRollers(actors, users) {
  const players = users.filter((u) => !u.isGM && u.active);
  return actors.map((actor) => {
    const owners = players.filter((u) => actor.testUserPermission?.(u, "OWNER"));
    const user = owners.find((u) => (u.character?.id ?? u.character) === actor.id) ?? owners[0] ?? null;
    return { actor, user };
  });
}

/** Forget requests nobody can still answer. */
function prune(now = Date.now()) { for (const [id, r] of pending) if (now - r.at > EXPIRE_MS) pending.delete(id); }

/** On a player's browser: ask them to roll, then send the total back to the GM. */
async function promptPlayer(msg) {
  const actor = game.actors.get(msg.actorId);
  if (!actor || !actor.isOwner) return;
  const DialogV2 = foundry.applications?.api?.DialogV2;
  const content = `<p>The GM asks <strong>${escapeHtml(actor.name)}</strong> to roll <strong>${escapeHtml(msg.label)}</strong>.</p>`;
  let choice = null;
  try {
    choice = DialogV2
      ? await DialogV2.wait({
        window: { title: "Roll requested", icon: "fa-solid fa-dice-d20" },
        content,
        buttons: [{ action: "roll", label: "Roll", icon: "fa-solid fa-dice-d20", default: true }, { action: "skip", label: "Not now" }],
        rejectClose: false,
        render: (_event, dialog) => { openPrompts.set(`${msg.requestId}:${actor.id}`, dialog); },
      })
      : (await Dialog.confirm({ title: "Roll requested", content })) ? "roll" : "skip";
  } catch { choice = null; }
  const promptKey = `${msg.requestId}:${actor.id}`;
  openPrompts.delete(promptKey);
  if (cancelledPrompts.delete(promptKey)) return; // the GM rolled for them meanwhile; nothing to answer
  // userId: the GM only accepts the answer from the player it asked.
  const reply = (data) => game.socket.emit(SOCKET, { type: "rollResult", requestId: msg.requestId, actorId: actor.id, userId: game.user.id, to: msg.from, ...data });
  if (choice !== "roll") return reply({ declined: true });
  try {
    const token = canvas?.tokens?.placeables?.find((t) => t.actor?.id === actor.id) ?? null;
    const r = await getAdapter().rollCheck(actor, { kind: msg.kind, key: msg.key, token, configure: true, reroll: true, combatId: msg.combatId ?? null });
    const total = getAdapter().rollTotal(r);
    // Closing the system's roll dialog rolls nothing: treat it as "not now".
    reply(total == null ? { declined: true } : { total });
  } catch (e) {
    reply({ error: String(e?.message ?? e).slice(0, 200) });
  }
}

/** GM side: stop waiting for this player on this row (they left, or the GM rolled for them). → the userId asked, or null. */
function forget(requestId, actorId) {
  const req = pending.get(requestId);
  const userId = req?.actors.get(actorId) ?? null;
  req?.actors.delete(actorId);
  return userId;
}

let bridgeRef = null;
/** Tell every deck about a new party roll, so all of them show the same results (not only the one that asked). */
export function announcePartyRoll(data) { try { bridgeRef?.emit("party.rollStarted", data); } catch { /* no deck */ } }

export function registerRollRequests(bridge) {
  bridgeRef = bridge;
  if (typeof game.socket?.on !== "function") return; // never stop the module starting over this
  // A player who leaves can't answer: their rows say so at once, and the GM can roll for them.
  Hooks.on("userConnected", (user, connected) => {
    if (connected || !game.user.isGM) return;
    for (const [requestId, req] of pending) for (const [actorId, userId] of req.actors) {
      if (userId !== user.id) continue;
      req.actors.delete(actorId);
      bridge.emit("party.rollResult", { requestId, actorId, name: game.actors.get(actorId)?.name ?? "", total: null, offline: true });
    }
  });
  game.socket.on(SOCKET, (msg) => {
    if (!msg || typeof msg !== "object") return;
    // A prompt only counts from a GM, and only for this player.
    if (msg.type === "rollRequest" && msg.to === game.user.id && game.users.get(msg.from)?.isGM) { promptPlayer(msg); return; }
    if (msg.type === "rollCancel" && msg.to === game.user.id && game.users.get(msg.from)?.isGM) {
      const key = `${msg.requestId}:${msg.actorId}`;
      const dialog = openPrompts.get(key);
      if (!dialog) return; // already answered
      cancelledPrompts.add(key);
      try { dialog.close?.(); } catch { /* already closed */ }
      return;
    }
    if (msg.type === "rollResult" && msg.to === game.user.id && game.user.isGM) {
      prune();
      const req = pending.get(msg.requestId);
      const expected = req?.actors.get(msg.actorId);
      // Only the player who was asked can answer, once.
      if (!expected || expected !== msg.userId) return;
      req.actors.delete(msg.actorId);
      const actor = game.actors.get(msg.actorId);
      bridge.emit("party.rollResult", {
        requestId: msg.requestId, actorId: msg.actorId, name: actor?.name ?? "",
        total: typeof msg.total === "number" ? msg.total : null, declined: !!msg.declined, error: msg.error ? String(msg.error).slice(0, 200) : null,
      });
    }
  });
}

export const REQUEST_ACTIONS = {
  /**
   * Ask the party (or actorIds) to roll a check themselves. → { requestId, results: [{ actorId, name, player, waiting }
   * | { actorId, name, offline: true }] }. Totals arrive later as "party.rollResult" events.
   */
  "party.request": async ({ actorIds, kind, key, label }) => {
    need(kind, "kind");
    if (!game.socket) throw new ActionError("NOT_AVAILABLE", "Foundry's connection to players isn't available.");
    prune();
    const actors = (Array.isArray(actorIds) && actorIds.length ? actorIds.map((id) => game.actors.get(id)).filter(Boolean) : partyActors()).slice(0, 16);
    if (!actors.length) throw new ActionError("NO_PARTY", "Nobody is in the party yet. Choose the party in Deck > Edit deck > Add pages ▾ > Suggested pages > Choose the party…");
    const requestId = foundry.utils.randomID?.(12) ?? Math.random().toString(36).slice(2, 14);
    // Initiative goes into the fight on the GM's scene (not whatever each player's tracker shows): add the
    // characters' tokens to it first, so the players' rolls land in it.
    let combatId = null;
    if (kind === "initiative") {
      const scene = canvas?.scene;
      if (!scene) throw new ActionError("NO_SCENE", "Open a scene in Foundry first.");
      const combat = deckCombat() ?? await Combat.create({ scene: scene.id, active: true });
      const ids = new Set(actors.map((a) => a.id));
      await addCombatants(combat, scene, (canvas.tokens?.placeables ?? []).filter((t) => ids.has(t.actor?.id)).map((t) => t.document));
      combatId = combat.id;
    }
    const asked = new Map();
    const results = [];
    for (const { actor, user } of pickRollers(actors, game.users.contents ?? [...game.users])) {
      if (kind !== "death" && isDown(actor)) { results.push({ actorId: actor.id, name: actor.name, down: true }); continue; }
      if (!user) { results.push({ actorId: actor.id, name: actor.name, offline: true }); continue; }
      asked.set(actor.id, user.id);
      results.push({ actorId: actor.id, name: actor.name, player: user.name, waiting: true });
    }
    if (asked.size) {
      pending.set(requestId, { actors: asked, at: Date.now() });
      for (const [actorId, userId] of asked) {
        game.socket.emit(SOCKET, { type: "rollRequest", requestId, to: userId, from: game.user.id, actorId, kind, key: key ?? null, combatId, label: String(label ?? kind).slice(0, 60) });
      }
    }
    announcePartyRoll({ label: String(label ?? kind).slice(0, 60), kind, key: key ?? null, requestId, results });
    return { requestId, results };
  },
  /** The GM rolled for a character instead: stop waiting for the player and close their prompt. */
  "party.requestCancel": async ({ requestId, actorId }) => {
    need(requestId, "requestId"); need(actorId, "actorId");
    const userId = forget(requestId, actorId);
    if (userId) game.socket.emit(SOCKET, { type: "rollCancel", requestId, actorId, to: userId, from: game.user.id });
    // Other decks showing this request stop waiting on that row too.
    if (userId) try { bridgeRef?.emit("party.rollResult", { requestId, actorId, name: game.actors.get(actorId)?.name ?? "", total: null, error: "The GM decided" }); } catch { /* no deck */ }
    return { cancelled: !!userId };
  },
};
