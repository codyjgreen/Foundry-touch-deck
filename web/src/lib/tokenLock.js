// Lock the Token tab to one token on this device, so clicking other tokens in Foundry doesn't switch it.
// The lock is per device (localStorage). While it's on, the deck asks Foundry to keep sending that token's card
// (module watch.js, state "watched") even when it isn't selected.

import { signal, effect } from "@preact/signals";

export const LOCK_KEY = "ftd.tokenLock";
export const WATCH_EVERY_MS = 60_000; // Foundry forgets an ask after 3 minutes

const read = (storage) => { try { const v = JSON.parse(storage?.getItem(LOCK_KEY) ?? "null"); return v?.tokenId && v?.sceneId ? v : null; } catch { return null; } };

/** { tokenId, sceneId, name } or null. */
export const tokenLock = signal(read(globalThis.localStorage));

export function setTokenLock(t, storage = globalThis.localStorage) {
  tokenLock.value = t ? { tokenId: t.tokenId, sceneId: t.sceneId, name: t.name ?? "" } : null;
  try { if (tokenLock.value) storage?.setItem(LOCK_KEY, JSON.stringify(tokenLock.value)); else storage?.removeItem(LOCK_KEY); } catch { /* private mode */ }
}

/**
 * The locked token's card from the deck state, and where things stand. Pure.
 * → null (no lock) | { status: "ok", card } | { status: "loading" } | { status: "gone" } | { status: "otherScene" }
 */
export function lockedCard(s, lock) {
  if (!lock) return null;
  if (!s?.scene || s.scene.id !== lock.sceneId) return { status: "otherScene" };
  const card = (s.selected ?? []).find((x) => x.tokenId === lock.tokenId) ?? (s.watched ?? []).find((x) => x.tokenId === lock.tokenId);
  if (card) return { status: "ok", card };
  if (!(s.tokens ?? []).some((x) => x.id === lock.tokenId)) return { status: "gone" };
  return { status: "loading" };
}

/**
 * Keep Foundry sending the locked token's card: ask now, whenever the lock, the scene or the Foundry connection
 * changes, and every minute while it's on. deps: { tokenLock, state, bridge (signals), send(action, params) }.
 */
export function startTokenLockWatch({ lock = tokenLock, state, bridge, send, every = WATCH_EVERY_MS }) {
  let timer = null;
  const ask = () => {
    const l = lock.peek();
    if (!l || !bridge.peek()?.online || state.peek()?.scene?.id !== l.sceneId) return;
    Promise.resolve().then(() => send("token.watch", { tokenIds: [l.tokenId] })).catch(() => { /* next round tries again */ });
  };
  const stop = effect(() => {
    const l = lock.value;
    const online = bridge.value?.online;
    const sceneId = state.value?.scene?.id;
    clearInterval(timer);
    timer = null;
    if (!l || !online || sceneId !== l.sceneId) return;
    ask();
    timer = setInterval(ask, every);
  });
  return () => { stop(); clearInterval(timer); };
}
