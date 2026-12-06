// Applying rolled damage/healing from the deck: to the roll's own targets, else the GM's targets,
// else the selected tokens (see recipients.js).
import { state, act, toast } from "../store.js";
import { request } from "../net/socket.js";
import { pickRecipients, recipientsLabel } from "./recipients.js";
import { lastDamageUndo } from "./groupDamage.js";
import { undoPlan, runUndo, undoText } from "./undo.js";

export { recipientsLabel };

/**
 * Who "apply" will hit right now for a roll: { ids, uuids, names, to: "roll" | "targets" | "selected" | null, self }.
 * rollTargets: the chat message's targets ([{ tokenId, uuid, name }]); speakerTokenId: who rolled it.
 */
export function applyRecipients({ rollTargets, speakerTokenId } = {}) {
  const s = state.value;
  return pickRecipients({ rollTargets, targets: s.targets, selected: s.selected, speakerTokenId });
}

/** parts: [{ total, type, properties }] from a damage roll (keeps resistances); falls back to `total`. */
export async function applyDamage({ parts, total, multiplier = 1, heal = false, who }) {
  const { ids, uuids } = who ?? applyRecipients();
  return applyWithUndo({ tokenIds: ids, uuids, parts, amount: total, multiplier, heal });
}

/** targets.damage, then a toast with the new HP and an Undo button. */
export async function applyWithUndo(params) {
  const d = await act("targets.damage", params);
  if (!d) return d;
  const text = d.applied.map((a) => `${a.name}: ${params.heal ? "+" : "−"}${d.total}${a.hp ? ` → ${a.hp.value}/${a.hp.max}` : ""}`).join(" · ");
  const sign = params.heal ? "+" : "−";
  const short = d.applied.length === 1 ? `${d.applied[0].name} ${sign}${d.total}` : `${sign}${d.total} to ${d.applied.length} targets`;
  if (d.undoId) lastDamageUndo.value = { undoId: d.undoId, label: short, full: text, at: Date.now() };
  toast(text, "ok", 8000, d.undoId ? { label: "Undo", run: () => undoDamage(d.undoId) } : null);
  return d;
}

/** Put HP back; tells the GM who was skipped because their HP changed since. */
export async function undoDamage(undoId, force = false) {
  try {
    const u = await request("damage.undo", { undoId, force });
    if (!u.undoId && lastDamageUndo.value?.undoId === undoId) lastDamageUndo.value = null;
    if (u.skipped.length) {
      toast(`Skipped ${u.skipped.map((x) => x.name).join(", ")}: HP changed since.`, "info", 6000, u.undoId ? { label: "Undo anyway", run: () => undoDamage(undoId, true) } : null);
    } else toast(`Undone: ${u.restored.map((x) => `${x.name}${x.hp ? ` ${x.hp[0]}/${x.hp[1]}` : ""}`).join(" · ")}`, "ok", 2400);
    return u;
  } catch (e) { toast(e.message, "error", 4000); return null; }
}

/**
 * A toast for a tap that changed a creature, with Undo when Foundry can put it back (HP, conditions).
 * HP changes also become the "Undo: …" button for two minutes. Condition undos are sent straight away or not at
 * all (never held for later), and only on the scene they were made on.
 */
export function toastWithUndo(text, action, data, ms = 8000) {
  const plan = undoPlan(action, data, { sceneId: state.value.scene?.id ?? null });
  if (plan?.kind === "hp") lastDamageUndo.value = { undoId: plan.undoId, label: text, full: text, at: Date.now() };
  const run = async () => {
    const r = await runUndo(plan, { undoHp: (id) => undoDamage(id), send: (a, p) => request(a, p), sceneId: state.value.scene?.id ?? null });
    if (plan.kind === "condition") { const t = undoText(text, r); toast(t.text, t.kind, t.kind === "ok" ? 2000 : 5000); }
  };
  toast(text, "ok", plan ? ms : 1400, plan ? { label: "Undo", run } : null);
}
