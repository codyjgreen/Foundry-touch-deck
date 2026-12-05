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
