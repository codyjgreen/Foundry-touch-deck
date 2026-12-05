// Combat helpers shared by the Token tab tracker and live deck keys. Pure (no store import).

/**
 * Who Foundry's "Next turn" will land on, mirroring Combat#nextTurn / #nextRound (v13):
 * - later in the order: the next combatant, skipping defeated ones only when the core
 *   "Skip Defeated" setting is on (c.skipDefeated);
 * - past the end: a new round starts at the top (first non-defeated one when skipping;
 *   Foundry falls back to the top if everyone is defeated).
 * Downed (0 HP) but not defeated combatants are NOT skipped, because Foundry doesn't skip them.
 * Returns the combatant, or null when combat hasn't started.
 */
export function nextUp(c) {
  const list = c?.combatants ?? [];
  if (!c?.started || !list.length) return null;
  const i = list.findIndex((x) => x.id === c.current);
  const skip = !!c.skipDefeated;
  for (let j = i + 1; j < list.length; j++) if (!skip || !list[j].defeated) return list[j];
  if (!skip) return list[0];
  return list.find((x) => !x.defeated) ?? list[0];
}

/**
 * Tokens that share a name ("Goblin" ×6), for the quick-pick chips: [{ name, tokens: [{ ...token, n }] }],
 * numbered in scene order like the picker's "Goblin #3", biggest groups first. PCs and single tokens are left out.
 */
export function duplicateGroups(tokens = []) {
  const by = new Map();
  for (const t of tokens) {
    if (t.pc) continue;
    if (!by.has(t.name)) by.set(t.name, []);
    by.get(t.name).push(t);
  }
  return [...by]
    .filter(([, list]) => list.length > 1)
    .map(([name, list]) => ({ name, tokens: list.map((t, i) => ({ ...t, n: i + 1 })) }))
    .sort((a, b) => b.tokens.length - a.tokens.length || a.name.localeCompare(b.name));
}

/** "ok" | "hurt" | "bad" | "down" for a compact [value, max] HP, or null when unknown. */
export function hpBand(hp) {
  if (!hp || !hp[1]) return null;
  const f = hp[0] / hp[1];
  return f <= 0 ? "down" : f <= 0.25 ? "bad" : f <= 0.5 ? "hurt" : "ok";
}
