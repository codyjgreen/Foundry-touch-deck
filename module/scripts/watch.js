// Locked tokens: a deck can lock its Token tab to one token, so clicking other tokens in Foundry doesn't
// switch it. The deck then needs that token's full card (HP, attacks, conditions) even though it isn't
// selected, so it asks for it here ("token.watch") and repeats the ask while the lock is on. Asks expire, so a
// deck that goes away stops costing anything.

import { stringList } from "./errors.js";

export const WATCH_MS = 3 * 60_000; // decks re-ask every minute
const MAX = 8;
const watched = new Map(); // tokenId -> expires at

/** The token ids some deck still wants, oldest asks dropped. */
export function watchedIds(now = Date.now()) {
  for (const [id, exp] of watched) if (exp <= now) watched.delete(id);
  return new Set(watched.keys());
}

/** Record an ask (pure apart from the shared map; exported for tests). */
export function watch(tokenIds, now = Date.now()) {
  for (const id of stringList(tokenIds, "tokenIds", MAX)) watched.set(id, now + WATCH_MS);
  // Keep the map small: if many decks ask for many tokens, the soonest-expiring go first.
  if (watched.size > MAX * 4) [...watched.entries()].sort((a, b) => a[1] - b[1]).slice(0, watched.size - MAX * 4).forEach(([id]) => watched.delete(id));
  return [...watchedIds(now)];
}

export const WATCH_ACTIONS = {
  /** Keep sending these tokens' full cards (state "watched") for the next few minutes. */
  "token.watch": ({ tokenIds = [] } = {}) => {
    const ids = watch(tokenIds);
    Hooks.callAll("foundry-touch-deck.refresh", "selected");
    return { watching: ids.length };
  },
};
