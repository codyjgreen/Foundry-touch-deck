// Applying rolled damage/healing from the deck: to the GM's targets, else the selected tokens.
import { state, act } from "../store.js";

/** Who "apply" will hit right now: { ids, names, to: "targets" | "selected" | null }. */
export function applyRecipients() {
  const s = state.value;
  if (s.targets?.length) return { ids: s.targets.map((t) => t.id), names: s.targets.map((t) => t.name), to: "targets" };
  if (s.selected?.length) return { ids: s.selected.map((t) => t.tokenId), names: s.selected.map((t) => t.name), to: "selected" };
  return { ids: [], names: [], to: null };
}

/** parts: [{ total, type, properties }] from a damage roll (keeps resistances); falls back to `total`. */
export function applyDamage({ parts, total, multiplier = 1, heal = false }) {
  const { ids } = applyRecipients();
  return act("targets.damage", { tokenIds: ids, parts, amount: total, multiplier, heal }, {
    success: (d) => d.applied.map((a) => `${a.name}: ${heal ? "+" : "−"}${d.total}${a.hp ? ` → ${a.hp.value}/${a.hp.max}` : ""}`).join(" · "),
  });
}
