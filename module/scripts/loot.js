// Filling Item Piles loot piles from the deck: what's in a pile, add/remove items and coins, roll a loot
// table into it, and search items (world + Item compendiums). API from Item Piles 3.x (game.itempiles.API).
import { absUrl } from "./compat.js";
import { ActionError, need } from "./errors.js";
import { hasItemPiles } from "./integrations.js";

const api = () => { if (!hasItemPiles()) throw new ActionError("NOT_AVAILABLE", "Item Piles is not active"); return game.itempiles.API; };
const MAX_ITEMS = 60;

/** What a pile holds, for the token panel: { items:[{id,name,img,qty,type}], coins:[{abbr,name,img,qty}] }. Never throws. */
export function pileContents(doc) {
  try {
    const A = game.itempiles.API;
    const items = (A.getActorItems(doc) ?? []).slice(0, MAX_ITEMS).map((i) => ({
      id: i.id, name: i.name, img: absUrl(i.img), type: i.type, qty: Number(A.getItemQuantity?.(i) ?? i.system?.quantity ?? 1) || 1,
    }));
    const coins = (A.getActorCurrencies(doc, { getAll: true }) ?? []).filter((c) => c.type === "attribute" || c.abbreviation).map((c) => ({
      abbr: String(c.abbreviation ?? c.name).replace(/\{#\}\s*/, "").trim(), name: c.name, img: absUrl(c.img), qty: Number(c.quantity) || 0,
    }));
    return { items, coins };
  } catch (e) { console.warn("Touch Deck | pile contents", e); return { items: [], coins: [] }; }
}

function pileDoc(tokenId) {
  const t = canvas.tokens.get(need(tokenId, "tokenId"));
  if (!t) throw new ActionError("NOT_FOUND", "Token not on the viewed scene");
  if (!api().isValidItemPile(t.document)) throw new ActionError("NOT_A_PILE", `${t.name} isn't a loot pile`);
  return t.document;
}
const refresh = () => Hooks.callAll("foundry-touch-deck.refresh", "selected");
const count = (q) => { const n = Math.floor(Number(q)); if (!Number.isFinite(n) || n < 1 || n > 9999) throw new ActionError("BAD_PARAMS", "quantity must be 1–9999"); return n; };

// Compendium indexes are cached per session; Item packs only.
const indexCache = new Map();
async function packIndex(pack) {
  if (!indexCache.has(pack.collection)) indexCache.set(pack.collection, pack.getIndex({ fields: ["img", "type"] }).then((ix) => [...ix]).catch(() => []));
  return indexCache.get(pack.collection);
}
const LOOT_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack", "treasure", "armor", "shield", "book", "ammo", "kit"]);

export const LOOT_ACTIONS = {
  /** Items to put in a pile: world items first, then Item compendiums. Spells, classes, feats etc. left out. */
  "items.search": async ({ query = "", limit = 40 }) => {
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return { results: [] };
    const hit = (name) => { const n = String(name).toLowerCase(); return words.every((w) => n.includes(w)); };
    const lootish = (type) => !type || LOOT_TYPES.has(type);
    const want = Math.min(100, Number(limit) || 40);
    const max = want * 3;
    const out = [];
    for (const i of game.items) {
      if (out.length >= max) break;
      if (lootish(i.type) && hit(i.name)) out.push({ uuid: i.uuid, name: i.name, img: absUrl(i.img), type: i.type, source: "World" });
    }
    for (const pack of game.packs.filter((p) => p.documentName === "Item")) {
      if (out.length >= max) break;
      for (const e of await packIndex(pack)) {
        if (out.length >= max) break;
        if (lootish(e.type) && hit(e.name)) out.push({ uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, img: absUrl(e.img), type: e.type ?? null, source: pack.title });
      }
    }
    const q = words.join(" ");
    const rank = (x) => { const n = x.name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : 2; };
    return { results: out.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x).slice(0, want) };
  },

  /** Put items in a pile: [{ uuid, quantity }]. Same-named items stack (Item Piles merges them). */
  "pile.addItems": async ({ tokenId, items }) => {
    const doc = pileDoc(tokenId);
    if (!Array.isArray(items) || !items.length || items.length > 20) throw new ActionError("BAD_PARAMS", "items must be a list of 1–20 { uuid, quantity }");
    const add = [];
    for (const x of items) {
      const item = await fromUuid(need(x?.uuid, "uuid"));
      if (!item || item.documentName !== "Item") throw new ActionError("NOT_FOUND", "That item isn't available any more");
      add.push({ item, quantity: count(x.quantity ?? 1) });
    }
    await api().addItems(doc, add);
    refresh();
    return { added: add.map((x) => `${x.quantity > 1 ? `${x.quantity}× ` : ""}${x.item.name}`) };
  },

  /** Take some (or all) of one item out of a pile. */
  "pile.removeItem": async ({ tokenId, itemId, quantity }) => {
    const doc = pileDoc(tokenId);
    const A = api();
    const item = (A.getActorItems(doc) ?? []).find((i) => i.id === need(itemId, "itemId"));
    if (!item) throw new ActionError("NOT_FOUND", "That item isn't in the pile any more");
    const have = Number(A.getItemQuantity?.(item) ?? 1) || 1;
    const q = quantity == null ? have : Math.min(have, count(quantity));
    await A.removeItems(doc, [{ _id: item.id, quantity: q }]);
    refresh();
    return { name: item.name, removed: q, left: have - q };
  },

  /** Add (or take away) coins: { coins: { gp: 25, sp: 4 } } using the system's abbreviations. */
  "pile.coins": async ({ tokenId, coins, remove = false }) => {
    const doc = pileDoc(tokenId);
    if (!coins || typeof coins !== "object") throw new ActionError("BAD_PARAMS", "coins must be like { gp: 10 }");
    const parts = Object.entries(coins).map(([k, v]) => [String(k).trim(), Math.floor(Number(v))]).filter(([k, v]) => /^[a-z]{1,6}$/i.test(k) && v > 0 && v <= 1_000_000);
    if (!parts.length) throw new ActionError("BAD_PARAMS", "Enter at least one amount");
    const text = parts.map(([k, v]) => `${v}${k.toUpperCase()}`).join(" ");
    const A = api();
    if (remove) await A.removeCurrencies(doc, text); else await A.addCurrencies(doc, text);
    refresh();
    return { text, removed: !!remove };
  },

  /** Roll a roll table into the pile (Item Piles turns item results into items, coin results into coins). */
  "pile.rollTable": async ({ tokenId, tableId, times = 1 }) => {
    const doc = pileDoc(tokenId);
    const table = game.tables.get(need(tableId, "tableId"));
    if (!table) throw new ActionError("NOT_FOUND", "Roll table not found");
    const n = Math.min(20, count(times));
    const got = await api().rollItemTable(table, { timesToRoll: String(n), targetActor: doc.actor ?? doc, displayChat: false });
    refresh();
    const names = (Array.isArray(got) ? got : []).map((x) => `${x.quantity > 1 ? `${x.quantity}× ` : ""}${x.item?.name ?? x.name ?? "?"}`);
    return { table: table.name, rolled: n, added: names };
  },
};
