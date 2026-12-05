// Running keys: the params a key really sends (band roll settings merged in) and sequence helpers.
// Pure: no store import, so node tests can use it.
import { catalogFor } from "./catalog.js";

const ROLL_ACTIONS = new Set(["roll.check", "roll.attack", "roll.formula"]);

/** Does firing this key read the band's Adv./Disadv. and who-sees-rolls settings? */
export function usesRollPrefs(action, params) {
  if (ROLL_ACTIONS.has(action) || action === "party.roll") return true;
  return action === "sequence.run" && Array.isArray(params?.steps) && params.steps.some((s) => usesRollPrefs(s?.action, s?.params));
}

/**
 * The params a key sends. `prefs` = the band's { mode, rollMode } (consumed once per key press).
 * Rolls: the key's own settings win over the band. Party roll: the band fills only what the key leaves
 * empty ("Header setting"). Sequence: the same, step by step. Never mutates its input.
 */
export function prepParams(action, params = {}, prefs = null) {
  const p = { ...(params ?? {}) };
  if (!prefs) return p;
  if (ROLL_ACTIONS.has(action)) return { ...prefs, ...p };
  if (action === "party.roll") {
    if (!p.mode) p.mode = prefs.mode;
    if (!p.rollMode) p.rollMode = prefs.rollMode;
    return p;
  }
  if (action === "sequence.run" && Array.isArray(p.steps)) {
    p.steps = p.steps.map((s) => ({ ...s, params: prepParams(s.action, s.params, prefs) }));
  }
  return p;
}

/** What to tell the GM after a sequence: "4 of 4 steps done", "Stopped at step 3: …". */
export function sequenceToast(r, label = "") {
  const pre = label ? `${label}: ` : "";
  if (!r) return { text: `${pre}No answer from Foundry`, kind: "error" };
  if (r.ok) return { text: `${pre}${r.completed} of ${r.total} steps done`, kind: "ok" };
  const i = r.results.findIndex((x) => !x.ok);
  const why = r.results[i]?.error?.message ?? "it failed";
  if (r.stopped) return { text: `${pre}Stopped at step ${i + 1}: ${why}`, kind: "error" };
  const failed = r.results.filter((x) => !x.ok).length;
  return { text: `${pre}${r.completed} of ${r.total} steps done. Step ${i + 1} failed: ${why}${failed > 1 ? ` (and ${failed - 1} more)` : ""}`, kind: "error" };
}

/** The first party roll's totals inside a sequence result, for the results drawer. */
export function partyRollResults(r) {
  return r?.results?.find((x) => x.action === "party.roll" && x.ok && Array.isArray(x.data?.results))?.data.results ?? null;
}

/** One line for a step card: the catalog label plus the detail that tells steps apart. */
export function stepSummary(step) {
  const entry = catalogFor(step?.action, step?.params);
  const p = step?.params ?? {};
  const base = entry?.label ?? step?.action ?? "Nothing";
  const detail = p.name || p.label || p.group || p.formula || p.file || p.tag
    || (p.value != null && step.action === "scene.darkness" ? `${Math.round(p.value * 100)}%` : null)
    || (Array.isArray(p.on) ? `${p.on.length} on` : null)
    || (Array.isArray(p.tracks) ? `${p.tracks.length + (p.playlists?.length ?? 0)} to play` : null)
    || (Array.isArray(p.presets) ? (p.presets.join(", ") || "none") : null);
  return detail ? `${base}: ${detail}` : base;
}

export const MAX_STEPS = 20;
export const MAX_WAIT_S = 10;
