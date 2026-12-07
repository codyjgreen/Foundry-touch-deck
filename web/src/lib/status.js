// The status page's checks: version mismatches and why a key says "Missing". Pure (state passed in).
import { catalogFor } from "./catalog.js";
import { linkedTo } from "./sceneFollow.js";

/** Friendly names for the optional modules the deck can use (capabilities keys). */
export const MODULE_NAMES = {
  fxmaster: "FXMaster", sequencer: "Sequencer", tokenbar: "Monk's TokenBar", matt: "Monk's Active Tiles", dfreds: "DFReds Convenient Effects",
  itempiles: "Item Piles", tagger: "Tagger", breaktime: "Monk's Break Time", midi: "Midi-QOL", monksJournal: "Monk's Enhanced Journal",
  tokenmagic: "Token Magic FX", transitions: "Scene Transitions", commonDisplay: "Monk's Common Display", syrinscape: "Syrinscape Control",
};

/** Why a key can't find what it points at, in words, or null when nothing is missing. */
export function missingReason(b, s, live) {
  const entry = catalogFor(b.action, b.params);
  if (entry?.cap && !s.capabilities?.[entry.cap]) return `Needs ${MODULE_NAMES[entry.cap] ?? entry.cap}, which isn't active in this world.`;
  if (!live?.missing) return null;
  const p = b.params ?? {};
  const scene = s.scene?.name ? `“${s.scene.name}”` : "the scene you're viewing";
  switch (b.action) {
    case "light.group": return `No lights in ${p.kind === "area" ? "the area" : "the group"} “${p.group}” on ${scene}.`;
    case "audio.playlist": return `The playlist “${p.name ?? p.playlistId}” isn't in this world any more.`;
    case "region.behavior": return `That region isn't on ${scene}.`;
    case "door.set": return `That door isn't on ${scene}.`;
    case "token.control": return `“${p.name ?? "That token"}” isn't on ${scene}.`;
    case "macro.execute": return `The macro “${p.name ?? p.id}” isn't in this world.`;
    case "sequence.run": return "One of its steps points at something missing. Open the key to see which.";
    case "mood.apply": return "That mood was deleted. Edit the key to pick another.";
    default: return "What it points at isn't in this world or on this scene.";
  }
}

/** Local targets on a linked page are usable only while the GM is viewing a linked scene. */
export function keyOnAnotherScene(button, page, state) {
  const scene = state?.scene;
  if (!scene?.id || !page?.scenes?.length || linkedTo(page, scene.id, scene.name)) return false;
  return /^(?:light\.|door\.|tile\.|region\.|token\.|scene\.darkness$|audio\.ambient)/.test(button.action);
}

/**
 * A page linked only to scenes this world doesn't have. It came from another world (a layout two worlds
 * shared before each had its own), so its keys can't be expected to work here. Needs the scene list.
 */
export function pageFromAnotherWorld(page, state) {
  if (!page?.scenes?.length || !Array.isArray(state?.scenes) || !state.scenes.length) return false;
  return !page.scenes.some((id) => state.scenes.some((x) => x.id === id));
}

/** Every key with a problem, page by page: [{ where, label, reason }]. liveOf(button) gives its live status. */
export function keyProblems(doc, s, liveOf) {
  const out = [];
  const check = (where, b) => {
    let live = null;
    try { live = liveOf(b); } catch { live = null; }
    const reason = missingReason(b, s, live);
    if (reason) out.push({ where, label: b.label || b.action, reason, id: b.id });
  };
  for (const p of doc?.pages ?? []) if (!pageFromAnotherWorld(p, s)) for (const b of p.buttons ?? []) {
    if (!keyOnAnotherScene(b, p, s)) check(p.name, b);
  }
  for (const b of doc?.hotbar ?? []) check("Bottom bar", b);
  return out;
}

/** Version notes: the deck, relay and Foundry module should come from the same release. */
export function versionNotes({ app, relay, module }) {
  const notes = [];
  const known = [app, relay, module].filter(Boolean);
  if (known.length > 1 && new Set(known).size > 1) {
    if (module && app && module !== app) notes.push(`The Foundry module is ${module} and the deck is ${app}. Update the module (or the relay) so they match.`);
    if (relay && app && relay !== app) notes.push(`The relay reports ${relay} but serves deck ${app}. Restart the relay after updating it.`);
  }
  return notes;
}
