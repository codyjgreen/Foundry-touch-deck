// Held taps (sent late, after the deck was offline) carry what they were meant for in params._expect: only the
// parts that matter for that action, out of { sceneId, combat: "id:round:turn" | null, selected: "ids in order",
// targets: "ids,sorted" }. Foundry checks them against the game right now, so a late "next turn" or "damage" can't
// land on a different turn or token. Pure: the caller passes in the current values.

import { ActionError } from "./errors.js";

/** The current context in the deck's format (selected keeps its order, capped at 8 as in the deck's state). */
export function currentContext({ sceneId = null, combat = null, selectedIds = [], targetIds = [] }) {
  return {
    sceneId: sceneId ?? null,
    combat: combat ? `${combat.id}:${combat.round}:${combat.turn}` : null,
    selected: selectedIds.slice(0, 8).map((x) => x ?? "").join(","),
    targets: targetIds.map((x) => x ?? "").sort().join(","),
  };
}

const WORDS = { sceneId: "the scene", combat: "the turn", selected: "the selected tokens", targets: "the targets" };

/** Throws STALE when a held tap's context no longer matches; returns the params without _expect. */
export function checkExpect(params, now) {
  if (!params || typeof params !== "object" || !("_expect" in params)) return params;
  const { _expect: want, ...rest } = params;
  if (!want || typeof want !== "object" || Array.isArray(want) || Object.keys(want).some((k) => !(k in WORDS))) {
    throw new ActionError("BAD_PARAMS", "Held tap context is malformed.");
  }
  const changed = Object.keys(want).filter((k) => (want[k] ?? null) !== (now[k] ?? null));
  if (changed.length) throw new ActionError("STALE", `Not sent: ${changed.map((k) => WORDS[k]).join(", ")} changed while the deck was offline.`);
  return rest;
}
