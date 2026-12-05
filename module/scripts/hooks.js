// Foundry hooks -> batched state patches pushed to the deck.
import { build, ALL_KEYS } from "./state.js";

const BATCH_MS = 80;

export function registerStateHooks(bridge) {
  const dirty = new Set();
  let timer = null;
  const mark = (...keys) => {
    if (bridge.status !== "online") return;
    keys.forEach((k) => dirty.add(k));
    if (!timer) timer = setTimeout(flush, BATCH_MS);
  };
  function flush() {
    timer = null;
    const keys = [...dirty];
    dirty.clear();
    if (!keys.length) return;
    if (keys.includes("*")) return bridge.emit("state.full", build(ALL_KEYS));
    bridge.emit("state.patch", build(keys));
  }

  const isViewed = (doc) => doc?.parent?.id === canvas?.scene?.id || doc?.id === canvas?.scene?.id;
  const onDocs = (names, fn) => {
    for (const name of names) for (const verb of ["create", "update", "delete"]) Hooks.on(`${verb}${name}`, (doc, ...rest) => fn(doc, verb, ...rest));
  };
  const selectedActorIds = () => new Set(canvas.tokens?.controlled.map((t) => t.actor?.id) ?? []);
  const selectedTokenIds = () => new Set(canvas.tokens?.controlled.map((t) => t.id) ?? []);

  // Whole canvas changed -> everything.
  Hooks.on("canvasReady", () => mark("*"));
  Hooks.on(`${"foundry-touch-deck"}.status`, (s) => { if (s === "online") { dirty.add("*"); flush(); } });

  // Selection
  Hooks.on("controlToken", () => mark("selected", "doors", "lights"));

  // Actor/token data for selected tokens (HP, conditions, items)
  Hooks.on("updateActor", (actor) => { if (selectedActorIds().has(actor.id)) mark("selected"); });
  onDocs(["Item", "ActiveEffect"], (doc) => {
    const actor = doc.parent?.documentName === "Actor" ? doc.parent : doc.parent?.parent;
    if (actor && selectedActorIds().has(actor.id)) mark("selected");
  });
  onDocs(["Token"], (doc, verb, changes) => {
    if (!isViewed(doc)) return;
    if (verb !== "update" || ["name", "hidden", "texture", "disposition", "actorId"].some((k) => k in (changes ?? {}))) mark("tokens");
  });
  Hooks.on("updateToken", (tokenDoc, changes) => {
    if (!isViewed(tokenDoc)) return;
    if (selectedTokenIds().has(tokenDoc.id)) {
      if ("x" in changes || "y" in changes) mark("selected", "doors", "lights"); else mark("selected");
    }
    if (game.combat?.combatants.some((c) => c.tokenId === tokenDoc.id)) mark("combat");
  });

  // Combat
  onDocs(["Combat", "Combatant"], () => mark("combat"));
  Hooks.on("combatTurnChange", () => mark("combat"));

  // Scene contents
  onDocs(["Wall"], (doc) => { if (isViewed(doc)) mark("doors"); });
  onDocs(["AmbientLight"], (doc) => { if (isViewed(doc)) mark("lights"); });
  onDocs(["AmbientSound"], (doc) => { if (isViewed(doc)) mark("sounds"); });
  onDocs(["Note"], (doc) => { if (isViewed(doc)) mark("doors", "lights"); });
  onDocs(["Tile"], (doc) => { if (isViewed(doc)) mark("tiles"); });
  onDocs(["Region", "RegionBehavior"], (doc) => { if (isViewed(doc) || isViewed(doc.parent)) mark("regions"); });
  onDocs(["Scene"], (doc, verb) => mark("scenes", ...(isViewed(doc) && verb === "update" ? ["scene"] : [])));

  // World-level lists
  onDocs(["Playlist", "PlaylistSound"], () => mark("playlists"));
  onDocs(["Macro"], () => mark("macros"));

  // Tagger edits change light/door grouping.
  Hooks.on("tagger.updated", () => mark("doors", "lights"));
}
