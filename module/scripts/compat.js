// Foundry v14 API wrappers, so version-sensitive calls live in one place.
import { MODULE_ID } from "./constants.js";

/** Deck message modes: public | gm | blind | self (v14 "Chat Message Visibility Modes"). */
const LEGACY_ROLL_MODES = { public: "publicroll", gm: "gmroll", blind: "blindroll", self: "selfroll" };

export function normalizeMode(mode) {
  const m = String(mode ?? "public").replace(/roll$/, "");
  return ["public", "gm", "blind", "self"].includes(m) ? m : "public";
}

/** Options object for Roll#toMessage / ChatMessage.create in v14, with a pre-v14 fallback. */
export function messageOptions(mode) {
  const m = normalizeMode(mode);
  if (CONFIG.ChatMessage?.modes && m in CONFIG.ChatMessage.modes) return { messageMode: m };
  return { rollMode: LEGACY_ROLL_MODES[m] };
}

/** Value to pass where a system still asks for "rollMode" (dnd5e 6 accepts v14 mode keys). */
/** A hidden token's rolls stay GM-only unless the GM already chose Blind or Self (players can't see the creature). */
export function hiddenAwareMode(mode, token) {
  const hidden = !!(token?.document?.hidden ?? token?.hidden);
  if (!hidden) return mode;
  const m = normalizeMode(mode);
  return m === "blind" || m === "self" || m === "gm" ? mode : "gm";
}

export function systemRollMode(mode) {
  const m = normalizeMode(mode);
  return CONFIG.ChatMessage?.modes && m in CONFIG.ChatMessage.modes ? m : LEGACY_ROLL_MODES[m];
}

/**
 * A chat speaker for the GM user themself. ChatMessage.getSpeaker() with no actor falls back to the
 * *controlled token*, which made deck dice-tray rolls and table draws speak as the selected token.
 */
export function userSpeaker(user = game.user) {
  const fromUser = globalThis.ChatMessage?._getSpeakerFromUser;
  if (typeof fromUser === "function") {
    try { return fromUser.call(globalThis.ChatMessage, { scene: canvas?.scene ?? null, user, alias: user?.name }); } catch { /* fall through */ }
  }
  return { scene: canvas?.scene?.id ?? null, actor: null, token: null, alias: user?.name ?? "Gamemaster" };
}

export async function enrich(html, { relativeTo, rollData } = {}) {
  if (!html) return "";
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const out = await TE.enrichHTML(html, { secrets: true, relativeTo, rollData, async: true });
  return absolutizeHtml(out);
}

/** Turn Foundry-relative asset paths into absolute URLs the deck can load. */
export function absUrl(path) {
  if (!path) return null;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  const route = foundry.utils?.getRoute ? foundry.utils.getRoute(path.replace(/^\//, "")) : `/${path.replace(/^\//, "")}`;
  return new URL(route, window.location.origin).href;
}

export function absolutizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  for (const el of doc.querySelectorAll("[src]")) el.setAttribute("src", absUrl(el.getAttribute("src")));
  for (const el of doc.querySelectorAll("a[href]")) {
    const href = el.getAttribute("href");
    if (href && !href.startsWith("#") && !/^(https?:|mailto:)/i.test(href)) el.setAttribute("href", absUrl(href));
  }
  return doc.body.innerHTML;
}

export async function showJournal(doc, { force = true, users } = {}) {
  const Journal = foundry.documents?.collections?.Journal ?? globalThis.Journal;
  // To the players only: popping it open on the GM's own screen (QA) covered the map mid-game.
  const to = users ?? game.users.filter((u) => u.active && !u.isGM).map((u) => u.id);
  if (!to.length) return null;
  return Journal.show(doc, { force, users: to });
}

export function stripHtml(html) {
  return new DOMParser().parseFromString(html ?? "", "text/html").body.textContent ?? "";
}

export const isActive = (id) => !!game.modules.get(id)?.active;

/** Keys of everything currently applied to an actor, as the deck's condition catalog names them:
 *  core status ids, plus the lower-cased names of DFReds convenient effects. */
export function appliedKeys(actor) {
  const out = [];
  for (const id of actor?.statuses ?? []) out.push(String(id));
  for (const e of actor?.appliedEffects ?? actor?.effects ?? []) {
    if (e?.flags?.["dfreds-convenient-effects"]?.isConvenient) out.push(String(e.name).toLowerCase());
  }
  return out;
}

export const flagGroup = (doc) =>
  String(doc.getFlag?.(MODULE_ID, "group") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
