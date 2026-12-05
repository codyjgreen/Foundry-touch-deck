// What each optional Foundry module adds to the deck, for the setup wizard's "Your world" step.
// `recommend` marks the ones worth suggesting when they're missing (with what they'd add).

export const MODULE_INFO = {
  sequencer: { name: "Sequencer", adds: "Spell and hit effects from your effect packs, on keys and in Scene > Effects.", recommend: true },
  jb2a_patreon: { name: "JB2A (Patreon)", adds: "Hundreds of animated spell effects for Sequencer; the wizard makes a Spell effects page." },
  JB2A_DnD5e: { name: "JB2A (free)", adds: "Animated spell effects for Sequencer; the wizard makes a Spell effects page.", recommend: true, recommendWhy: "free animated spell effects (needs Sequencer)" },
  fxmaster: { name: "FXMaster", adds: "Weather on the scene: rain, snow, fog and more, on keys and in Scene > Weather.", recommend: true },
  "monks-active-tiles": { name: "Monk's Active Tiles", adds: "Trigger your tiles (traps, switches, teleports) from Scene > Triggers or a key.", recommend: true },
  "monks-tokenbar": { name: "Monk's TokenBar", adds: "Group rolls for the party, XP awards, and making defeated monsters lootable.", recommend: true },
  "item-piles": { name: "Item Piles", adds: "Loot piles: make one from a token, fill it with items, coins or a loot table, open and lock it.", recommend: true },
  "dfreds-convenient-effects": { name: "DFReds Convenient Effects", adds: "Its effects (Bless, Haste…) in the deck's condition lists." },
  tagger: { name: "Tagger", adds: "Light groups by tag (\"Torchlight\", \"Alarm\") for one-tap on/off." },
  breaktime: { name: "Monk's Break Time", adds: "Call a break for the table from the Party tab or a key." },
  "monks-enhanced-journal": { name: "Monk's Enhanced Journal", adds: "Slideshows you can play for everyone from the Journals tab." },
  tokenmagic: { name: "Token Magic FX", adds: "Glows, fire, frost and other looks on tokens, toggled from the Token tab or keys." },
  "scene-transitions": { name: "Scene Transitions", adds: "Title cards before a scene, from Scene > Scenes or a key." },
  "monks-common-display": { name: "Monk's Common Display", adds: "Choose what the table TV shows (combat, whole scene, a token) from the Party tab." },
  "syrinscape-control": { name: "Syrinscape Control", adds: "Search and play Syrinscape moods from Scene > Audio, and make keys for them." },
  "foundryvtt-simple-calendar": { name: "Simple Calendar", adds: "The calendar date on the Party clock; time keys move it on." },
  "foundryvtt-simple-calendar-reborn": { name: "Simple Calendar Reborn", adds: "The calendar date on the Party clock; time keys move it on." },
  "seasons-and-stars": { name: "Seasons & Stars", adds: "The calendar date on the Party clock; time keys move it on." },
  "midi-qol": { name: "Midi-QOL", adds: "Attacks run Midi's workflow; damage waiting for you shows on the Rolls tab." },
  "dice-so-nice": { name: "Dice So Nice!", adds: "3D dice for rolls made from the deck." },
};

/** Split inspect.modules into active (with what they add) and missing ones worth suggesting. */
export function moduleSummary(modules = []) {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const active = modules.filter((m) => m.active && MODULE_INFO[m.id]).map((m) => ({ ...MODULE_INFO[m.id], id: m.id }));
  const hasJb2a = byId.get("jb2a_patreon")?.active || byId.get("JB2A_DnD5e")?.active;
  const missing = Object.entries(MODULE_INFO)
    .filter(([id, info]) => info.recommend && !byId.get(id)?.active && !(id === "JB2A_DnD5e" && hasJb2a))
    .map(([id, info]) => ({ id, name: info.name, why: info.recommendWhy ?? info.adds, installed: !!byId.get(id) }));
  return { active, missing };
}
