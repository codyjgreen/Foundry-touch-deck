// Actions a deck button can fire, with friendly names and parameter templates.
// The Foundry module validates params; this is only for the button editor.
export const CATALOG = [
  { action: "token.control", label: "Token key (portrait + HP, tap to select)", params: { tokenId: "", pan: true }, picker: "token" },
  { action: "macro.execute", label: "Run Macro", params: { name: "", args: {} }, picker: "macro" },
  { action: "light.group", label: "Light group (Tagger tag / deck group)", params: { group: "Torchlight", on: "toggle" } },
  { action: "light.all", label: "All lights on/off", params: { on: false } },
  { action: "scene.darkness", label: "Set darkness", params: { value: 1 } },
  { action: "door.group", label: "Doors by tag (open/closed/locked)", params: { tag: "", state: "open" } },
  { action: "audio.playlist", label: "Play/stop playlist", params: { name: "", play: "toggle" }, picker: "playlist" },
  { action: "audio.stopAll", label: "Stop all audio", params: {} },
  { action: "tile.trigger", label: "Trigger tile (Monk's Active Tiles)", params: { tileId: "" }, picker: "tile" },
  { action: "region.behavior", label: "Enable/disable region behavior", params: { regionId: "", behaviorId: "", disabled: "toggle" } },
  { action: "combat.start", label: "Combat: start", params: {} },
  { action: "combat.next", label: "Combat: next turn", params: {} },
  { action: "combat.prev", label: "Combat: previous turn", params: {} },
  { action: "combat.rollNPC", label: "Combat: roll NPC initiative", params: {} },
  { action: "combat.end", label: "Combat: end", params: {} },
  { action: "roll.check", label: "Roll check for selected token", params: { kind: "skill", key: "prc" } },
  { action: "roll.formula", label: "Roll a formula", params: { formula: "1d20", flavor: "" } },
  { action: "tokenbar.request", label: "Group roll (Monk's TokenBar)", params: { request: "perception", dc: 15 } },
  { action: "fx.play", label: "Play effect (Sequencer)", params: { file: "jb2a.explosion.01.orange", at: "selected", scale: 1 } },
  { action: "fx.stop", label: "Stop effects (Sequencer)", params: {} },
  { action: "journal.show", label: "Show journal to players", params: { name: "", force: true } },
  { action: "scene.activate", label: "Activate scene", params: { name: "" } },
];
export const catalogFor = (action) => CATALOG.find((c) => c.action === action);
