// Shared helpers for action handlers (actions.js and the feature registries split out of it).
// A thrown ActionError becomes `{ok:false, error:{code, message}}` in dispatch().

export class ActionError extends Error {
  constructor(code, message) { super(message ?? code); this.code = code; }
}

/** The value, or BAD_PARAMS "Missing <what>" when it is null/undefined/empty. */
export const need = (v, what) => { if (v == null || v === "") throw new ActionError("BAD_PARAMS", `Missing ${what}`); return v; };

/** The scene the GM is viewing, or NO_SCENE. */
export const sceneOrThrow = () => canvas?.scene ?? (() => { throw new ActionError("NO_SCENE", "No scene is being viewed on the GM client"); })();

/** Resolve an on/off param: "toggle" (or missing) flips `cur`, anything else is coerced to a boolean. */
export const toggle = (cur, want) => (want === "toggle" || want == null ? !cur : !!want);

/** A list param that must be an array of strings (ids, names). Missing = []. */
export function stringList(v, what, max = 500) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new ActionError("BAD_PARAMS", `${what} must be a list of strings`);
  return v.slice(0, max);
}
