// Party roll results, whether the GM rolled for everyone or asked the players to roll their own dice
// (module requests.js). A request starts with every row waiting; "party.rollResult" events fill them in.

import { signal } from "@preact/signals";

/** The latest party roll: { label, requestId?, kind, key, results: [row], at }. Kept across tab switches. */
export const partyRoll = signal(null);

/**
 * One player's answer into the open request. Pure. Rows: { actorId, name, total?, waiting?, player?, offline?,
 * declined?, down?, error? }. Answers for another request (or after a newer one started) are ignored, and so are
 * answers for a row the GM already rolled for (byGm). offline: the player left before answering.
 */
export function applyResult(res, r) {
  if (!res || !r || res.requestId !== r.requestId) return res;
  const results = res.results.map((row) => (row.actorId !== r.actorId || row.byGm ? row : {
    actorId: row.actorId, name: row.name || r.name, player: row.player,
    total: r.total ?? null, declined: !!r.declined, offline: !!r.offline, error: r.error ?? null,
  }));
  return { ...res, results: sortRows(results) };
}

/** Highest total first; then whoever is still being waited on, then no answer. Stable otherwise. */
export function sortRows(rows) {
  const rank = (x) => (x.total != null ? 0 : x.waiting ? 1 : 2);
  return rows.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || (b[0].total ?? 0) - (a[0].total ?? 0) || a[1] - b[1]).map(([x]) => x);
}

/** How many players haven't answered yet. */
export const stillWaiting = (res) => (res?.results ?? []).filter((x) => x.waiting).length;
