// Pages for a scene: a page linked to scenes (page.scenes ids, page.sceneNames for show and for layouts
// imported into another world) opens by itself when that scene comes up, and can hide on other scenes.
// Pure helpers plus startSceneFollow(), which main.jsx starts with the store's signals (no store import
// here, so node tests can use the helpers).
import { effect } from "@preact/signals";

/** Per-device follow modes: the scene the GM is viewing, the scene the players are on, or never switch. */
export const FOLLOW_MODES = ["viewed", "active", "off"];
export const FOLLOW_KEY = "ftd.follow";
const LAST_KEY = "ftd.followScene";

export const normalizeFollow = (m) => (FOLLOW_MODES.includes(m) ? m : "viewed");

/** The scene that drives the deck for this mode, or null (off, or nothing to follow). */
export function currentSceneId(state, mode) {
  if (mode === "off") return null;
  if (mode === "active") return state?.scenes?.find((s) => s.active)?.id ?? (state?.scene?.active ? state.scene.id : null);
  return state?.scene?.id ?? null;
}

/** Name of a scene id from state (the viewed scene or the navigation list), for labels. */
export function sceneName(state, id) {
  if (!id) return null;
  if (state?.scene?.id === id) return state.scene.name;
  return state?.scenes?.find((s) => s.id === id)?.name ?? null;
}

export const isLinked = (page) => Array.isArray(page?.scenes) && page.scenes.length > 0;

/** Is this page linked to the scene (by id; by name when the ids came from another world)? */
export function linkedTo(page, sceneId, name) {
  if (!sceneId || !page) return false;
  if (page.scenes?.includes(sceneId)) return true;
  const n = String(name ?? "").toLowerCase();
  return !!n && !!page.sceneNames?.some((x) => String(x).toLowerCase() === n);
}

/** The first page linked to this scene, or null. An id match wins over a name match. */
export function pageForScene(pages = [], sceneId, name) {
  if (!sceneId) return null;
  return pages.find((p) => p.scenes?.includes(sceneId)) ?? pages.find((p) => linkedTo(p, sceneId, name)) ?? null;
}

/**
 * Pages to show as tabs. While editing, every page (never hide what you're editing). Otherwise pages set to
 * "Hide on other scenes" are left out unless linked to this scene. With no scene known, nothing hides, and
 * if every page would hide, all show.
 */
export function visiblePages(pages = [], sceneId, { editing = false, name, profile = null } = {}) {
  if (editing) return pages;
  // Device profiles: a page limited to some profiles only shows on devices using one of them.
  const forDevice = profile ? pages.filter((p) => !p.profiles?.length || p.profiles.includes(profile)) : pages;
  const base = forDevice.length ? forDevice : pages;
  if (!sceneId) return base;
  const shown = base.filter((p) => !(p.hideOffScene && isLinked(p)) || linkedTo(p, sceneId, name));
  return shown.length ? shown : base;
}

/**
 * One step of following: given the last scene seen and the current situation, what to remember and which
 * page to open (null = stay). Only a change of scene switches; a missing scene (offline) is not a change;
 * while editing or with following off the scene is remembered but the page stays.
 */
export function followStep(last, { sceneId, name, mode, editing, pages, pageId }) {
  if (!sceneId) return { last, switchTo: null };
  if (sceneId === last) return { last, switchTo: null };
  if (mode === "off" || editing) return { last: sceneId, switchTo: null };
  const page = pageForScene(pages, sceneId, name);
  return { last: sceneId, switchTo: page && page.id !== pageId ? page.id : null };
}

/**
 * Watch the scene and open its page when it changes. Never switches tabs: if the Deck tab isn't open the
 * page is ready when you get there. deps: { state, deck, deckPage, setDeckPage, editing, follow } (signals
 * and the store's setter). Returns the effect's dispose function.
 */
export function startSceneFollow({ state, deck, deckPage, setDeckPage, editing, follow, storage = globalThis.localStorage }) {
  let last = storage?.getItem(LAST_KEY) ?? null;
  return effect(() => {
    const mode = follow.value;
    const sid = currentSceneId(state.value, mode === "off" ? "viewed" : mode);
    const doc = deck.value;
    const isEditing = editing.value;
    if (!doc) return;
    const step = followStep(last, { sceneId: sid, name: sceneName(state.value, sid), mode, editing: isEditing, pages: doc.pages, pageId: deckPage.peek() });
    if (step.last !== last) { last = step.last; try { storage?.setItem(LAST_KEY, last); } catch { /* private mode */ } }
    if (step.switchTo) setDeckPage(step.switchTo);
  });
}
