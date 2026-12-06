// Undo for taps that change a creature: HP (Foundry remembers the HP before, see damage.undo, and skips anyone
// whose HP changed since) and conditions (flipped back on exactly the creatures that changed, on the same scene).
// Pure apart from the injected functions.

/**
 * How to undo what `action` just did, from Foundry's answer, or null when there's nothing to undo.
 * Returns { kind: "hp", undoId } or { kind: "condition", sceneId, steps: [{ action, params }] }.
 */
export function undoPlan(action, data, { sceneId = null } = {}) {
  if (!data) return null;
  if ((action === "actor.hp" || action === "targets.damage") && data.undoId) return { kind: "hp", undoId: data.undoId };
  if (action === "actor.condition" && Array.isArray(data.changed) && data.changed.length && data.statusId) {
    return { kind: "condition", sceneId, steps: data.changed.map((ref) => ({ action: "actor.condition", params: { ...ref, statusId: data.statusId, on: !data.on } })) };
  }
  return null;
}

/**
 * Run an undo plan. HP goes through undoHp(undoId) (it reports its own outcome). Conditions go through
 * send(action, params), which must not hold taps for later (an undo sent late could undo something newer), and
 * only on the scene they were made on. Returns { done, failed, skipped, reason }.
 */
export async function runUndo(plan, { undoHp, send, sceneId = null }) {
  if (!plan) return { done: 0, failed: 0, skipped: 0, reason: "nothing" };
  if (plan.kind === "hp") { await undoHp(plan.undoId); return { done: 1, failed: 0, skipped: 0 }; }
  if (plan.sceneId && sceneId !== plan.sceneId) return { done: 0, failed: 0, skipped: plan.steps.length, reason: "scene" };
  let done = 0, failed = 0;
  for (const s of plan.steps) {
    try { await send(s.action, s.params); done++; } catch { failed++; }
  }
  return { done, failed, skipped: 0 };
}

/** The toast after a condition undo. */
export function undoText(text, r) {
  if (r.reason === "scene") return { text: "Not undone: the scene has changed since.", kind: "info" };
  if (!r.failed) return { text: `Undone: ${text}`, kind: "ok" };
  if (!r.done) return { text: `Couldn't undo ${text}. Check Foundry.`, kind: "error" };
  return { text: `Partly undone (${r.done} of ${r.done + r.failed}). Check Foundry.`, kind: "info" };
}
