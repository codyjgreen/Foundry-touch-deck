// Applying rolled damage/healing from the deck: to the roll's own targets, else the GM's targets,
// else the selected tokens (see recipients.js).
import { state, act } from "../store.js";
import { pickRecipients, recipientsLabel } from "./recipients.js";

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
export function applyDamage({ parts, total, multiplier = 1, heal = false, who }) {
  const { ids, uuids } = who ?? applyRecipients();
  return act("targets.damage", { tokenIds: ids, uuids, parts, amount: total, multiplier, heal }, {
    success: (d) => d.applied.map((a) => `${a.name}: ${heal ? "+" : "−"}${d.total}${a.hp ? ` → ${a.hp.value}/${a.hp.max}` : ""}`).join(" · "),
  });
}
