import { signal, computed } from "@preact/signals";
import { on, request, connect } from "./net/socket.js";

export const conn = signal("connecting"); // login | connecting | online | offline
export const loginError = signal(null);
export const bridge = signal({ online: false });
export const state = signal(emptyState());
export const deck = signal(null);
export const pairs = signal([]); // pending Foundry pairing requests
export const toasts = signal([]);
export const tab = signal(localStorage.getItem("ftd.tab") ?? "deck");
export const journalTarget = signal(null); // { entryId, pageId } to open in Journals tab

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

function emptyState() {
  return {
    world: null, system: null, capabilities: {},
    scene: null, scenes: [], tokens: [], selected: [], combat: null,
    doors: [], lights: [], lightGroups: [], sounds: [], playlists: [],
    tiles: [], regions: [], macros: [],
  };
}

export const primary = computed(() => state.value.selected?.[0] ?? null);

let toastId = 0;
export function toast(text, kind = "info", ms = 2600) {
  const id = ++toastId;
  toasts.value = [...toasts.value.slice(-3), { id, text, kind }];
  setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id); }, ms);
}

/** Fire an action with toast-on-error. Returns data or undefined. */
export async function act(action, params = {}, { success } = {}) {
  try {
    const data = await request(action, params);
    if (success) toast(typeof success === "function" ? success(data) : success, "ok", 1400);
    return data;
  } catch (e) {
    toast(e.message || "Action failed", "error", 4000);
    navigator.vibrate?.(60);
    return undefined;
  }
}

async function refreshState() {
  try { state.value = { ...emptyState(), ...(await request("state.get")) }; }
  catch (e) { if (e.code !== "BRIDGE_OFFLINE") toast(`Sync failed: ${e.message}`, "error"); }
}

export function start() {
  on("hello", (m) => {
    bridge.value = m.bridge;
    deck.value = m.deck;
    pairs.value = m.pairs ?? [];
    if (m.bridge?.online) refreshState(); else state.value = emptyState();
  });
  on("bridge.status", (b) => {
    const was = bridge.value.online;
    bridge.value = b;
    if (b.online && !was) { toast(`Foundry connected — ${b.world ?? ""}`, "ok"); refreshState(); }
    if (!b.online && was) toast("Foundry disconnected", "error");
  });
  on("state.full", (s) => { state.value = { ...emptyState(), ...s }; });
  on("state.patch", (patch) => { state.value = { ...state.value, ...patch }; });
  on("deck.updated", (d) => { deck.value = d; });
  on("pair.updated", (list) => { pairs.value = list; });
  on("notify", (n) => toast(n.text, n.kind ?? "info"));
  connect((s, err) => { conn.value = s; if (err) loginError.value = err; });
}
