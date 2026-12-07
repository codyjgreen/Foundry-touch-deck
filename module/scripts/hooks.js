// Foundry hooks -> batched, de-duplicated state updates pushed to the deck.
//
// Only slices that actually changed are sent. For big id-keyed lists (289 lights on a real map)
// only the changed items are sent as a `state.diff` ({key: {upsert: [...], remove: [ids]}}).
import { deckCombat } from "./combatPick.js";
import { build, ALL_KEYS, partyActors } from "./state.js";
import { watchedIds } from "./watch.js";
import { bumpSketch, isSketch, isTrapRegion, TRAP_TYPE } from "./sketch.js";

const DIFF_KEYS = new Set(["party", "lights", "doors", "tokens", "tiles", "regions", "macros", "scenes", "sounds", "playlists"]);

const BATCH_MS = 80;

export function registerStateHooks(bridge) {
  const dirty = new Set();
  let timer = null;
  const last = new Map(); // key -> { json, items: Map<id, json> } of what decks were last sent

  function remember(slices) {
    for (const [k, v] of Object.entries(slices)) {
      const items = Array.isArray(v) && DIFF_KEYS.has(k) ? new Map(v.map((x) => [x.id, JSON.stringify(x)])) : null;
      last.set(k, { json: JSON.stringify(v), items });
    }
  }
  // A state.get answer goes to one screen only, so it must NOT move the baseline the broadcasts diff against:
  // otherwise a change made just before it would be skipped for every other screen.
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
    if (keys.includes("*")) {
      const full = build(ALL_KEYS);
      remember(full);
      return bridge.emit("state.full", full);
    }
    const slices = build(keys);
    const patch = {};
    const diff = {};
    for (const [k, v] of Object.entries(slices)) {
      const json = JSON.stringify(v);
      const prev = last.get(k);
      if (prev?.json === json) continue; // nothing changed: send nothing
      if (prev?.items && Array.isArray(v) && DIFF_KEYS.has(k)) {
        const upsert = [];
        const seen = new Set();
        for (const item of v) {
          seen.add(item.id);
          const j = JSON.stringify(item);
          if (prev.items.get(item.id) !== j) upsert.push(item);
        }
        const remove = [...prev.items.keys()].filter((id) => !seen.has(id));
        // Same ids in the same order (a pure reorder, e.g. scene navigation, must resend the list).
        const prevIds = [...prev.items.keys()];
        const orderSame = remove.length === 0 && prevIds.length === v.length && v.every((x, i) => x.id === prevIds[i]);
        if (orderSame && upsert.length < v.length / 2) diff[k] = { upsert, remove };
        else patch[k] = v;
      } else patch[k] = v;
    }
    remember(slices);
    if (Object.keys(patch).length) bridge.emit("state.patch", patch);
    if (Object.keys(diff).length) bridge.emit("state.diff", diff);
  }

  const isViewed = (doc) => doc?.parent?.id === canvas?.scene?.id || doc?.id === canvas?.scene?.id;
  const onDocs = (names, fn) => {
    for (const name of names) for (const verb of ["create", "update", "delete"]) Hooks.on(`${verb}${name}`, (doc, ...rest) => fn(doc, verb, ...rest));
  };
  // Selected tokens, plus any a deck has locked its Token tab to (their cards are sent too, see watch.js).
  const cardTokens = () => [...(canvas.tokens?.controlled ?? []), ...[...watchedIds()].map((id) => canvas.tokens?.get(id)).filter(Boolean)];
  const selectedActorIds = () => new Set(cardTokens().map((t) => t.actor?.id));
  const selectedTokenIds = () => new Set(cardTokens().map((t) => t.id));

  // Whole canvas changed -> everything.
  Hooks.on("canvasReady", () => mark("*"));
  // Actions whose effects arrive through other modules' own storage can ask for a refresh.
  Hooks.on("foundry-touch-deck.refresh", (...keys) => mark(...keys));
  Hooks.on(`${"foundry-touch-deck"}.status`, (s) => { if (s === "online") { dirty.add("*"); flush(); } });

  // Selection
  Hooks.on("controlToken", () => mark("selected", "selPos"));
  Hooks.on("targetToken", (user) => { if (!user || user.id === game.user.id) mark("targets"); });

  // Actor/token data for selected tokens (HP, conditions, items)
  const partyIds = () => new Set(partyActors().map((a) => a.id));
  Hooks.on("updateActor", (actor) => {
    if (selectedActorIds().has(actor.id)) mark("selected");
    // Anyone on the party list, owned by a player or not (a character assigned to a user needn't be owned).
    if (partyIds().has(actor.id)) mark("party");
    // HP shown on token keys/picker/combat strip; the diff only sends the tokens that changed.
    if (canvas?.tokens?.placeables.some((t) => t.actor?.id === actor.id)) mark("tokens");
    // Combatants carry a "down" flag (0 HP) so the deck's "Next" marker can skip them.
    if (deckCombat()?.combatants.some((c) => c.actor?.id === actor.id)) mark("combat");
  });
  onDocs(["Item", "ActiveEffect"], (doc) => {
    const actor = doc.parent?.documentName === "Actor" ? doc.parent : doc.parent?.parent;
    if (actor && selectedActorIds().has(actor.id)) mark("selected");
    if (actor && partyIds().has(actor.id)) mark("party");
    // Effect timers on the Fight list.
    if (actor && doc.documentName === "ActiveEffect" && deckCombat()?.combatants.some((c) => c.actor?.id === actor.id)) mark("combat");
  });
  // Party: who is online, who plays whom, pause and roll tables.
  Hooks.on("userConnected", () => mark("party"));
  Hooks.on("updateUser", (user) => { mark("party"); if (user?.id === game.user.id) mark("hotbar"); });
  Hooks.on("pauseGame", () => mark("gm"));
  Hooks.on("updateWorldTime", () => mark("gm")); // the Party tab's clock (calendar modules follow core time)
  // Monk's Break Time keeps its state in world settings; Item Piles in token/actor flags (covered by updateToken/updateActor).
  const settingKey = (s) => s?.key ?? s?.id ?? "";
  for (const verb of ["create", "update"]) Hooks.on(`${verb}Setting`, (s) => {
    const key = String(settingKey(s));
    if (key.startsWith("breaktime.")) mark("gm");
    if (key === "foundry-touch-deck.partyActorIds") mark("party");
    if (key.startsWith("monks-common-display.")) mark("gm"); // the table display's mode
    if (key === "core.combatTrackerConfig") mark("combat"); // "Skip Defeated" changes where Next lands
  });
  onDocs(["RollTable"], () => mark("gm"));
  // Monk's Enhanced Journal keeps a slideshow's play state on its page; a per-scene display mode lives on the scene.
  onDocs(["JournalEntryPage"], (doc, verb, changes) => { if (changes?.flags?.["monks-enhanced-journal"]?.playstate !== undefined || verb !== "update") mark("gm"); });
  onDocs(["Scene"], (doc, verb, changes) => { if (changes?.flags?.["monks-common-display"]) mark("gm"); });
  onDocs(["Token"], (doc, verb, changes) => {
    if (!isViewed(doc)) return;
    if (verb !== "update" || ["name", "hidden", "texture", "disposition", "actorId"].some((k) => k in (changes ?? {}))) mark("tokens");
    // A character token arriving or leaving can change who counts as the party (see partyActors).
    if (verb !== "update" && doc.actor?.type === "character") mark("party");
  });
  Hooks.on("updateToken", (tokenDoc, changes) => {
    if (!isViewed(tokenDoc)) return;
    if (selectedTokenIds().has(tokenDoc.id)) {
      const moved = "x" in changes || "y" in changes;
      const other = Object.keys(changes).some((k) => !["x", "y", "_id", "elevation", "rotation", "_movementHistory"].includes(k));
      if (moved) mark("selPos");
      if (other) mark("selected");
    }
    if (deckCombat()?.combatants.some((c) => c.tokenId === tokenDoc.id)) mark("combat");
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
  onDocs(["Scene"], (doc, verb, changes, options) => {
    mark("scenes", ...(isViewed(doc) && verb === "update" ? ["scene"] : []));
    // A faded darkness change (moods, "Fade slowly" keys) settles after the fade; read it again then.
    const fade = Number(options?.animateDarkness);
    if (verb === "update" && isViewed(doc) && fade > 0) setTimeout(() => mark("scene"), Math.min(fade, 30000) + 250);
  });

  // Touch Sketch: drawings (anyone's: the deck shows its own, but a GM erasing one in Foundry must update it),
  // walls the deck sketched, and tokens moving or appearing.
  const sketchChanged = () => { bumpSketch(); mark("sketch"); };
  onDocs(["Drawing"], (doc) => { if (isViewed(doc)) sketchChanged(); });
  onDocs(["Wall", "Region"], (doc) => { if (isViewed(doc) && isSketch(doc)) sketchChanged(); });
  // Trapwright traps show on the Sketch map too (placed, moved, revealed, disarmed or spent).
  onDocs(["Region"], (doc) => { if (isViewed(doc) && !isSketch(doc) && isTrapRegion(doc)) sketchChanged(); });
  onDocs(["RegionBehavior"], (doc) => { if (doc?.type === TRAP_TYPE && isViewed(doc.parent)) sketchChanged(); });
  // Trapwright sets up its API a moment after Foundry is ready (it loads its presets first), so a deck
  // that opened before then learns about the Trap tool now.
  Hooks.on("trapwright.ready", () => { sketchChanged(); mark("trapPrompts"); });
  onDocs(["Token"], (doc, verb, changes) => {
    if (isViewed(doc) && (verb !== "update" || ["x", "y", "hidden", "name", "texture", "width", "height"].some((k) => k in (changes ?? {})))) sketchChanged();
  });

  // World-level lists
  onDocs(["Playlist", "PlaylistSound"], () => mark("playlists"));
  onDocs(["Macro"], () => mark("macros", "hotbar"));

  // Roll feed: new, edited (e.g. Midi updates a card) and deleted chat messages.
  onDocs(["ChatMessage"], () => mark("chat", "trapPrompts"));

  // Tagger edits change light/door grouping.
  Hooks.on("tagger.updated", () => mark("doors", "lights"));
}
