// Group damage with saves: one damage roll, every target's save, a table the GM can adjust, one Apply.
// Pure helpers plus the drawer's signal (no store import, so node tests can use them).
import { signal } from "@preact/signals";

/**
 * What the drawer is working on, or null when closed:
 * { src: {parts, total, heal, who:{ids, uuids, names}, save, label}, prep, rows, result, undoId }
 */
export const groupDamage = signal(null);
/** The last damage batch that can be undone (survives closing the drawer): { undoId, label, at }. */
export const lastDamageUndo = signal(null);

export const ON_SAVE = [
  { value: "half", label: "Half" },
  { value: "none", label: "None" },
  { value: "full", label: "Full" },
];
/** PF2e basic saves: degrees of success decide it (crit success none, success half, failure full, crit failure double). */
export const ON_SAVE_PF2E = [{ value: "basic", label: "Basic" }, ...ON_SAVE];

/** Outcomes in tap order, and how each reads on its chip. */
export const OUTCOMES = ["critFailure", "failure", "success", "critSuccess"];
export const OUTCOME_LABEL = { critSuccess: "Crit pass", success: "Pass", failure: "Fail", critFailure: "Crit fail" };
export const passed = (o) => o === "success" || o === "critSuccess";

/** Damage multiplier for a row's save result: a failure takes it all; a success depends on the spell. */
export function multiplierFor(outcome, onSave = "half") {
  if (onSave === "basic") return { critSuccess: 0, success: 0.5, failure: 1, critFailure: 2 }[outcome] ?? 1;
  if (!passed(outcome)) return 1;
  return onSave === "none" ? 0 : onSave === "full" ? 1 : 0.5;
}

/** Table rows from damage.prepare's answer. A row with no roll counts as failed (takes full damage). */
export function rowsFromPrep(prep) {
  const onSave = prep?.save?.onSave ?? "half";
  return (prep?.rows ?? []).map((r) => {
    const outcome = r.save?.outcome ?? null;
    return { ...r, outcome, multiplier: prep?.save ? multiplierFor(outcome, onSave) : 1, override: null };
  });
}

/** Points this row will take: the typed amount, else the module's estimate (resistances), else plain maths. */
export function rowAmount(row, total) {
  if (row.override != null && row.override !== "") return Math.max(0, Math.floor(Number(row.override) || 0));
  const m = row.multiplier;
  const est = row.estimate ?? {};
  const known = m === 1 ? est.full : m === 0.5 ? est.half : m === 2 ? est.double : m === 0 ? 0 : null;
  return known ?? Math.floor(Math.abs(total) * m);
}

/**
 * Tap the Pass/Fail chip: flip pass ↔ fail and reset the multiplier (and any typed amount) to match.
 * Basic saves step through all four degrees: crit fail → fail → pass → crit pass → crit fail.
 */
export function toggleOutcome(row, onSave = "half") {
  let outcome;
  if (onSave === "basic") outcome = OUTCOMES[(OUTCOMES.indexOf(row.outcome) + 1) % OUTCOMES.length] ?? "failure";
  else outcome = passed(row.outcome) ? "failure" : "success";
  return { ...row, outcome, multiplier: multiplierFor(outcome, onSave), override: null };
}

/** Set a row's multiplier by hand (Half / Double toggle): pressing the active one goes back to the save's. */
export function toggleMultiplier(row, m, onSave = "half", hasSave = true) {
  const base = hasSave ? multiplierFor(row.outcome, onSave) : 1;
  return { ...row, multiplier: row.multiplier === m ? base : m, override: null };
}

/** True when the creature shrugs it off (immunity): the estimate is 0 though the damage isn't. */
export const isImmune = (row, total) => row.override == null && row.multiplier > 0 && row.estimate?.full === 0 && Math.abs(total) > 0;

export const sumRows = (rows, total) => rows.reduce((n, r) => n + rowAmount(r, total), 0);

/** The damage.applyRows request for these rows. */
export function applyPayload(src, rows) {
  return {
    parts: src.parts?.length ? src.parts : undefined,
    amount: src.total,
    heal: !!src.heal,
    rows: rows.map((r) => ({
      tokenId: r.tokenId ?? undefined, uuid: r.tokenId ? undefined : r.uuid ?? undefined, name: r.name,
      multiplier: r.multiplier, override: r.override == null || r.override === "" ? undefined : Math.max(0, Math.floor(Number(r.override) || 0)),
    })),
  };
}

/** The save to start with: the roll's own (spell DC), else the last one used, else the first ability with no DC. */
export function initialSave(src, saveOptions = [], last = null, system = null) {
  if (src?.heal) return null;
  const s = src?.save;
  if (s?.abilities?.length) return { key: s.abilities[0], dc: s.dc ?? null, onSave: s.onSave ?? "half", from: s.item ?? null, guessed: !!s.guessed };
  const pf2e = system === "pf2e";
  const key = last?.key && saveOptions.some((o) => o.key === last.key) ? last.key
    : saveOptions.find((o) => o.key === (pf2e ? "reflex" : "dex"))?.key ?? saveOptions[0]?.key ?? null;
  const onSave = last?.onSave && (pf2e || last.onSave !== "basic") ? last.onSave : pf2e ? "basic" : "half";
  return key ? { key, dc: last?.dc ?? null, onSave, from: null, guessed: false } : null;
}

/** "Seraphine 30 → 26" lines for the results list. */
export function resultLine(a) {
  return `${a.name}${a.dealt != null ? `: −${a.dealt}` : ""}${a.hp ? ` → ${a.hp[0]}/${a.hp[1]}${a.hp[2] ? ` (+${a.hp[2]} temp)` : ""}` : ""}`;
}

/** HP after this row is applied: damage eats temp HP first and stops at 0; healing stops at max. */
export function hpAfter([value, max, temp = 0], amount, heal = false) {
  if (heal) return Math.min(max, value + amount);
  return Math.max(0, value - Math.max(0, amount - (temp ?? 0)));
}

/**
 * A player's own save came back (Party roll request, "party.rollResult"): fill in that character's row. Pure.
 * res: { actorId, total?, declined?, offline?, error? }. With a DC the row passes or fails by itself; without
 * one it shows the total and the GM sets Pass/Fail. Declined / left: the row stops waiting (GM can roll it).
 */
export function applyPlayerSave(rows, res, dc, onSave = "half") {
  return rows.map((r) => {
    if (!r.ask || r.actorId !== res.actorId) return r;
    if (typeof res.total !== "number") return { ...r, ask: false, error: res.offline ? "Player left: roll it here" : res.declined ? "Player didn't roll: roll it here" : res.error ?? "No answer" };
    const outcome = dc == null ? null : res.total >= dc ? "success" : "failure";
    return { ...r, ask: false, error: null, save: { total: res.total, outcome, byPlayer: true }, outcome, multiplier: multiplierFor(outcome, onSave), override: null };
  });
}
