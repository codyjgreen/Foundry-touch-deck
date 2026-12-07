import { signal, computed } from "@preact/signals";
import { on, request, connect } from "./net/socket.js";
import { createQueue, OFFLINE_CODES, UNKNOWN_CODES, tapContext, sameContext } from "./lib/offlineQueue.js";
import { createActivity } from "./lib/activity.js";
import { onRequestSettled } from "./net/socket.js";
import { partyRoll, applyResult, sortRows } from "./lib/rollRequest.js";

/** Activity log (status page + debug report). activityTick changes whenever it does, for re-rendering. */
export const activity = createActivity({ storage: typeof localStorage !== "undefined" ? localStorage : null });
export const activityTick = signal(0);
activity.subscribe(() => { activityTick.value++; });
onRequestSettled((action, params, info) => activity.request(action, params, info));

export const conn = signal("connecting"); // login | connecting | online | offline
export const loginError = signal(null);
export const bridge = signal({ online: false });
export const state = signal(emptyState());
export const deck = signal(null);
export const pairs = signal([]); // pending Foundry pairing requests
export const toasts = signal([]);
export const tab = signal(localStorage.getItem("ftd.tab") ?? "deck");
export const journalTarget = signal(null); // { entryId, pageId } to open in Journals tab
export const partyResults = signal(null); // { label, results, at } from a party-roll deck key, shown in a drawer
/** Concentration checks waiting for the GM: [{ key, actorId, tokenId, name, damage, dc, spell, result? }]. */
export const concentrationChecks = signal([]);

// Roll preferences shared by every roll button.
export const rollPrefs = signal(JSON.parse(localStorage.getItem("ftd.roll2") ?? "null") ?? { mode: "normal", rollMode: "public", sticky: false });
export function setRollPrefs(p) {
  rollPrefs.value = { ...rollPrefs.value, ...p };
  localStorage.setItem("ftd.roll2", JSON.stringify(rollPrefs.value));
}
/** Mode resets to normal after each roll unless "sticky" is on (prevents forgotten advantage). */
export function consumeRollPrefs() {
  const p = rollPrefs.value;
  if (!p.sticky && p.mode !== "normal") setRollPrefs({ mode: "normal" });
  return { mode: p.mode, rollMode: p.rollMode };
}

export function setTab(t) { tab.value = t; localStorage.setItem("ftd.tab", t); }

/** The Deck tab's open page id (a page id, or "__macros"). Shared so other views can follow or add to it. */
export const deckPage = signal(localStorage.getItem("ftd.page"));
export function setDeckPage(id) {
  deckPage.value = id ?? null;
  if (id) localStorage.setItem("ftd.page", id); else localStorage.removeItem("ftd.page");
}

/** True while the Deck tab is in edit mode (scene following never switches or hides pages then). */
export const deckEditing = signal(false);

/** This device's profile (an id from deck.profiles), or null for every page. */
export const profile = signal(localStorage.getItem("ftd.profile") || null);
export function setProfile(id) { profile.value = id || null; if (id) localStorage.setItem("ftd.profile", id); else localStorage.removeItem("ftd.profile"); }

/** Per-device scene following for linked pages: "viewed" (default), "active" or "off". */
export const follow = signal(["viewed", "active", "off"].includes(localStorage.getItem("ftd.follow")) ? localStorage.getItem("ftd.follow") : "viewed");
export function setFollow(mode) { follow.value = mode; localStorage.setItem("ftd.follow", mode); }

function emptyState() {
  return {
    world: null, system: null, capabilities: {},
    scene: null, scenes: [], tokens: [], selected: [], watched: [], selPos: [], targets: [], statuses: [], hotbar: [], combat: null, party: [], gm: { paused: false, tables: [] },
    doors: [], lights: [], lightGroups: [], sounds: [], playlists: [],
    tiles: [], regions: [], macros: [], chat: [],
  };
}

/** Distance (scene units, rounded) from a map point to the nearest selected token; null if none selected. */
export function distFromSelected(p) {
  const { selPos, scene } = state.value;
  if (!selPos?.length || !scene) return null;
  const px = Math.min(...selPos.map((t) => Math.hypot(t.x - p.x, t.y - p.y)));
  return Math.round((px / (scene.gridSize || 100)) * (scene.gridDistance || 5));
}

export const primary = computed(() => state.value.selected?.[0] ?? null);

let toastId = 0;
/** A short message just above the bottom bar. `action` = { label, run } adds a button (e.g. Undo); the toast then stays longer. */
export function toast(text, kind = "info", ms = 2600, action = null) {
  const id = ++toastId;
  if (action) ms = Math.max(ms, 6000);
  toasts.value = [...toasts.value.slice(-3), { id, text, kind, action }];
  setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id); }, ms);
}

/** Fire an action with toast-on-error. Returns data or undefined. */
export async function act(action, params = {}, { success } = {}) {
  try {
    const data = await request(action, params);
    if (success) toast(typeof success === "function" ? success(data) : success, "ok", 1400);
    // Something the GM has to finish in Foundry (an area to place, a window to send): say it, whoever tapped.
    if (data?.note) toast(data.note, "info", 6000);
    return data;
  } catch (e) {
    // Not reachable right now: hold game-changing taps for a few seconds instead of losing them.
    // Held with what it was meant for (scene, combat turn, selected and targeted tokens): if any of that has
    // changed when Foundry is back, it is dropped rather than applied to the wrong turn or token.
    if (OFFLINE_CODES.has(e.code) && tapQueue.add(action, params, tapContext(state.value, action))) {
      queued.value = tapQueue.size;
      activity.push("queue", `Held ${action} until Foundry is back (${tapQueue.size} waiting)`);
      toast(`Not connected. ${tapQueue.size} tap${tapQueue.size === 1 ? "" : "s"} will be sent when Foundry is back (within 90 s).`, "info", 4000,
        { label: "Discard", run: () => { tapQueue.clear(); queued.value = 0; } });
      return undefined;
    }
    // Errors stay up longer, so a GM looking away doesn't miss them. Retry only when Foundry said no:
    // after a time-out it may have done it anyway, and a second try could hit twice.
    // Initiative already rolled: Foundry asks before replacing it, so offer the re-roll as a choice.
    if (e.code === "RECHARGING" && action === "roll.attack") toast(e.message, "info", 8000, { label: "Roll recharge", run: () => act("item.recharge", { tokenId: params.tokenId, itemId: String(params.attackId).split(":")[0] }, { success: (d) => (d?.recharged ? `Recharged (rolled ${d.total ?? "?"})` : `Not yet (rolled ${d?.total ?? "?"})`) }) });
    else if (e.code === "ALREADY_ROLLED") toast(e.message, "info", 8000, { label: "Roll again", run: () => act(action, { ...params, reroll: true }, { success: (d) => `New initiative: ${d?.total ?? "rolled"}` }) });
    else if (e.code === "TIMEOUT") toast("Timed out. Check Foundry before trying again: it may have happened anyway.", "error", 12000);
    else if (UNKNOWN_CODES.has(e.code)) toast(e.message || "The connection dropped before Foundry answered. Check Foundry: it may have happened.", "error", 12000);
    else toast(e.message || "Action failed", "error", 8000, { label: "Retry", run: () => act(action, params, { success }) });
    navigator.vibrate?.(60);
    return undefined;
  }
}

/** Taps held while Foundry was unreachable (see lib/offlineQueue.js). */
const tapQueue = createQueue();
export const queued = signal(0);
// Held taps expire after 90 s even if Foundry never comes back, so the header's "N waiting" doesn't go stale.
setInterval(() => {
  if (!tapQueue.size) return;
  const n = tapQueue.expire();
  if (n) { queued.value = tapQueue.size; activity.push("queue", `Dropped ${n} held tap${n === 1 ? "" : "s"} older than 90 s`); }
}, 5000);
let flushing = false;
async function flushTaps() {
  if (flushing || !tapQueue.size) return;
  flushing = true;
  try {
    // Checked again for every tap, against what Foundry shows right now (state is synced before flushing).
    // Turn and tokens are compared with the synced state as the replay starts (the held taps themselves may
    // move the turn or change the selection); the scene is compared live for every tap.
    const atStart = tapContext(state.value);
    // The first held tap also carries its context to Foundry (_expect), which refuses it with STALE if the game
    // moved on. Later taps were made after it, against the game it leaves behind, so they aren't checked again there.
    let first = true;
    const r = await tapQueue.flush((a, p, ctx) => { const q = first && ctx ? { ...p, _expect: ctx } : p; first = false; return request(a, q); }, {
      stillValid: (ctx) => sameContext(ctx, atStart) && (!ctx || !("sceneId" in ctx) || ctx.sceneId === (state.value.scene?.id ?? null)),
    });
    queued.value = tapQueue.size;
    const parts = [r.sent && `Sent ${r.sent} held tap${r.sent === 1 ? "" : "s"}`, r.dropped && `dropped ${r.dropped} (too old, or the scene, turn or tokens changed)`,
      r.failed && `${r.failed} failed`, r.unknown && `${r.unknown} may or may not have happened (check Foundry)`].filter(Boolean);
    if (parts.length) { toast(parts.join(", ") + ".", r.failed || r.dropped || r.unknown ? "info" : "ok", r.unknown ? 8000 : 3000); activity.push("queue", parts.join(", ")); }
  } finally { flushing = false; }
}

let lastFullAt = 0;
let syncGen = 0; // bumped on every (re)connect, so an older sync attempt stops quietly
/** Fetch the whole state; retried a few times with a growing wait. Resolves true once state is in. */
async function refreshState(gen = syncGen) {
  for (let i = 0, wait = 1000; i < 4; i++, wait *= 2) {
    if (gen !== syncGen) return false;
    try {
      const s = await request("state.get");
      if (gen !== syncGen) return false; // a newer (re)connect started while this was on its way: don't overwrite
      state.value = { ...emptyState(), ...s }; lastFullAt = Date.now(); return true;
    }
    catch (e) {
      if (e.code === "BRIDGE_OFFLINE" || e.code === "DISCONNECTED") return false;
      if (i === 3) { toast(`Sync failed: ${e.message}`, "error"); return false; }
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return false;
}
/** After a (re)connect: get fresh state first, then send any held taps against it. */
async function syncThenFlush({ waitForPush = false } = {}) {
  const gen = ++syncGen;
  const asked = Date.now();
  // Foundry pushes a full snapshot to every screen as it connects; only ask if it hasn't come in 1.5 s.
  if (waitForPush) await new Promise((r) => setTimeout(r, 1500));
  if (gen !== syncGen) return;
  const ok = lastFullAt >= asked || await refreshState(gen);
  if (ok && gen === syncGen) flushTaps();
}

/** Follow-ups a Foundry notice may offer as a button. */
const NOTIFY_ACTIONS = new Set(["effect.remove"]);

export function start() {
  on("hello", (m) => {
    bridge.value = m.bridge;
    deck.value = m.deck;
    pairs.value = m.pairs ?? [];
    activity.push("conn", m.bridge?.online ? `Foundry online: ${m.bridge.world ?? "?"} (${m.bridge.user ?? "GM"}, module ${m.bridge.module ?? "?"})` : "Foundry not connected yet");
    if (m.bridge?.online) syncThenFlush(); else { syncGen++; state.value = emptyState(); }
  });
  on("bridge.status", (b) => {
    const was = bridge.value.online;
    bridge.value = b;
    if (b.online && !was) {
      toast(`Foundry connected — ${b.world ?? ""}`, "ok");
      activity.push("conn", `Foundry connected: ${b.world ?? "?"} (${b.user ?? "GM"}, module ${b.module ?? "?"})`);
      // Foundry sends every screen a full snapshot as it connects; ask for one only if it doesn't come,
      // so a reconnect doesn't make every screen rebuild the whole world at once.
      syncThenFlush({ waitForPush: true });
    }
    if (!b.online) syncGen++; // stop any sync in progress
    if (!b.online && was) activity.push("conn", "Foundry disconnected");
    if (!b.online && was) toast("Foundry disconnected", "error");
  });
  on("state.full", (s) => { lastFullAt = Date.now(); state.value = { ...emptyState(), ...s }; });
  on("state.patch", (patch) => { state.value = { ...state.value, ...patch }; });
  // Item-level updates for big lists: only changed lights/doors/tokens arrive.
  on("state.diff", (diff) => {
    const next = { ...state.value };
    for (const [key, { upsert = [], remove = [] }] of Object.entries(diff)) {
      const list = next[key] ?? [];
      const byId = new Map(upsert.map((x) => [x.id, x]));
      const gone = new Set(remove);
      const merged = list.filter((x) => !gone.has(x.id)).map((x) => byId.get(x.id) ?? x);
      for (const x of upsert) if (!list.some((y) => y.id === x.id)) merged.push(x);
      next[key] = merged;
    }
    state.value = next;
  });
  on("deck.updated", (d) => {
    // Foundry connected from another world: every world has its own deck.
    if (deck.value && d?.world !== deck.value.world && d?.worldTitle) toast(`Showing the deck for ${d.worldTitle}`, "info", 3000);
    deck.value = d;
  });
  on("pair.updated", (list) => { pairs.value = list; });
  // A notice can offer one follow-up from a short allowlist (e.g. "Bless ends on Hans" → Remove).
  on("notify", (n) => {
    const a = n.action && NOTIFY_ACTIONS.has(n.action.action) ? n.action : null;
    toast(n.text, n.kind ?? "info", a ? 10000 : 2600, a ? { label: String(a.label ?? "Do it").slice(0, 20), run: () => act(a.action, a.params ?? {}, { success: (d) => (d?.removed === false ? "Already gone" : `Removed ${d?.name ?? ""}`.trim()) }) } : null);
    activity.push("notice", n.text);
  });
  // A player answered a roll request from the Party tab (module requests.js).
  on("party.rollResult", (r) => { partyRoll.value = applyResult(partyRoll.value, r); });
  // A concentrating creature lost HP: one prompt per creature (a newer hit replaces the older prompt).
  // Another deck settled a card (or concentration ended in Foundry): show the result / drop it here too.
  // at = null means every card for that creature.
  const sameCard = (x, d) => x.actorId === d.actorId && (d.at == null || x.at === d.at);
  // A party roll from any deck shows on every deck (the asking deck gets the same data back as its answer).
  on("party.rollStarted", (d) => {
    if (!d?.results) return;
    const cur = partyRoll.value;
    if (cur && d.requestId && cur.requestId === d.requestId) return; // this deck asked; it already shows it
    partyRoll.value = { label: d.label ?? d.key ?? d.kind, kind: d.kind, key: d.key, requestId: d.requestId, results: sortRows(d.results), at: new Date() };
  });
  on("concentration.done", (d) => { concentrationChecks.value = concentrationChecks.value.filter((x) => !sameCard(x, d)); });
  on("concentration.result", (d) => {
    concentrationChecks.value = concentrationChecks.value.map((x) => (sameCard(x, d) && !x.result ? { ...x, result: d.result } : x));
    if (d.result?.outcome === "success") setTimeout(() => { concentrationChecks.value = concentrationChecks.value.filter((x) => !sameCard(x, d)); }, 2500);
  });
  on("concentration", (c) => {
    concentrationChecks.value = [...concentrationChecks.value.filter((x) => x.actorId !== c.actorId), { ...c, key: `${c.actorId}:${c.at}` }].slice(-6);
    navigator.vibrate?.([20, 40, 20]);
  });
  connect((s, err) => {
    if (s !== conn.value && (s === "online" || conn.value === "online")) activity.push("conn", s === "online" ? "Connected to the relay" : `Relay connection ${s}${err ? `: ${err}` : ""}`);
    if (s !== "online") syncGen++; // the socket went: stop any sync in progress
    conn.value = s; if (err) loginError.value = err;
  });
}
