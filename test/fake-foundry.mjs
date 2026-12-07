// Minimal in-memory stand-in for the Foundry v14 client globals the module touches.
// Enough to exercise state building, actions and hooks end-to-end — not a Foundry emulator.
import { WebSocket } from "ws";

const hooks = new Map();
export const Hooks = {
  on(name, fn) { (hooks.get(name) ?? hooks.set(name, []).get(name)).push({ fn, once: false }); },
  once(name, fn) { (hooks.get(name) ?? hooks.set(name, []).get(name)).push({ fn, once: true }); },
  callAll(name, ...args) {
    const list = hooks.get(name) ?? [];
    hooks.set(name, list.filter((h) => !h.once));
    for (const h of list) h.fn(...args);
  },
};

const getProperty = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
const setProperty = (obj, path, v) => {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = v;
};

class Collection extends Map {
  constructor(docs = []) { super(docs.map((d) => [d.id, d])); }
  get contents() { return [...this.values()]; }
  [Symbol.iterator]() { return this.values(); } // like Foundry: for..of yields documents, not [id, doc]
  get size() { return super.size; }
  filter(fn) { return this.contents.filter(fn); }
  map(fn) { return this.contents.map(fn); }
  find(fn) { return this.contents.find(fn); }
  some(fn) { return this.contents.some(fn); }
  getName(n) { return this.find((d) => d.name === n); }
}

const DEMO_MAP = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#5a5040" stroke-width="1"/></pattern></defs><rect width="600" height="600" fill="#2b2620"/><rect width="600" height="600" fill="url(#g)"/><path d="M60 60h220v160h120v-80h140v300h-160v160H120V380H60z" fill="#a89878" stroke="#e8dcc0" stroke-width="6"/></svg>');

let nextId = 1;
class Doc {
  constructor(documentName, data, parent = null) {
    Object.assign(this, { id: data.id ?? `d${nextId++}`, flags: {}, ...data });
    this.documentName = documentName;
    this.parent = parent;
  }
  get uuid() { return this.parent ? `${this.parent.uuid}.${this.documentName}.${this.id}` : `${this.documentName}.${this.id}`; }
  getFlag(scope, key) { return this.flags?.[scope]?.[key]; }
  async update(changes, options = {}) {
    for (const [k, v] of Object.entries(changes)) setProperty(this, k, v);
    Hooks.callAll(`update${this.documentName}`, this, changes, options, "gm");
    return this;
  }
}

export function install() {
  const tokenActor = new Doc("Actor", {
    id: "actor1", name: "Goblin Boss", type: "npc", img: "icons/goblin.webp", statuses: new Set(["prone", "bloodied"]),
    system: {
      attributes: { hp: { value: 21, max: 21, temp: 0 }, ac: { value: 17 }, init: { total: 2 }, movement: { walk: 30, units: "ft" }, senses: { ranges: { darkvision: 60 } } },
      abilities: { str: { value: 10, mod: 0, save: { value: 0 } }, dex: { value: 14, mod: 2, save: { value: 2 } } },
      skills: { ste: { total: 6, passive: 16, value: 1 }, prc: { total: 0, passive: 10, value: 0 } },
      details: { cr: 1, type: { value: "humanoid" }, biography: { value: "<p>A sneaky boss. [[/r 1d6]]</p>" } },
      traits: { dr: { value: new Set(["fire"]) }, languages: { value: new Set(["common"]) } },
      resources: {},
    },
    items: new Collection(),
  });
  const rolls = [];
  // A scimitar with one attack activity, so attack/damage buttons can be exercised end to end.
  const scimitarAttack = {
    id: "a1", type: "attack", name: "Attack", damage: { parts: [{}] }, labels: { toHit: "+4", damage: [{ formula: "1d6 + 2" }] },
    rollAttack: async () => [{ total: 18, formula: "1d20 + 4", isCritical: false, isFumble: false }],
    rollDamage: async ({ isCritical }) => [{ total: isCritical ? 11 : 7, formula: isCritical ? "2d6 + 2" : "1d6 + 2", options: { type: "slashing", properties: new Set(["mgc"]) } }],
  };
  tokenActor.items.set("w1", {
    id: "w1", type: "weapon", name: "Scimitar", img: "icons/scimitar.webp", labels: { range: "5 ft" },
    system: { description: { value: "<p>A curved blade. Deals [[/r 1d6]] extra on a crit.</p>" }, properties: new Set(["fin", "lgt"]), activities: new Collection([scimitarAttack]) },
    getRollData: () => ({}),
  });
  tokenActor.rollSkill = async (config, dialog, message) => rolls.push({ fn: "rollSkill", config, dialog, message });
  tokenActor.rollSavingThrow = async (config, dialog, message) => rolls.push({ fn: "rollSavingThrow", config, dialog, message });
  // dnd5e-style: a number, or [{value, type, properties}] with options.multiplier (negative value = healing).
  tokenActor.damageCalls = [];
  tokenActor.applyDamage = async (amt, options = {}) => {
    tokenActor.damageCalls.push({ amt, options });
    const raw = Array.isArray(amt) ? amt.reduce((n, d) => n + d.value, 0) : amt;
    const hp = tokenActor.system.attributes.hp;
    hp.value = Math.max(0, Math.min(hp.max, hp.value - Math.floor(raw * (options.multiplier ?? 1))));
    Hooks.callAll("updateActor", tokenActor, {});
  };
  tokenActor.getRollData = () => ({});
  tokenActor.toggleStatusEffect = async (id, { active } = {}) => {
    const on = active ?? !tokenActor.statuses.has(id);
    if (on) tokenActor.statuses.add(id); else tokenActor.statuses.delete(id);
    Hooks.callAll(on ? "createActiveEffect" : "deleteActiveEffect", { parent: tokenActor, statuses: new Set([id]) }, {});
    return on;
  };
  // dnd5e marks Bloodied with a real effect; a status with neither an effect nor a status entry is only a sense marker.
  tokenActor.appliedEffects = [{ id: "bloodiedfx", name: "Bloodied", statuses: new Set(["bloodied"]), disabled: false }];

  // A second, hidden scene: viewing it draws a "new canvas" a moment later (canvasReady), like Foundry.
  const scene2 = new Doc("Scene", { id: "scene2", name: "Tavern", navigation: false, active: false, environment: { darknessLevel: 0 } });
  const sceneViews = [];
  scene2.view = async () => { sceneViews.push("scene2"); setTimeout(() => { sceneViews.push("canvasReady"); Hooks.callAll("canvasReady", globalThis.canvas); }, 80); };
  const scene = new Doc("Scene", { id: "scene1", name: "Goblin Cave", navName: "", navigation: true, active: true, environment: { darknessLevel: 0.2 }, grid: { units: "ft" }, thumb: "thumbs/cave.webp" });
  const wall = (id, door, ds, c, tags) => new Doc("Wall", { id, door, ds, c, flags: tags ? { "foundry-touch-deck": { group: tags } } : {} }, scene);
  scene.walls = new Collection([
    wall("w1", 1, 0, [100, 100, 200, 100], "Front Gate"),
    wall("w2", 2, 0, [900, 900, 1000, 900]),
    wall("w3", 0, 0, [0, 0, 10, 10]), // plain wall, not a door
  ]);
  scene.lights = new Collection([
    new Doc("AmbientLight", { id: "l1", hidden: false, x: 1, y: 1, flags: { "foundry-touch-deck": { group: "Torchlight" } } }, scene),
    new Doc("AmbientLight", { id: "l2", hidden: true, x: 2, y: 2, flags: { "foundry-touch-deck": { group: "Torchlight, Alarm" } } }, scene),
    new Doc("AmbientLight", { id: "l3", hidden: false, x: 3, y: 3 }, scene),
    new Doc("AmbientLight", { id: "l4", hidden: true, x: 900, y: 900 }, scene),
  ]);
  scene.sounds = new Collection([new Doc("AmbientSound", { id: "s1", hidden: true, path: "sounds/drip.ogg" }, scene)]);
  scene.tiles = new Collection([new Doc("Tile", { id: "t1", texture: { src: "tiles/trap.webp" }, flags: { "monks-active-tiles": { name: "Spike Trap", active: true, actions: [{}] } } }, scene)]);
  const region = new Doc("Region", { id: "r1", name: "Pit", color: { css: "#ff0000" }, bounds: { x: 0, y: 0, width: 100, height: 100 } }, scene);
  region.behaviors = new Collection([new Doc("RegionBehavior", { id: "b1", name: "Teleport", type: "teleportToken", disabled: false }, region)]);
  scene.regions = new Collection([region]);
  scene.notes = new Collection([new Doc("Note", { id: "n1", x: 950, y: 950, text: "Throne Room" }, scene)]);
  // Touch Sketch: drawings plus create/delete for Drawing and Wall (walls already exist above).
  scene.drawings = new Collection([]);
  const embedCollections = { Drawing: scene.drawings, Wall: scene.walls, Region: scene.regions };
  scene.createEmbeddedDocuments = async (type, list) => list.map(({ _id, ...d }) => {
    const doc = new Doc(type, { ...d, ...(_id ? { id: _id } : {}) }, scene);
    embedCollections[type].set(doc.id, doc);
    Hooks.callAll(`create${type}`, doc, {}, "gm");
    return doc;
  });
  scene.deleteEmbeddedDocuments = async (type, ids) => ids.map((id) => {
    const doc = embedCollections[type].get(id);
    embedCollections[type].delete(id);
    if (doc) Hooks.callAll(`delete${type}`, doc, {}, "gm");
    return doc;
  }).filter(Boolean);
  const embedUpdates = []; // [type, ids] per updateEmbeddedDocuments call (sequence setters batch into one)
  scene.updateEmbeddedDocuments = async (type, updates) => {
    embedUpdates.push([type, updates.map((u) => u._id)]);
    const coll = { Wall: scene.walls, AmbientLight: scene.lights, AmbientSound: scene.sounds, Token: { get: (id) => (id === "tok1" ? tokenDoc : undefined) } }[type];
    for (const u of updates) { const { _id, ...rest } = u; await coll.get(_id).update(rest); }
  };
  const tileTriggers = [];
  scene.tiles.get("t1").trigger = async (opts) => tileTriggers.push(opts);

  const tokenDoc = new Doc("Token", { id: "tok1", name: "Goblin Boss", hidden: false, actorId: "actor1", texture: { src: "tokens/gob.webp" } }, scene);
  const token = { id: "tok1", name: "Goblin Boss", document: tokenDoc, actor: tokenActor, center: { x: 150, y: 150 }, control() {} };

  const page = new Doc("JournalEntryPage", { id: "p1", name: "Arrival", type: "text", sort: 1, text: { content: "<p>The cave smells of <strong>smoke</strong>. <img src=\"maps/cave.webp\"></p>" } });
  const journal = new Doc("JournalEntry", { id: "j1", name: "Chapter 1", folder: { name: "Adventure" } });
  page.parent = journal;
  journal.pages = new Collection([page]);
  const shown = [];

  const macroRuns = [];
  const macro = new Doc("Macro", { id: "m1", name: "Boom", img: "icons/boom.svg" });
  macro.execute = async (scope) => { macroRuns.push(scope); return 42; };

  const playlist = new Doc("Playlist", { id: "pl1", name: "Battle", playing: false });
  playlist.sounds = new Collection([new Doc("PlaylistSound", { id: "ps1", name: "Drums", playing: false }, playlist)]);
  playlist.playAll = async () => { playlist.playing = true; Hooks.callAll("updatePlaylist", playlist, {}); };
  playlist.stopAll = async () => { playlist.playing = false; Hooks.callAll("updatePlaylist", playlist, {}); };
  // A second playlist with per-track play/stop, for audio.only. Every call is logged.
  const audioCalls = [];
  const tavern = new Doc("Playlist", { id: "pl2", name: "Tavern", playing: false });
  tavern.sounds = new Collection([
    new Doc("PlaylistSound", { id: "ts1", name: "Fiddle", playing: false }, tavern),
    new Doc("PlaylistSound", { id: "ts2", name: "Chatter", playing: false }, tavern),
  ]);
  const syncPlaying = (p) => { p.playing = p.sounds.some((t) => t.playing); Hooks.callAll("updatePlaylist", p, {}); };
  for (const p of [playlist, tavern]) {
    p.playSound = async (snd) => { audioCalls.push(["play", p.id, snd.id]); snd.playing = true; syncPlaying(p); };
    p.stopSound = async (snd) => { audioCalls.push(["stop", p.id, snd.id]); snd.playing = false; syncPlaying(p); };
  }
  tavern.playAll = async () => { audioCalls.push(["playAll", "pl2"]); for (const t of tavern.sounds) t.playing = true; syncPlaying(tavern); };
  tavern.stopAll = async () => { audioCalls.push(["stopAll", "pl2"]); for (const t of tavern.sounds) t.playing = false; syncPlaying(tavern); };
  const battlePlayAll = playlist.playAll, battleStopAll = playlist.stopAll;
  playlist.playAll = async () => { audioCalls.push(["playAll", "pl1"]); return battlePlayAll(); };
  playlist.stopAll = async () => { audioCalls.push(["stopAll", "pl1"]); return battleStopAll(); };

  // DFReds Convenient Effects: installed but inactive until a test switches it on.
  const dfredsCalls = [];
  const dfreds = {
    active: false,
    api: {
      findEffects: () => [{ name: "Bless", img: "modules/ce/bless.svg" }, { name: "Prone", img: "modules/ce/prone.svg" }],
      hasEffectApplied: ({ effectName, uuid }) => dfredsCalls.some((c) => c.fn === "add" && c.effectName === effectName && c.uuid === uuid),
      addEffect: async (o) => { dfredsCalls.push({ fn: "add", ...o }); return []; },
      removeEffect: async (o) => { dfredsCalls.push({ fn: "remove", ...o }); },
    },
  };

  // Chat log: an attack, a typed damage roll, and a chat line with hostile HTML (must reach the deck as text).
  const messages = new Collection([
    new Doc("ChatMessage", { id: "cm1", timestamp: 1, speaker: { alias: "Goblin Boss", token: "tok1" }, flavor: "<b>Scimitar</b> - Attack Roll", content: "", flags: { dnd5e: { roll: { type: "attack" } } }, rolls: [{ formula: "1d20 + 4", total: 18, isCritical: false, options: {} }], whisper: [], blind: false }),
    // dnd5e records who the roll was aimed at: a token on this scene, and a linked PC by actor uuid (off-scene).
    new Doc("ChatMessage", { id: "cm2", timestamp: 2, speaker: { alias: "Goblin Boss", token: "tok1" }, flavor: "Scimitar - Damage Roll", content: "",
      flags: { dnd5e: { targets: [{ name: "Goblin Boss", uuid: "Scene.scene1.Token.tok1", ac: 17 }, { name: "Seraphine", uuid: "Actor.pc1", ac: 16 }] } }, rolls: [{ formula: "1d6 + 2", total: 7, options: { type: "slashing", properties: new Set(["mgc"]) } }], whisper: ["gm1"], blind: true }),
    new Doc("ChatMessage", { id: "cm4", timestamp: 2.5, speaker: { alias: "Gamemaster" }, flavor: "Draws a result from the Dancers table.",
      content: '<div class="table-draw"><ol class="table-results"><li class="table-result"><div class="result-text">Dancer</div></li></ol></div>',
      flags: { core: { RollTable: "rt1" } }, rolls: [{ formula: "1d7", total: 2, options: {} }], whisper: [], blind: false }),
    new Doc("ChatMessage", { id: "cm3", timestamp: 3, speaker: { alias: "Seraphine" }, content: "<img src=x onerror=alert(1)>Hello <script>evil()</script>there", rolls: [], whisper: [], blind: false }),
  ]);

  // The GM's effect/loot modules: installed but inactive until a test switches them on. Calls are logged.
  const modCalls = [];
  const log = (fn, ...args) => { modCalls.push([fn, ...args]); };
  const activeWeather = new Set();
  const fxmaster = {
    active: false,
    api: {
      presets: {
        listValid: async () => ["rain", "fog", "heat-wave"],
        listActive: async () => [...activeWeather],
        toggle: async (n) => { log("weather.toggle", n); activeWeather.has(n) ? activeWeather.delete(n) : activeWeather.add(n); },
      },
      stopSceneEffects: async () => { log("weather.stop"); activeWeather.clear(); },
    },
  };
  const sequencerMod = { active: false };
  const pileState = new Map(); // tokenDoc id -> { closed, locked, items, coins }
  const pileOf = (doc) => pileState.get(doc.id) ?? [...pileState.entries()].find(([id]) => g.canvas?.tokens?.get(id)?.actor === doc)?.[1];
  const parseCoins = (text) => Object.fromEntries(String(text).split(/\s+/).filter(Boolean).map((t) => { const m = t.match(/^(\d+)([A-Z]+)$/); return [m[2].toLowerCase(), Number(m[1])]; }));
  let pileItemN = 0;
  const itemPilesMod = { active: false };
  const itempiles = {
    API: {
      isValidItemPile: (doc) => pileState.has(doc.id),
      isItemPileClosed: (doc) => pileState.get(doc.id)?.closed,
      isItemPileLocked: (doc) => pileState.get(doc.id)?.locked,
      toggleItemPileClosed: async (doc) => { log("pile.close", doc.id); pileState.get(doc.id).closed = !pileState.get(doc.id).closed; },
      toggleItemPileLocked: async (doc) => { log("pile.lock", doc.id); pileState.get(doc.id).locked = !pileState.get(doc.id).locked; },
      rattleItemPile: async (doc) => log("pile.rattle", doc.id),
      renderItemPileInterface: async (doc, o) => log("pile.show", doc.id, o.userIds),
      unrenderItemPileInterface: async (doc, o) => log("pile.hide", doc.id, o.userIds),
      turnTokensIntoItemPiles: async (docs) => { for (const d of docs) pileState.set(d.id, { closed: true, locked: false, items: [], coins: { pp: 0, gp: 0, sp: 0, cp: 0 } }); log("pile.create", docs.map((d) => d.id)); },
      getActorItems: (doc) => pileOf(doc)?.items ?? [],
      getItemQuantity: (i) => i.system.quantity,
      getActorCurrencies: (doc) => Object.entries(pileOf(doc)?.coins ?? {}).map(([k, q]) => ({ type: "attribute", name: k.toUpperCase(), abbreviation: `{#}${k.toUpperCase()}`, img: "", quantity: q })),
      addItems: async (doc, list) => {
        const p = pileOf(doc);
        for (const { item, quantity } of list) {
          const have = p.items.find((i) => i.name === item.name);
          if (have) have.system.quantity += quantity;
          else p.items.push({ id: `pi${++pileItemN}`, name: item.name, img: item.img, type: item.type, system: { quantity } });
        }
        log("pile.addItems", doc.id, list.map((x) => [x.item.name, x.quantity]));
      },
      removeItems: async (doc, list) => {
        const p = pileOf(doc);
        for (const { _id, quantity } of list) { const i = p.items.find((x) => x.id === _id); i.system.quantity -= quantity; }
        p.items = p.items.filter((i) => i.system.quantity > 0);
      },
      addCurrencies: async (doc, text) => { const p = pileOf(doc); for (const [k, v] of Object.entries(parseCoins(text))) p.coins[k] = (p.coins[k] ?? 0) + v; },
      removeCurrencies: async (doc, text) => { const p = pileOf(doc); for (const [k, v] of Object.entries(parseCoins(text))) { if ((p.coins[k] ?? 0) < v) throw new Error("not enough"); p.coins[k] -= v; } },
      rollItemTable: async (table, { timesToRoll, targetActor }) => {
        const p = pileOf(targetActor);
        const n = Number(timesToRoll);
        p.items.push({ id: `pi${++pileItemN}`, name: "Gem", img: "", type: "loot", system: { quantity: n } });
        return [{ item: { name: "Gem" }, quantity: n }];
      },
      revertTokensFromItemPiles: async (docs) => { for (const d of docs) pileState.delete(d.id); log("pile.revert", docs.map((d) => d.id)); },
      deleteItemPile: async (doc) => log("pile.delete", doc.id),
    },
  };
  const tokenBarMod = { active: false };
  const breakMod = { active: false };

  const settings = new Map();
  const g = globalThis;
  g.WebSocket = WebSocket;
  g.window = { location: { origin: "https://foundry.example.com" } };
  g.DOMParser = class {
    parseFromString(html) {
      // Tiny shim: enough for absolutizeHtml/stripHtml in tests.
      const body = {
        _html: html.replace(/^<body>|<\/body>$/g, ""),
        querySelectorAll: () => [],
        get innerHTML() { return this._html; },
        get textContent() { return this._html.replace(/<[^>]+>/g, ""); },
      };
      return { body, querySelectorAll: () => [] };
    }
  };
  g.Hooks = Hooks;
  g.CONST = { WALL_DOOR_TYPES: { NONE: 0, DOOR: 1, SECRET: 2 }, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 }, REGION_VISIBILITY: { LAYER_UNLOCKED: 4, LAYER: 0, GAMEMASTER: 1, OBSERVER: 3, ALWAYS: 2 } };
  g.CONFIG = {
    ChatMessage: { modes: { public: {}, gm: {}, blind: {}, self: {} } },
    statusEffects: [{ id: "prone", name: "Prone", img: "icons/prone.svg" }, { id: "dead", name: "Dead", img: "icons/dead.svg" }],
    specialStatusEffects: { DEFEATED: "dead" },
    DND5E: {
      healingTypes: { healing: {}, temphp: {} },
      abilities: { str: { label: "Strength", abbreviation: "str" }, dex: { label: "Dexterity", abbreviation: "dex" } },
      skills: { ste: { label: "Stealth" }, prc: { label: "Perception" } },
      creatureTypes: { humanoid: { label: "Humanoid" } },
      damageTypes: { fire: { label: "Fire" } }, languages: { common: "Common" }, conditionTypes: {},
    },
  };
  g.ui = { notifications: { info() {}, warn() {}, error(m) { console.error("ui.error", m); } } };
  g.foundry = {
    utils: { getProperty, escapeHTML: (s) => String(s) },
    applications: { ux: { TextEditor: { implementation: { enrichHTML: async (h) => h.replace(/\[\[\/r ([^\]]+)\]\]/g, '<a class="inline-roll" data-formula="$1">$1</a>') } } } },
    documents: { collections: { Journal: { show: async (doc, opts) => shown.push({ uuid: doc.uuid, ...opts }) } } },
  };
  g.fromUuid = async (uuid) => ({ "JournalEntry.j1": journal, "JournalEntry.j1.JournalEntryPage.p1": page, "Item.potion1": worldPotion, "Compendium.dnd5e.items.Item.rope1": rope })[uuid] ?? null;
  g.Roll = class {
    static validate(f) { return /^[\dd+\-* ()khl]+$/.test(f); }
    constructor(f) { this.formula = f; }
    async evaluate() { this.total = 4; }
    async toMessage(data, opts) {
      rolls.push({ fn: "formula", formula: this.formula, opts, speaker: data?.speaker });
      const msg = new Doc("ChatMessage", { flavor: data?.flavor ?? "", content: "4", rolls: [this], author: gm, speaker: { alias: "Gamemaster" }, whisper: [], blind: false, timestamp: Date.now() });
      messages.set(msg.id, msg);
      Hooks.callAll("createChatMessage", msg, {}, "gm");
      return msg;
    }
  };
  g.ChatMessage = { getSpeaker: () => ({}) };
  g.Combat = { create: async () => { throw new Error("not in fake"); } };
  const created = [];
  g.TokenDocument = { createCombatants: async (tokens, { combat }) => { created.push(...tokens.map((t) => t.id)); for (const t of tokens) combat.combatants.set(`cb-${t.id}`, { id: `cb-${t.id}`, tokenId: t.id, initiative: null }); } };

  const combatants = [
    { id: "c1", name: "Goblin Boss", img: "tokens/gob.webp", initiative: 17, tokenId: "tok1", isNPC: true },
    { id: "c2", name: "Seraphine", img: "tokens/pc1.webp", initiative: 15, tokenId: "tokX", isNPC: false },
    { id: "c3", name: "Goblin Archer", img: "tokens/gob2.webp", initiative: 9, tokenId: "tokY", isNPC: true, hidden: true },
  ].map((c) => ({ isDefeated: false, hidden: false, ...c }));
  for (const c of combatants) {
    c.update = async (changes) => { if ("defeated" in changes) c.isDefeated = changes.defeated; Object.assign(c, changes); Hooks.callAll("updateCombatant", c, changes); };
    c.delete = async () => { combat.combatants.delete(c.id); Hooks.callAll("deleteCombatant", c); };
  }
  combatants[0].actor = tokenActor;
  // Not yet rolled: a PC nobody has been given ownership of (fresh Forge world) and an NPC.
  const waiting = [
    { id: "c4", name: "Unowned PC", initiative: null, actor: { id: "pcX", type: "character", hasPlayerOwner: false } },
    { id: "c5", name: "Skum", initiative: null, actor: { id: "skum", type: "npc", hasPlayerOwner: false } },
  ];
  const combat = {
    id: "cmb1", round: 2, turn: 0, started: true, active: true, scene, turns: combatants, combatants: new Collection([...combatants, ...waiting]),
    rolledIds: null,
    async rollInitiative(ids) { this.rolledIds = ids; },
    get combatant() { return this.turns[this.turn]; },
    async nextTurn() { this.turn = (this.turn + 1) % this.turns.length; if (!this.turn) this.round++; Hooks.callAll("updateCombat", this, {}); },
    async previousTurn() { this.turn = (this.turn + this.turns.length - 1) % this.turns.length; Hooks.callAll("updateCombat", this, {}); },
    async rollNPC() {},
    async setInitiative(id, value) { const c = this.combatants.get(id); c.initiative = value; Hooks.callAll("updateCombatant", c, { initiative: value }); },
    resetCount: 0,
    async resetAll() { this.resetCount++; },
    async delete() {},
  };
  const gm = { id: "gm1", name: "Gamemaster", isGM: true, active: true, targets: new Set(), hotbar: { 1: "m1", 7: "gone" } };
  // A player character who is NOT on the viewed scene (tests party + off-scene HP).
  const pc = new Doc("Actor", {
    id: "pc1", name: "Seraphine", type: "character", img: "icons/sera.webp", hasPlayerOwner: true, statuses: new Set(["concentrating"]),
    system: {
      attributes: { hp: { value: 30, max: 38, temp: 0 }, ac: { value: 16 }, movement: { walk: 30 }, spell: { dc: 15 }, inspiration: true, exhaustion: 0 },
      abilities: { wis: { value: 16, mod: 3, save: { value: 5 } } },
      skills: { prc: { total: 5, passive: 15 }, ins: { total: 3, passive: 13 }, inv: { total: 1, passive: 11 } },
      details: { level: 5 },
    },
    items: new Collection(),
    itemTypes: { spell: [{}], class: [{ name: "Cleric", system: { levels: 5 } }] },
  });
  pc.rollSkill = async (config, dialog, message) => { rolls.push({ fn: "rollSkill", actor: "pc1", config, message }); return [{ total: 18 }]; };
  pc.testUserPermission = (u) => u.id === "u1";
  const player = { id: "u1", name: "Alex", isGM: false, active: true, character: pc };
  const users = new Collection([gm, player]);
  users.activeGM = gm;
  const worldPotion = { id: "potion1", uuid: "Item.potion1", documentName: "Item", name: "Potion of Healing", img: "icons/potion.webp", type: "consumable" };
  const rope = { id: "rope1", uuid: "Compendium.dnd5e.items.Item.rope1", documentName: "Item", name: "Rope, Hempen", img: "icons/rope.webp", type: "loot" };
  const table = new Doc("RollTable", { id: "rt1", name: "Wild Magic", img: "icons/table.webp", folder: null });
  table.draw = async (opts) => { rolls.push({ fn: "draw", opts }); return { roll: { total: 42 }, results: [{ name: "You turn blue" }] }; };
  table.toMessage = async (results, opts) => { rolls.push({ fn: "tableMessage", results, opts }); };
  g.game = {
    version: "14.371",
    ready: true,
    user: gm,
    users,
    actors: new Collection([pc]),
    tables: new Collection([table]),
    items: new Collection([worldPotion]),
    packs: new Collection([{ id: "dnd5e.items", collection: "dnd5e.items", title: "Items (SRD)", documentName: "Item",
      getIndex: async () => [{ _id: "rope1", name: "Rope, Hempen", img: "icons/rope.webp", type: "loot", uuid: "Compendium.dnd5e.items.Item.rope1" },
        { _id: "fb1", name: "Fireball potion recipe", img: "", type: "spell", uuid: "Compendium.dnd5e.items.Item.fb1" }] }]),
    paused: false,
    time: { worldTime: 3600 * 30, async advance(n) { this.worldTime += n; Hooks.callAll("updateWorldTime", this.worldTime, n); } },
    socket: { sent: [], handlers: {}, emit(...a) { this.sent.push(a); }, on(ev, fn) { (this.handlers[ev] ??= []).push(fn); } },
    togglePause(next, opts) { this.paused = next; this.lastPauseOpts = opts; Hooks.callAll("pauseGame", next); },
    world: { id: "w", title: "Test World" },
    system: { id: "dnd5e", version: "6.1.2" },
    modules: new Map([["foundry-touch-deck", { active: true, version: "0.1.0" }], ["monks-active-tiles", { active: true }], ["dfreds-convenient-effects", dfreds],
      ["fxmaster", fxmaster], ["sequencer", sequencerMod], ["item-piles", itemPilesMod], ["monks-tokenbar", tokenBarMod], ["breaktime", breakMod]]),
    itempiles,
    MonksTokenBar: {
      assignXP: async (tokens, o) => log("xp", tokens.map((t) => t.id), o.xp, o.reason),
      convertToLootable: async (tokens) => log("lootable", tokens.map((t) => t.id)),
    },
    BreakTime: {
      startBreak: async () => { log("break.start"); settings.set("paused", true); Hooks.callAll("updateSetting", { key: "breaktime.paused" }); },
      endBreak: async () => { log("break.end"); settings.set("paused", false); Hooks.callAll("updateSetting", { key: "breaktime.paused" }); },
    },
    i18n: { localize: (s) => s },
    settings: {
      register: (m, k, d) => settings.set(k, d.default),
      get: (m, k) => settings.get(k),
      set: (m, k, v) => settings.set(k, v),
    },
    scenes: new Collection([scene, scene2]),
    combat,
    get combats() { return new Collection(this.combat ? [this.combat] : []); },
    macros: new Collection([macro]),
    messages,
    playlists: Object.defineProperty(new Collection([playlist, tavern]), "playing", { get() { return this.filter((p) => p.playing); } }),
    journal: new Collection([journal]),
  };
  g.canvas = {
    scene,
    dimensions: { sceneRect: { x: 0, y: 0, width: 3000, height: 3000 } },
    grid: { size: 100, distance: 5 },
    // v14 keeps the map picture on the viewed Level. A tiny drawn map so demo sketching has something under it.
    level: { id: "lvl1", background: { src: DEMO_MAP } },
    tokens: {
      controlled: [token], placeables: [token], get: (id) => (id === "tok1" ? token : undefined), releaseAll() {},
      setTargets(ids, { mode = "replace" } = {}) {
        if (mode === "replace") gm.targets.clear();
        for (const id of ids) { const tk = this.get(id); if (!tk) continue; if (mode === "release") gm.targets.delete(tk); else gm.targets.add(tk); }
        Hooks.callAll("targetToken", gm, null, true);
      },
    },
    animatePan() {},
  };
  // Sequencer: a tiny database plus a Sequence builder that records what it would play.
  const db = {
    "jb2a.fire_bolt.orange": ["modules/jb2a/fire_bolt_orange.webm"],
    "jb2a.healing_generic.200px.blue": "modules/jb2a/heal.webm",
    "jb2a.explosion.01.orange": { "01": "modules/jb2a/boom.webm" },
    "psfx.impacts.fire.01": "modules/psfx/fire_impact.webm",
    "psfx.sounds.fire.whoosh": ["modules/psfx/whoosh.ogg"],
  };
  g.Sequencer = { Database: { publicFlattenedSimpleEntries: Object.keys(db), getEntry: (p) => db[p] } };
  g.Sequence = class {
    constructor() { this.steps = []; }
    effect() { const s = { kind: "effect" }; this.steps.push(s); const chain = new Proxy({}, { get: (_, k) => (k === "file" ? (f) => { s.file = f; return chain; } : () => chain) }); return chain; }
    sound() { const s = { kind: "sound" }; this.steps.push(s); const chain = { file: (f) => { s.file = f; return chain; } }; return chain; }
    async play() { log("sequence", this.steps.map((s) => `${s.kind}:${s.file}`)); }
  };
  const mods = { fxmaster, sequencer: sequencerMod, itemPiles: itemPilesMod, tokenBar: tokenBarMod, breakTime: breakMod };
  scene.view = async () => { sceneViews.push("scene1"); };
  return { embedUpdates, audioCalls, tavern, playlist, sceneViews, settings, rolls, shown, macroRuns, tileTriggers, scene, token, tokenActor, pc, combat, created, dfreds, dfredsCalls, mods, modCalls, pileState };
}
