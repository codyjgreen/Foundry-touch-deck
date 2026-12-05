// Keyboard shortcuts for a laptop beside Foundry. One list drives both the handler and the help text.
import { signal } from "@preact/signals";
import { setTab, rollPrefs, setRollPrefs, state, act, deckEditing } from "../store.js";
import { shortcutFor } from "./shortcutKeys.js";
export { SHORTCUTS } from "./shortcutKeys.js";

/** Opens Status from anywhere (the header owns the drawer; "help" scrolls to How the deck works). */
export const statusRequest = signal(null); // null | "status" | "help"

const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function startShortcuts() {
  document.addEventListener("keydown", (e) => {
    const p = rollPrefs.value;
    const r = shortcutFor(e, {
      typing: typing(document.activeElement), editing: deckEditing.value,
      drawerOpen: !!document.querySelector("[role=dialog]"),
      combatStarted: !!state.value.combat?.started, mode: p.mode, rollMode: p.rollMode,
    });
    if (!r) return;
    e.preventDefault();
    if (r.tab) setTab(r.tab);
    if (r.action) act(r.action, {});
    if (r.roll) setRollPrefs(r.roll);
    if (r.status) statusRequest.value = r.status;
  });
}
