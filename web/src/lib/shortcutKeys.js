// Keyboard shortcut list and key mapping (pure: no DOM or store, so it can be tested).
export const TAB_KEYS = ["deck", "token", "party", "rolls", "scene", "journal"];
const WHO = ["public", "gm", "blind", "self"];

export const SHORTCUTS = [
  { keys: "1 – 6", does: "Switch tabs: Deck, Token, Party, Rolls, Scene, Journals" },
  { keys: "N", does: "Next turn (Shift+N: previous turn)" },
  { keys: "A / D", does: "Advantage / Disadvantage on the next roll (press again for Normal)" },
  { keys: "W", does: "Who sees rolls: Public → GM → Blind → Self" },
  { keys: "?", does: "Open this help" },
  { keys: "Esc", does: "Close a panel" },
];

/** Returns what a key press should do, or null (pure, so it can be tested). */
export function shortcutFor(e, ctx) {
  if (e.ctrlKey || e.metaKey || e.altKey || ctx.typing || ctx.editing || ctx.drawerOpen) return null;
  if (/^[1-6]$/.test(e.key)) return { tab: TAB_KEYS[Number(e.key) - 1] };
  const k = e.key.toLowerCase();
  if (k === "n" && ctx.combatStarted) return { action: e.shiftKey ? "combat.prev" : "combat.next" };
  if (k === "a" || k === "d") { const m = k === "a" ? "adv" : "dis"; return { roll: { mode: ctx.mode === m ? "normal" : m } }; }
  if (k === "w") return { roll: { rollMode: WHO[(WHO.indexOf(ctx.rollMode) + 1) % WHO.length] } };
  if (e.key === "?") return { status: "help" };
  return null;
}

