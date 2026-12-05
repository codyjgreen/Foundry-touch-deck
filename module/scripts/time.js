// World time as text, from whichever calendar module is running (no other module imports: state.js uses it).
import { isActive } from "./compat.js";

// ---- world time ---------------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, "0");
/** Plain fallback when no calendar can format: "Day 3 · 14:05". */
function plainTime(t) {
  const s = Math.max(0, Math.floor(t));
  return `Day ${Math.floor(s / 86400) + 1} · ${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}`;
}

/** The world date as text, from whichever calendar is running: Seasons & Stars, Simple Calendar (Reborn), core. */
export function worldTime() {
  const t = Number(game.time?.worldTime ?? 0);
  const out = { worldTime: t, label: null, source: "core" };
  try {
    const ss = game.seasonsStars?.api;
    if (isActive("seasons-and-stars") && ss?.getCurrentDate) {
      const d = ss.getCurrentDate();
      const label = ss.formatDate?.(d) ?? d?.toLongString?.() ?? null;
      if (label) return { ...out, label: String(label), source: "Seasons & Stars" };
    }
  } catch { /* fall through */ }
  try {
    const sc = globalThis.SimpleCalendar?.api;
    if (sc?.timestampToDate && (isActive("foundryvtt-simple-calendar-reborn") || isActive("foundryvtt-simple-calendar"))) {
      const d = sc.timestampToDate(t);
      const f = d?.display ? `${d.display.date} · ${d.display.time}` : null;
      if (f) return { ...out, label: f, source: "Simple Calendar" };
    }
  } catch { /* fall through */ }
  try {
    const cal = game.time?.calendar;
    const label = typeof cal?.format === "function" ? cal.format(t) : null;
    // Core's default calendar prints "0000-01-01 00:10:00"; "Day 1 · 00:10" reads better at the table.
    if (label && typeof label === "string" && !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(label)) return { ...out, label };
  } catch { /* fall through */ }
  return { ...out, label: plainTime(t) };
}

