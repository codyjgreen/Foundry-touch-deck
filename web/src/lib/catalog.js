// Actions a deck key can fire, with friendly names, grouped for the editor, and a small form schema per action.
// The Foundry module validates params; this only drives the key editor.
//
// Field types: text | number | toggle3 (on / off / toggle) | bool | select (options: [value, label][]) | range (0..1).
// `picker` names a list (macro, playlist, tile, table, token, condition, region, area, lightTag, weather)
// that fills the listed params in one tap. A text field with `clears` unlinks a picked id when typed in.
// Several entries may share an action: `id` tells them apart and `match(params)` says which one a key is
// (e.g. light.group with kind "area"). `cap` hides an entry unless that module is active.
// `editor: "sequence"` swaps the fields for the step editor. `local: true` runs in the deck, not the module
// (a mood key is compiled into sequence.run). `capture` names a "Use what's on now" button that fills the
// params from Foundry's current state (lights, ambient, audio, weather).

const ROLL_MODE = { key: "rollMode", label: "Who sees it", type: "select", options: [["", "Header setting"], ["public", "Everyone"], ["gm", "GM only"], ["blind", "Blind"], ["self", "Only me"]] };
const KIND = { key: "kind", label: "Roll type", type: "select", options: [["skill", "Skill"], ["ability", "Ability check"], ["save", "Saving throw"]] };

export const CATALOG = [
  { group: "Game", action: "game.pause", label: "Pause or resume the game", params: { paused: "toggle" },
    fields: [{ key: "paused", label: "Pause", type: "toggle3" }] },
  { group: "Game", action: "macro.execute", label: "Run a macro", params: { name: "", args: {} }, picker: "macro",
    fields: [{ key: "name", label: "Macro name (typing unlinks the picked macro)", type: "text", clears: ["id"] }] },
  { group: "Game", action: "journal.show", label: "Show a journal to players", params: { name: "", force: true },
    fields: [{ key: "name", label: "Journal name", type: "text" }, { key: "force", label: "Pop it open for players", type: "bool" }] },
  { group: "Game", action: "sequence.run", label: "Several actions in order", params: { steps: [], stopOnError: true }, editor: "sequence" },
  { group: "Game", action: "scene.activate", label: "Activate a scene", params: { name: "" },
    fields: [{ key: "name", label: "Scene name", type: "text" }] },
  { group: "Game", action: "time.advance", label: "Move time on", params: { seconds: 600 },
    fields: [{ key: "seconds", label: "By", type: "select", options: [[6, "1 round (6 s)"], [60, "1 minute"], [600, "10 minutes"], [3600, "1 hour"], [28800, "8 hours"], [86400, "1 day"]] }] },
  { group: "Game", action: "party.rest", label: "Party rest (short or long)", params: { kind: "short", advance: true },
    fields: [{ key: "kind", label: "Rest", type: "select", options: [["short", "Short rest"], ["long", "Long rest"]] }, { key: "advance", label: "Move time on (1 h or 8 h)", type: "bool" }] },
  { group: "Game", action: "view.pull", label: "Bring players to the scene I'm viewing", params: {} },
  { group: "Game", action: "view.ping", label: "Look here (ping the selected token for everyone)", params: { pull: true },
    fields: [{ key: "pull", label: "Move their view there too", type: "bool" }] },
  { group: "Game", action: "scene.transition", label: "Title card (Scene Transitions)", params: { text: "", sceneId: "", seconds: 4 }, picker: "scene", cap: "transitions",
    fields: [{ key: "text", label: "Text on the card", type: "text" }, { key: "seconds", label: "Seconds on screen", type: "number" }] },

  { group: "Game", action: "pile.create", label: "Make the selected token a loot pile (Item Piles)", params: {}, cap: "itempiles" },
  { group: "Game", action: "tokenbar.lootable", label: "Make the selected token lootable (Monk's TokenBar)", params: {}, cap: "tokenbar" },
  { group: "Game", action: "tokenbar.xp", label: "Award XP to the party (Monk's TokenBar)", params: { xp: 100, reason: "" }, cap: "tokenbar",
    fields: [{ key: "xp", label: "XP", type: "number" }, { key: "reason", label: "Reason (optional)", type: "text" }] },
  { group: "Game", action: "break.start", label: "Call a break (Monk's Break Time)", params: {}, cap: "breaktime" },
  { group: "Game", action: "break.end", label: "End the break (Monk's Break Time)", params: {}, cap: "breaktime" },

  { group: "Combat", action: "combat.start", label: "Start combat", params: {} },
  { group: "Combat", action: "combat.next", label: "Next turn", params: {} },
  { group: "Combat", action: "combat.prev", label: "Previous turn", params: {} },
  { group: "Combat", action: "combat.add", label: "Add selected tokens to combat", params: {} },
  { group: "Combat", action: "combat.rollNPC", label: "Roll initiative for NPCs", params: {} },
  { group: "Combat", action: "combat.rollAll", label: "Roll initiative for everyone", params: {} },
  { group: "Combat", action: "combat.end", label: "End combat", params: {} },
  { group: "Combat", action: "encounter.reveal", label: "Reveal & fight (unhide the ambush, start combat)", params: { addToCombat: true, rollNpc: true, start: true },
    fields: [{ key: "addToCombat", label: "Add them to combat", type: "bool" }, { key: "rollNpc", label: "Roll their initiative", type: "bool" }, { key: "start", label: "Start combat", type: "bool" }] },
  { group: "Combat", action: "token.control", label: "Token key (portrait and HP, tap to select)", params: { tokenId: "", pan: true }, picker: "token",
    fields: [{ key: "pan", label: "Pan to the token", type: "bool" }] },
  { group: "Combat", action: "actor.condition", label: "Condition on the selected tokens", params: { statusId: "prone", on: "toggle" }, picker: "condition",
    fields: [{ key: "on", label: "Apply", type: "toggle3" }] },
  { group: "Combat", action: "actor.hp", label: "Damage or heal the selected token (with Undo)", params: { delta: -5 },
    fields: [{ key: "delta", label: "HP change (−5 is 5 damage, 5 heals 5)", type: "number" }] },
  { group: "Combat", action: "token.untargetAll", label: "Clear targets", params: {} },

  { group: "Rolls", action: "roll.formula", label: "Roll a formula", params: { formula: "1d20", flavor: "" },
    fields: [{ key: "formula", label: "Formula", type: "text" }, { key: "flavor", label: "Label", type: "text" }, ROLL_MODE] },
  { group: "Rolls", action: "roll.check", label: "Check for the selected token", params: { kind: "skill", key: "prc" },
    fields: [KIND, { key: "key", label: "Skill or ability (prc, ste, dex…)", type: "text" }] },
  { group: "Rolls", action: "party.roll", label: "Secret party roll", params: { kind: "skill", key: "prc", rollMode: "blind" },
    fields: [KIND, { key: "key", label: "Skill or ability (prc, ins, wis…)", type: "text" }, ROLL_MODE] },
  { group: "Rolls", action: "tokenbar.request", label: "Group roll (Monk's TokenBar)", params: { request: "perception", dc: 15 },
    fields: [{ key: "request", label: "Roll (perception, dex…)", type: "text" }, { key: "dc", label: "DC", type: "number" }] },
  { group: "Rolls", action: "table.roll", label: "Roll a table", params: { tableId: "", rollMode: "gm" }, picker: "table",
    fields: [ROLL_MODE] },

  { group: "Scene", action: "light.group", label: "Light group on or off", params: { group: "Torchlight", on: "toggle" }, picker: "lightTag",
    match: (p) => p?.kind !== "area",
    fields: [{ key: "group", label: "Group or tag", type: "text" }, { key: "on", label: "Lights", type: "toggle3" }] },
  { group: "Scene", id: "light.group:area", action: "light.group", label: "Area lights on or off (from map notes)", params: { group: "", kind: "area", on: "toggle" }, picker: "area",
    match: (p) => p?.kind === "area",
    fields: [{ key: "on", label: "Lights", type: "toggle3" }] },
  { group: "Scene", action: "light.all", label: "Every light on or off", params: { on: false },
    fields: [{ key: "on", label: "Turn lights on", type: "bool" }] },
  { group: "Scene", action: "scene.darkness", label: "Set darkness", params: { value: 1, animate: true },
    fields: [{ key: "value", label: "Darkness", type: "range" }, { key: "animate", label: "Fade slowly", type: "bool" }] },
  { group: "Scene", action: "mood.apply", label: "Apply a mood", params: { moodId: "" }, picker: "mood", local: true },
  { group: "Scene", action: "light.set", label: "Lights exactly as they are now", params: { on: [], exact: true }, capture: "lights",
    fields: [{ key: "exact", label: "Turn every other light off", type: "bool" }] },
  { group: "Scene", action: "door.group", label: "Doors by tag", params: { tag: "", state: "open" },
    fields: [{ key: "tag", label: "Tag", type: "text" }, { key: "state", label: "Set to", type: "select", options: [["open", "Open"], ["closed", "Closed"], ["locked", "Locked"]] }] },
  { group: "Scene", action: "tile.trigger", label: "Trigger a tile (Monk's Active Tiles)", params: { tileId: "" }, picker: "tile" },
  { group: "Scene", action: "region.behavior", label: "Region behavior on or off", params: { regionId: "", behaviorId: "", disabled: "toggle" }, picker: "region",
    fields: [{ key: "disabled", label: "Disable", type: "toggle3" }] },

  { group: "Sound and effects", action: "audio.playlist", label: "Play or stop a playlist", params: { name: "", play: "toggle" }, picker: "playlist",
    fields: [{ key: "play", label: "Play", type: "toggle3" }] },
  { group: "Sound and effects", action: "audio.only", label: "Play only these tracks", params: { tracks: [], playlists: [], stopOthers: true }, capture: "audio",
    fields: [{ key: "stopOthers", label: "Stop everything else", type: "bool" }] },
  { group: "Sound and effects", action: "audio.ambientSet", label: "Ambient sounds exactly as now", params: { on: [], exact: true }, capture: "ambient",
    fields: [{ key: "exact", label: "Turn every other ambient sound off", type: "bool" }] },
  { group: "Sound and effects", action: "audio.stopAll", label: "Stop all audio", params: {} },
  { group: "Sound and effects", action: "audio.volume", label: "Set a playlist's volume", params: { playlistId: "", volume: 0.5 }, picker: "playlist",
    fields: [{ key: "volume", label: "Volume", type: "range" }] },
  { group: "Sound and effects", action: "tmfx.apply", label: "Token effect on or off (Token Magic FX)", params: { preset: "glow", target: "selected", on: "toggle" }, cap: "tokenmagic",
    fields: [{ key: "preset", label: "Preset name", type: "text" }, { key: "target", label: "On", type: "select", options: [["selected", "Selected tokens"], ["targets", "Targets"]] }, { key: "on", label: "Effect", type: "toggle3" }] },
  { group: "Sound and effects", action: "syrinscape.play", label: "Syrinscape mood or sound", params: { id: "", name: "" }, cap: "syrinscape",
    fields: [{ key: "name", label: "Name (for you)", type: "text" }, { key: "id", label: "Syrinscape id (use the Key button in Scene > Audio)", type: "text" }] },
  { group: "Sound and effects", action: "syrinscape.stopAll", label: "Stop Syrinscape", params: {}, cap: "syrinscape" },
  { group: "Game", action: "display.set", label: "Table display (Monk's Common Display)", params: { screen: "combat", screenOn: true }, cap: "commonDisplay",
    fields: [{ key: "screen", label: "Show", type: "select", options: [["gm", "My view"], ["scene", "Whole scene"], ["combat", "Combat"], ["controlled", "My token"]] },
      { key: "screenOn", label: "Follow it", type: "bool" }] },
  { group: "Game", action: "slideshow.control", label: "Slideshow (Monk's Enhanced Journal)", params: { journalId: "", op: "play" }, picker: "slideshow", cap: "slideshows",
    fields: [{ key: "op", label: "Do", type: "select", options: [["play", "Play for everyone"], ["pause", "Pause"], ["next", "Next slide"], ["prev", "Previous slide"], ["stop", "Stop"]] }] },
  { group: "Sound and effects", action: "tmfx.clear", label: "Clear token effects (Token Magic FX)", params: { target: "selected" }, cap: "tokenmagic",
    fields: [{ key: "target", label: "On", type: "select", options: [["selected", "Selected tokens"], ["targets", "Targets"]] }] },
  { group: "Sound and effects", action: "fx.play", label: "Play an effect (Sequencer)", params: { file: "jb2a.explosion.01.orange", at: "selected", scale: 1 },
    fields: [{ key: "file", label: "Effect path", type: "text" }, { key: "at", label: "Play on", type: "select", options: [["selected", "Selected token"], ["target", "Targets"]] }, { key: "scale", label: "Scale", type: "number" }] },
  { group: "Sound and effects", action: "fx.stop", label: "Stop lingering effects", params: {} },
  { group: "Sound and effects", action: "weather.toggle", label: "Weather preset on or off (FXMaster)", params: { name: "" }, picker: "weather", cap: "fxmaster" },
  { group: "Sound and effects", action: "weather.set", label: "Weather exactly as now (FXMaster)", params: { presets: [] }, capture: "weather", cap: "fxmaster" },
  { group: "Sound and effects", action: "weather.stop", label: "Clear all weather (FXMaster)", params: {}, cap: "fxmaster" },
];
export const entryId = (c) => c.id ?? c.action;
/** The catalog entry a key uses: by action, and by params when several entries share the action. */
export function catalogFor(action, params) {
  const list = CATALOG.filter((c) => c.action === action);
  return list.find((c) => c.match?.(params ?? c.params)) ?? list.find((c) => !c.match) ?? list[0];
}
export const catalogById = (id) => CATALOG.find((c) => entryId(c) === id);
export const CATALOG_GROUPS = [...new Set(CATALOG.map((c) => c.group))];
export const FIELD_TYPES = ["text", "number", "toggle3", "bool", "select", "range"];

/** Coerce a form value to what the module expects for that field type. */
export function coerceField(field, raw) {
  switch (field.type) {
    case "number": return raw === "" || raw == null ? "" : Number(raw);
    case "range": return Math.max(0, Math.min(1, Number(raw) || 0));
    case "bool": return !!raw;
    case "toggle3": return raw === "toggle" ? "toggle" : raw === true || raw === "true";
    default: return raw ?? "";
  }
}
