// Optional module integrations. Every function degrades gracefully when the module is absent.
import { isActive, flagGroup } from "./compat.js";

// ---- Tagger ---------------------------------------------------------------
export const hasTagger = () => isActive("tagger") && !!globalThis.Tagger;
export function tagsOf(doc) {
  const tags = hasTagger() ? (Tagger.getTags(doc) ?? []) : [];
  return [...new Set([...tags, ...flagGroup(doc)])];
}
/** Documents of `type` on the current scene carrying `tag` (Tagger tag or deck group flag). */
export function docsWithTag(tag, collection) {
  const needle = String(tag).toLowerCase();
  return collection.filter((d) => tagsOf(d).some((t) => t.toLowerCase() === needle));
}

// ---- Monk's Active Tiles --------------------------------------------------
export const hasMatt = () => isActive("monks-active-tiles");
export const isActiveTile = (tile) => {
  const f = tile.flags?.["monks-active-tiles"];
  return !!f && Array.isArray(f.actions) && f.actions.length > 0;
};
export async function triggerTile(tileDoc) {
  if (!hasMatt()) throw new Error("Monk's Active Tiles is not active");
  if (typeof tileDoc.trigger !== "function") throw new Error("This Monk's Active Tiles version has no trigger API");
  const tokens = canvas.tokens.controlled.map((t) => t.document);
  return tileDoc.trigger({ tokens, method: "trigger", userId: game.user.id });
}

// ---- Sequencer -------------------------------------------------------------
export const hasSequencer = () => isActive("sequencer") && !!globalThis.Sequence;
export async function playEffect({ file, preset, at = "selected", x, y, scale = 1, name, persist = false, duration }) {
  if (!hasSequencer()) throw new Error("Sequencer is not active");
  if (!file && !preset) throw new Error("Give a file (database path or URL) or a preset name");
  let locations;
  if (at === "target") locations = [...game.user.targets];
  else if (at === "point") locations = [{ x: Number(x), y: Number(y) }];
  else locations = canvas.tokens.controlled;
  if (!locations.length) throw new Error(at === "target" ? "No targets" : "Select a token first");
  const seq = new Sequence();
  for (const loc of locations) {
    let fx = seq.effect();
    if (preset) fx = fx.preset(preset);
    if (file) fx = fx.file(file);
    fx = fx.atLocation(loc).scale(Number(scale) || 1);
    if (name) fx = fx.name(name);
    if (persist) fx = fx.persist();
    if (duration) fx = fx.duration(Number(duration));
  }
  await seq.play();
  return { played: locations.length };
}
export async function stopEffects({ name } = {}) {
  if (!hasSequencer()) throw new Error("Sequencer is not active");
  return name ? Sequencer.EffectManager.endEffects({ name }) : Sequencer.EffectManager.endAllEffects();
}

// ---- Monk's TokenBar -------------------------------------------------------
export const hasTokenBar = () => isActive("monks-tokenbar") && !!game.MonksTokenBar;
export async function requestGroupRoll({ request, dc, silent = false, fastForward = false, rollMode, flavor }) {
  if (!hasTokenBar()) throw new Error("Monk's TokenBar is not active");
  const tokens = canvas.tokens.controlled.length ? canvas.tokens.controlled : undefined; // undefined = TokenBar's own list
  await game.MonksTokenBar.requestRoll(tokens, {
    request, dc: dc != null ? Number(dc) : undefined, showdc: dc != null, silent, fastForward, flavor,
    rollmode: { public: "roll", gm: "gmroll", blind: "blindroll", self: "selfroll" }[rollMode] ?? undefined,
  });
  return { requested: request };
}

export function capabilities() {
  return {
    tagger: hasTagger(),
    matt: hasMatt(),
    sequencer: hasSequencer(),
    tokenbar: hasTokenBar(),
    midi: isActive("midi-qol"),
    monksJournal: isActive("monks-enhanced-journal"),
  };
}
