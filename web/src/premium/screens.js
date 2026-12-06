// Named screens (Premium): this screen's name, the live list of every connected screen, and the
// relay events that let one screen rename, re-profile, identify or sign out another.
import { signal, effect } from "@preact/signals";
import { on, request, setAuthInfo, clearSession } from "../net/socket.js";
import { tab, deck, deckPage, profile, setProfile, toast, conn, activity } from "../store.js";
import { effectiveLook } from "../lib/look.js";
import { packById } from "../lib/themes.js";
import { has } from "../lib/features.js";

const NAME_KEY = "ftd.screenName";
// Per tab first (sessionStorage), then the browser-wide name, so renaming one tab doesn't rename its siblings on reload.
export const screenName = signal(sessionStorage.getItem(NAME_KEY) || localStorage.getItem(NAME_KEY) || "");
export const screens = signal([]); // [{ id, name, kind, ip, since, view }]
export const selfId = signal(null);
export const identifying = signal(null); // name shown full-screen for a few seconds

const TAB_NAMES = { deck: "Deck", token: "Token", party: "Party", rolls: "Rolls", scene: "Scene", journal: "Journals" };
export const tabName = (t) => TAB_NAMES[t] ?? t ?? "";

/** What this screen is showing, in words the Status list can print. */
function view() {
  const doc = deck.value;
  const page = doc?.pages?.find((p) => p.id === deckPage.value);
  const prof = doc?.profiles?.find((p) => p.id === profile.value);
  return { tab: tab.value, page: page?.id ?? null, pageName: page?.name ?? null, profile: prof?.id ?? null, profileName: prof?.name ?? null, look: packById(effectiveLook().pack).name };
}

function saveName(n) {
  screenName.value = n || "";
  for (const store of [sessionStorage, localStorage]) { if (n) store.setItem(NAME_KEY, n); else store.removeItem(NAME_KEY); }
}

/** Rename this screen (null/"" goes back to the device kind). */
export async function renameSelf(name) {
  const n = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  saveName(n);
  try { await request("relay.clientState", { name: n || null, view: view() }); } catch { /* reported on next connect */ }
}

export const renameScreen = (clientId, name) => request("relay.clientSet", { clientId, name });
export const setScreenProfile = (clientId, profileId) => request("relay.clientSet", { clientId, profile: profileId || null });
export const identifyScreen = (clientId) => request("relay.clientIdentify", { clientId });
export const signOutScreen = (clientId) => request("relay.clientSignOut", { clientId });
/** Make this the GM screen (the only one that may change other screens). Needs the PIN again. */
export const claimGm = (pin) => request("relay.claimGm", { pin });

let idTimer = null;

/**
 * A random key for this tab (kept across reloads), so the GM role sticks to one tab, not every tab in the browser.
 * "Duplicate tab" copies sessionStorage, key included, so the tab that owns a key keeps a heartbeat in
 * localStorage; a new page that finds its key's owner still alive is a copy and makes a key of its own.
 */
let myKey = null;
function tabKey() {
  if (myKey) return myKey;
  let k = sessionStorage.getItem("ftd.tabKey");
  const beat = (key) => `ftd.tabAlive.${key}`;
  const alive = k && Date.now() - Number(localStorage.getItem(beat(k)) || 0) < 4000;
  if (!k || alive) { k = crypto.getRandomValues(new Uint32Array(2)).join("-"); sessionStorage.setItem("ftd.tabKey", k); }
  myKey = k;
  const tick = () => { try { localStorage.setItem(beat(k), String(Date.now())); } catch { /* private mode */ } };
  tick();
  setInterval(tick, 2000);
  // A reload frees the key at once, so the reloaded page keeps it (and its GM role).
  addEventListener("pagehide", () => { try { localStorage.removeItem(beat(k)); } catch { /* ignore */ } });
  return k;
}

export function startScreens() {
  if (!has("namedScreens")) return;
  // Name and view ride along with the handshake, so the list is right from the first moment.
  setAuthInfo(() => ({ name: screenName.value || null, view: view(), key: tabKey() }));
  on("hello", (m) => { selfId.value = m.clientId ?? null; screens.value = m.clients ?? []; });
  on("clients.updated", (list) => { screens.value = Array.isArray(list) ? list : []; });
  on("client.set", (d) => {
    const by = d.by ? ` from ${d.by}` : "";
    if (d.name !== undefined) { saveName(d.name); toast(`This screen is now called “${d.name}”${by}.`, "info", 4000); }
    if (d.profile !== undefined) {
      setProfile(d.profile);
      const p = deck.value?.profiles?.find((x) => x.id === d.profile);
      toast(p ? `This screen now uses the “${p.name}” profile${by}.` : `This screen now shows every page${by}.`, "info", 4000);
    }
    activity.push("conn", `Screen settings changed${by}`);
  });
  on("client.identify", (d) => {
    identifying.value = d.name;
    clearTimeout(idTimer);
    idTimer = setTimeout(() => { identifying.value = null; }, 4000);
  });
  on("client.signout", (d) => {
    activity.push("conn", `Signed out${d.by ? ` from ${d.by}` : ""}`);
    clearSession();
    setTimeout(() => location.reload(), 200);
  });
  // Report tab, page, profile and look as they change (debounced; only while connected).
  let t = null;
  effect(() => {
    const v = view();
    if (conn.value !== "online") return;
    clearTimeout(t);
    t = setTimeout(() => request("relay.clientState", { view: v }).catch(() => {}), 400);
  });
}
