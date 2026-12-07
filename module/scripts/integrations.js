// Optional module integrations. Every function degrades gracefully when the module is absent.
import { isActive, flagGroup } from "./compat.js";
import { ActionError } from "./errors.js";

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
const SOUND_EXT = /\.(ogg|mp3|wav|flac|m4a|opus)(\?|$)/i;
/** First file path behind a Sequencer database entry (entries can be arrays, ranges or variant maps). */
function firstFile(v, depth = 0) {
  if (depth > 4 || v == null) return null;
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return firstFile(v[0], depth + 1);
  if (typeof v === "object") return firstFile(v.file ?? Object.values(v)[0], depth + 1);
  return null;
}
/** Is this database path (or URL) a sound rather than a visual effect? */
export function isSoundPath(path) {
  if (SOUND_EXT.test(path)) return true;
  try { return SOUND_EXT.test(firstFile(Sequencer.Database.getEntry(path, { softFail: true })) ?? ""); } catch { return false; }
}
/** Search the Sequencer database (JB2A, psfx, …): [{ path, sound }], best matches first. */
export function searchEffects({ query = "", limit = 60, under } = {}) {
  if (!hasSequencer()) throw new Error("Sequencer is not active");
  const all = Sequencer.Database.publicFlattenedSimpleEntries ?? [];
  const words = String(query).toLowerCase().split(/[\s._-]+/).filter(Boolean);
  const root = under ? `${String(under).toLowerCase()}.` : "";
  const hits = [];
  for (const p of all) {
    const lp = p.toLowerCase();
    if (root && !lp.startsWith(root)) continue;
    if (words.every((w) => lp.includes(w))) hits.push(p);
    if (hits.length >= 2000) break;
  }
  hits.sort((a, b) => a.length - b.length || a.localeCompare(b)); // shorter = more general first
  return { total: hits.length, results: hits.slice(0, Math.min(200, Number(limit) || 60)).map((path) => ({ path, sound: isSoundPath(path) })) };
}
// Effects that suit a mood (a scene's feel, not a spell hit), found by name so they work with JB2A free,
// JB2A Patreon or any other pack. Each match is a "family" to browse into: jb2a.fog_cloud, jb2a.magic_circle…
export const MOOD_FX_GROUPS = [
  { label: "Fog, mist and smoke", words: ["fog", "mist", "smoke", "haze", "steam"] },
  { label: "Darkness and shadow", words: ["darkness", "shadow", "shadows", "gloom"] },
  { label: "Fire and embers", words: ["fire", "flame", "flames", "ember", "embers", "torch", "bonfire", "campfire", "brazier", "candle"] },
  { label: "Magic circles and runes", words: ["circle", "glyph", "rune", "runes", "sigil", "ward"] },
  { label: "Auras and energy", words: ["aura", "energy", "field", "orb", "glow"] },
  { label: "Weather", words: ["rain", "raindrops", "snow", "snowflake", "storm", "lightning", "wind", "whirlwind", "sleet", "hail", "cloud", "clouds"] },
  { label: "Portals and spirits", words: ["portal", "portals", "spirit", "spirits", "ghost", "fairy", "wisp"] },
];
// A part with one of these words is a spell hit, an attack or a placement marker, not a mood.
const NOT_MOOD = new Set(["template", "templates", "attack", "bolt", "ball", "weapon", "daggers", "dagger", "step", "strike", "chain", "drop", "firework", "fireball",
  "ray", "beam", "projectile", "missile", "arrow", "breath", "cone", "line", "slash", "impact", "explosion", "guardians", "marker", "ui", "cast", "shield", "token", "tmfx", "zoning"]);

/**
 * One level of the effects database, for drop-downs: what comes after `prefix` (["jb2a"] → fog_cloud,
 * magic_circle…). Pure. → { prefix, children: [{ name, path, count, leaf, sound }] }, sorted by name
 * (numbers in order). A child that is a complete effect has leaf: true.
 */
export function effectChildren(paths, prefix = []) {
  const depth = prefix.length;
  const head = prefix.length ? `${prefix.join(".")}.` : "";
  const kids = new Map();
  for (const p of paths) {
    if (head && !p.startsWith(head)) continue;
    const parts = p.split(".");
    if (parts.length <= depth) continue;
    const name = parts[depth];
    const k = kids.get(name) ?? { name, path: [...prefix, name].join("."), count: 0, leaf: false, sound: false };
    k.count++;
    if (parts.length === depth + 1) { k.leaf = true; k.sound = isSoundPath(p); }
    kids.set(name, k);
  }
  return [...kids.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/**
 * Families of effects for each mood group (with the number of effects in each). Words are matched whole
 * ("misty step" isn't mist), each path is read once, and sounds are checked once per family, so a library
 * the size of JB2A Patreon stays fast.
 */
export function moodEffectGroups(paths, groups = MOOD_FX_GROUPS, perGroup = 12) {
  const byWord = new Map();
  groups.forEach((g, gi) => { for (const w of g.words) if (!byWord.has(w)) byWord.set(w, gi); });
  const fams = groups.map(() => new Map()); // per group: family path → { count, first }
  for (const p of paths) {
    const parts = p.split(".");
    for (let n = 1; n < parts.length; n++) {
      const words = parts[n].toLowerCase().split(/[_\s-]+/);
      const gi = words.map((w) => byWord.get(w)).find((x) => x != null);
      if (gi == null) continue;
      // The family is the path up to the part that names the thing; spell hits and markers are left out.
      if (words.some((w) => NOT_MOOD.has(w)) || parts.slice(1, n).some((x) => x.toLowerCase().split(/[_\s-]+/).some((w) => NOT_MOOD.has(w)))) break;
      const path = parts.slice(0, n + 1).join(".");
      const f = fams[gi].get(path) ?? { count: 0, first: p };
      f.count++;
      fams[gi].set(path, f);
      break;
    }
  }
  return groups.map((g, gi) => {
    const families = [...fams[gi]].filter(([, f]) => !isSoundPath(f.first))
      .map(([path, f]) => ({ path, count: f.count, name: path.split(".").at(-1).replace(/_/g, " ") }))
      .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path)).slice(0, perGroup);
    // Same name from different places (jb2a.smoke, jb2a.particles.smoke): say where each is from.
    const dup = new Set(families.filter((f, i) => families.findIndex((x) => x.name === f.name) !== i).map((f) => f.name));
    for (const f of families) if (dup.has(f.name)) f.name = `${f.name} (${f.path.split(".").slice(1, -1).join(" ").replace(/_/g, " ") || f.path.split(".")[0]})`;
    families.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { label: g.label, families };
  }).filter((g) => g.families.length);
}

/** fx.browse: the drop-downs' next level, and (at the top) the mood suggestions. */
export function browseEffects({ prefix = "", suggest = false } = {}) {
  if (!hasSequencer()) throw new Error("Sequencer is not active");
  const all = Sequencer.Database.publicFlattenedSimpleEntries ?? [];
  const parts = String(prefix ?? "").split(".").filter(Boolean);
  const out = { prefix: parts.join("."), children: effectChildren(all, parts) };
  if (suggest) out.suggestions = moodEffectGroups(all);
  return out;
}

/** Top-level database packs, e.g. ["jb2a", "psfx"], for the browser's filter. */
export function effectRoots() {
  if (!hasSequencer()) return [];
  const roots = new Set();
  for (const p of Sequencer.Database.publicFlattenedSimpleEntries ?? []) { roots.add(p.split(".")[0]); if (roots.size > 20) break; }
  return [...roots];
}

export async function playEffect({ file, preset, sound, at = "selected", x, y, scale = 1, name, persist = false, duration }) {
  if (!hasSequencer()) throw new Error("Sequencer is not active");
  if (!file && !preset && !sound) throw new Error("Give a file (database path or URL), a preset name or a sound");
  // A database sound on its own: just play it.
  const soundOnly = !preset && (file ? isSoundPath(file) : !!sound);
  if (soundOnly) { const s = new Sequence(); s.sound().file(file ?? sound); await s.play(); return { played: 1, sound: true }; }
  let locations;
  if (at === "target") locations = [...game.user.targets];
  else if (at === "point") locations = [{ x: Number(x), y: Number(y) }];
  else if (at === "center") {
    // Middle of the scene's map area (moods use this so no token needs to be selected).
    const r = canvas.dimensions?.sceneRect ?? { x: 0, y: 0, width: canvas.dimensions?.width ?? 0, height: canvas.dimensions?.height ?? 0 };
    locations = [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }];
  }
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
  if (sound) seq.sound().file(sound);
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
  // Without fast-forward, TokenBar only opens its own "Request Roll" window on the GM's screen.
  return { requested: request, note: silent || fastForward ? null : "Opened Monk's TokenBar's roll request in Foundry: send it from there." };
}

// ---- DFReds Convenient Effects --------------------------------------------
const DFREDS_ID = "dfreds-convenient-effects";
export const hasDfreds = () => isActive(DFREDS_ID) && typeof game.modules.get(DFREDS_ID)?.api?.addEffect === "function";
const dfreds = () => (hasDfreds() ? game.modules.get(DFREDS_ID).api : null);

/** The convenient-effect library as [{ id, name, img }] (ids are "dfreds:<name>"). Empty when the module is off. */
export function convenientEffects() {
  let list;
  try { list = dfreds()?.findEffects?.(); } catch (e) { console.warn("Touch Deck | could not read convenient effects", e); return []; }
  const out = [];
  const seen = new Set();
  for (const entry of list ?? []) {
    // Current versions return the effects themselves; older ones return folders of effects.
    for (const e of Array.isArray(entry?.effects) ? entry.effects : [entry]) {
      const name = e?.name;
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({ id: `dfreds:${name}`, name, img: e.img ?? e.icon ?? null });
    }
  }
  return out;
}

/** Is this convenient effect on the actor right now? */
export function convenientEffectApplied(name, uuid) {
  try { return !!dfreds()?.hasEffectApplied?.({ effectName: name, uuid }); } catch { return false; }
}

/** Apply (on) or remove (!on) one convenient effect on an actor, by name. */
export async function setConvenientEffect({ name, uuid, on }) {
  const api = dfreds();
  if (!api) throw new Error("DFReds Convenient Effects is not active");
  if (on) await api.addEffect({ effectName: name, uuid });
  else await api.removeEffect({ effectName: name, uuid });
  return !!on;
}

// ---- FXMaster: weather & atmosphere presets --------------------------------
const fxApi = () => (isActive("fxmaster") ? game.modules.get("fxmaster")?.api ?? null : null);
export const hasFxmaster = () => !!fxApi()?.presets?.toggle;
const presetLabel = (n) => String(n).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
/** { presets: [{ name, label }], active: [names] } for the viewed scene. */
export async function weatherState() {
  const api = fxApi();
  if (!api?.presets) throw new Error("FXMaster is not active");
  const valid = (await api.presets.listValid?.()) ?? (await api.presets.list?.()) ?? [];
  const active = (await api.presets.listActive?.()) ?? [];
  const nameOf = (x) => (typeof x === "string" ? x : x?.name ?? x?.id ?? "");
  return {
    presets: valid.map(nameOf).filter(Boolean).map((name) => ({ name, label: presetLabel(name) })),
    active: active.map(nameOf).filter(Boolean),
  };
}
export async function toggleWeather(name) {
  const api = fxApi();
  if (!api?.presets) throw new Error("FXMaster is not active");
  await api.presets.toggle(name);
  return weatherState();
}
/**
 * Make exactly `names` run on the viewed scene: toggle only the difference against what is active,
 * so presets that are already running keep running (no restart). Unknown names are reported.
 */
export async function setWeather(names) {
  const api = fxApi();
  if (!api?.presets) throw new Error("FXMaster is not active");
  const before = await weatherState();
  const valid = new Set(before.presets.map((p) => p.name));
  const want = new Set(names.filter((n) => valid.has(n)));
  const active = new Set(before.active);
  const toggled = [];
  for (const n of want) if (!active.has(n)) { await api.presets.toggle(n); toggled.push(n); }
  for (const n of active) if (!want.has(n)) { await api.presets.toggle(n); toggled.push(n); }
  const after = toggled.length ? await weatherState() : before;
  return { ...after, toggled, unknown: names.filter((n) => !valid.has(n)) };
}
export async function stopWeather() {
  const api = fxApi();
  if (!api) throw new Error("FXMaster is not active");
  await api.stopSceneEffects();
  return weatherState();
}

// ---- Item Piles --------------------------------------------------------------
export const hasItemPiles = () => isActive("item-piles") && !!game.itempiles?.API;
const piles = () => { if (!hasItemPiles()) throw new Error("Item Piles is not active"); return game.itempiles.API; };
/** For the token panel: null when not a pile, else { closed, locked }. Never throws. */
export function pileStatus(token) {
  if (!hasItemPiles()) return null;
  try {
    const api = game.itempiles.API;
    if (!api.isValidItemPile(token.document)) return null;
    return { closed: !!api.isItemPileClosed?.(token.document), locked: !!api.isItemPileLocked?.(token.document) };
  } catch { return null; }
}
const onlinePlayers = () => game.users.filter((u) => u.active && !u.isGM).map((u) => u.id);
export const PILE_OPS = {
  close: (doc) => piles().toggleItemPileClosed(doc),
  lock: (doc) => piles().toggleItemPileLocked(doc),
  rattle: (doc) => piles().rattleItemPile(doc),
  show: (doc) => piles().renderItemPileInterface(doc, { userIds: onlinePlayers(), useDefaultCharacter: true }),
  hide: (doc) => piles().unrenderItemPileInterface(doc, { userIds: onlinePlayers() }),
  revert: (doc) => piles().revertTokensFromItemPiles([doc]),
  delete: (doc) => piles().deleteItemPile(doc),
};
export const makePiles = (docs) => piles().turnTokensIntoItemPiles(docs);

// ---- Monk's TokenBar extras and Monk's Break Time ---------------------------
/** Give XP to the party tokens (TokenBar divides it as its settings say). */
/**
 * Give the party XP, split evenly between the characters (any odd remainder goes to the first). Done here rather
 * than through Monk's TokenBar: its silent award broke in TokenBar 14.01 ("assignxp.assign is not a function").
 */
export function splitXp(total, n) {
  if (!(n > 0)) return [];
  const each = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => each + (i < total - each * n ? 1 : 0));
}
export async function assignXP({ xp, reason, tokens }) {
  const actors = [...new Map(tokens.map((t) => t.actor).filter(Boolean).map((a) => [a.id, a])).values()];
  if (!actors.length) throw new Error("No characters to give XP to");
  const shares = splitXp(xp, actors.length);
  const given = [];
  for (const [i, a] of actors.entries()) {
    const cur = Number(foundry.utils.getProperty(a, "system.details.xp.value"));
    if (!Number.isFinite(cur)) continue; // this system/actor has no XP track
    await a.update({ "system.details.xp.value": cur + shares[i] });
    given.push({ name: a.name, xp: shares[i] });
  }
  if (!given.length) throw new Error("These characters don't track XP");
  try {
    const list = given.map((g) => `<li>${foundry.utils.escapeHTML?.(g.name) ?? g.name}: +${g.xp}</li>`).join("");
    await ChatMessage.create({ content: `<p><strong>${xp} XP</strong>${reason ? ` for ${foundry.utils.escapeHTML?.(reason) ?? reason}` : ""}</p><ul>${list}</ul>` });
  } catch (e) { console.warn("Touch Deck | XP chat card", e); }
  return { xp, each: shares[0], characters: given.length };
}
export async function convertToLootable(tokens) {
  if (!hasTokenBar()) throw new Error("Monk's TokenBar is not active");
  // With no loot sheet chosen, TokenBar does nothing at all (and reports nothing).
  let sheet = null;
  try { sheet = game.settings.get("monks-tokenbar", "loot-sheet"); } catch { sheet = null; }
  if (sheet === "none" || sheet === "") throw new ActionError("NOT_CONFIGURED", "Monk's TokenBar has no loot sheet set. Pick one in Foundry: Configure Settings > Monk's TokenBar > Loot sheet (or use Item Piles).");
  await game.MonksTokenBar.convertToLootable(tokens, { silent: true });
  return { converted: tokens.length };
}
export const hasBreakTime = () => isActive("breaktime") && !!game.BreakTime;
export const onBreak = () => { try { return hasBreakTime() && !!game.settings.get("breaktime", "paused"); } catch { return false; } };
export async function setBreak(on) {
  if (!hasBreakTime()) throw new Error("Monk's Break Time is not active");
  if (on) await game.BreakTime.startBreak(); else await game.BreakTime.endBreak();
  return { onBreak: on };
}

export function capabilities() {
  return {
    tagger: hasTagger(),
    matt: hasMatt(),
    sequencer: hasSequencer(),
    tokenbar: hasTokenBar(),
    dfreds: hasDfreds(),
    fxmaster: hasFxmaster(),
    itempiles: hasItemPiles(),
    breaktime: hasBreakTime(),
    midi: isActive("midi-qol"),
    monksJournal: isActive("monks-enhanced-journal"),
    tokenmagic: hasTokenMagic(),
    transitions: hasTransitions(),
    commonDisplay: isActive("monks-common-display"),
    syrinscape: isActive("syrinscape-control") && typeof globalThis.syrinscapeControl?.utils?.playMood === "function",
    slideshows: isActive("monks-enhanced-journal") && typeof game.MonksEnhancedJournal?.getMEJType === "function",
  };
}

// ---- Token Magic FX ------------------------------------------------------------------------------
export const hasTokenMagic = () => isActive("tokenmagic") && typeof globalThis.TokenMagic?.addUpdateFilters === "function";

// ---- Scene Transitions --------------------------------------------------------------------------
export const hasTransitions = () => isActive("scene-transitions") && typeof game.modules.get("scene-transitions")?.api?.macro === "function";
