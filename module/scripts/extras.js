// Optional-module extras, each only when that module is active:
//   Midi-QOL          damage waiting for the GM (its "no card" / "PCs only" modes) → apply, halve, double or skip
//   Syrinscape Control search moods and sounds, play, stop all
//   Monk's Common Display what the table display shows (GM view, scene, combat, selected token) and focuses on
//   Monk's Enhanced Journal slideshows: play, pause, stop, next, previous
// The APIs used were read from each module's v14 source (see docs/PLAN-v0.10.md).
import { getAdapter } from "./systems/index.js";
import { ActionError, need } from "./errors.js";
import { isActive } from "./compat.js";
import { MODULE_ID } from "./constants.js";

// ---- capability checks ---------------------------------------------------------------------------
export const hasMidi = () => isActive("midi-qol");
export const hasSyrinscape = () => isActive("syrinscape-control") && typeof globalThis.syrinscapeControl?.utils?.playMood === "function";
export const hasCommonDisplay = () => isActive("monks-common-display") && !!game.settings.settings.get("monks-common-display.screen");
export const hasMejSlides = () => isActive("monks-enhanced-journal") && typeof game.MonksEnhancedJournal?.getMEJType === "function";

// ---- Midi-QOL: damage waiting for approval -------------------------------------------------------
const MIDI = "midi-qol";
/** Midi modes where it posts the damage card without applying (all, or player characters only). */
const WAITING_MODES = new Set(["noCard", "noCardMisses", "yesCardNPC"]);

/** The damage list on a Midi GM card (stored as JSON-safe data), or []. */
function midiList(m) {
  const raw = m.flags?.[MIDI]?.undoDamage;
  if (!Array.isArray(raw)) return [];
  return raw;
}

/** Flag keys can't contain dots (Foundry would nest them); uuids are full of them. */
const flagKey = (k) => String(k).replace(/[.]/g, "_");

/** Targets on a Midi damage card that still need the GM: [{ targetUuid, actorUuid, name, amount, hpBefore }]. */
export function midiPending(m) {
  if (!hasMidi()) return null;
  const mode = m.system?.autoApplyDamage ?? m.flags?.[MIDI]?.autoApplyDamage;
  const list = midiList(m);
  if (!list.length || !WAITING_MODES.has(mode)) return null;
  const done = m.flags?.[MODULE_ID]?.midi ?? {};
  const out = [];
  for (const d of list) {
    const key = d.targetUuid ?? d.actorUuid;
    if (!key || done[flagKey(key)]) continue;
    let actor = null;
    try { actor = globalThis.fromUuidSync?.(d.actorUuid) ?? null; } catch { actor = null; }
    // "PCs only": Midi already applied damage to NPCs on this card.
    if (mode === "yesCardNPC" && actor && actor.type !== "character") continue;
    const detail = Array.isArray(d.damageDetail) ? d.damageDetail : [];
    const fromDetail = detail.reduce((n, x) => n + (!["temphp", "midi-none", "vitality", "maximum"].includes(x?.type) ? Number(x?.value) || 0 : 0), 0);
    const amount = Math.round(Number(d.totalDamage ?? fromDetail ?? d.hpDamage) || 0);
    let name = actor?.name ?? null;
    try { name = globalThis.fromUuidSync?.(d.targetUuid)?.name ?? name; } catch { /* keep actor name */ }
    out.push({ key, targetUuid: d.targetUuid ?? null, actorUuid: d.actorUuid ?? null, name: name ?? "?", amount, healing: amount < 0 });
  }
  return out.length ? out : null;
}

// ---- Monk's Common Display -----------------------------------------------------------------------
const MCD = "monks-common-display";
export function displayState() {
  if (!hasCommonDisplay()) return null;
  const get = (k) => { try { return game.settings.get(MCD, k); } catch { return null; } };
  const perScene = !!get("per-scene");
  const flag = (k) => (perScene ? canvas?.scene?.getFlag?.(MCD, k) : null);
  return { screen: flag("screen") ?? get("screen") ?? "gm", focus: flag("focus") ?? get("focus") ?? "gm", screenOn: !!get("screen-toggle"), focusOn: !!get("focus-toggle"), perScene };
}

// ---- Monk's Enhanced Journal slideshows ----------------------------------------------------------
const MEJ = "monks-enhanced-journal";
export function slideshows() {
  if (!hasMejSlides()) return null;
  const out = [];
  for (const j of game.journal ?? []) {
    let type = null;
    try { type = game.MonksEnhancedJournal.getMEJType(j); } catch { type = null; }
    if (type !== "slideshow") continue;
    const page = j.pages?.contents?.[0];
    out.push({ id: j.id, name: j.name, state: page?.flags?.[MEJ]?.playstate ?? "stopped", slides: (page?.flags?.[MEJ]?.slides ?? []).length });
    if (out.length >= 40) break;
  }
  return out;
}
/** A slideshow's sheet, built without rendering, the way Monk's own journal sidebar buttons do it. */
function slideSheet(journal) {
  const page = journal?.pages?.contents?.[0];
  if (!page) throw new ActionError("NOT_FOUND", "That slideshow has no slides");
  game.MonksEnhancedJournal.fixType?.(page);
  const cls = page._getSheetClass ? page._getSheetClass() : null;
  const sheet = cls ? new cls({ document: page, render: false }) : null;
  if (!sheet?.playSlideshow) throw new ActionError("NOT_SUPPORTED", "This version of Monk's Enhanced Journal can't be controlled from the deck");
  return sheet;
}

// ---- Syrinscape ----------------------------------------------------------------------------------
const syr = () => {
  if (!hasSyrinscape()) throw new ActionError("NOT_AVAILABLE", "Syrinscape Control is not active");
  return globalThis.syrinscapeControl;
};
function syrSounds() {
  const data = syr().storage?.soundData;
  const list = data?.contents ?? (typeof data?.values === "function" ? [...data.values()] : Array.isArray(data) ? data : []);
  return list.filter((x) => x && typeof x.id === "string");
}

export const EXTRA_ACTIONS = {
  // Midi-QOL
  /** Apply (multiplier 1 / 0.5 / 2) or skip one target's damage from a Midi card. Applied exactly: Midi already did resistances. */
  "midi.apply": async ({ messageId, key, multiplier = 1, skip = false }) => {
    if (!hasMidi()) throw new ActionError("NOT_AVAILABLE", "Midi-QOL is not active");
    const m = game.messages.get(need(messageId, "messageId"));
    if (!m) throw new ActionError("NOT_FOUND", "That damage card is gone");
    const row = (midiPending(m) ?? []).find((x) => x.key === key);
    if (!row) throw new ActionError("NOT_FOUND", "Already handled");
    let result = { name: row.name, skipped: true };
    if (!skip) {
      const mult = Number(multiplier);
      if (![0.5, 1, 2].includes(mult)) throw new ActionError("BAD_PARAMS", "multiplier must be 0.5, 1 or 2");
      let doc = null;
      try { doc = globalThis.fromUuidSync?.(row.targetUuid ?? row.actorUuid) ?? null; } catch { doc = null; }
      const actor = doc?.documentName === "Token" ? doc.actor : doc?.documentName === "Actor" ? doc : doc?.actor ?? null;
      if (!actor) throw new ActionError("NOT_FOUND", `${row.name} isn't in this world any more`);
      const token = doc?.documentName === "Token" ? doc.object ?? null : null;
      const amount = Math.floor(Math.abs(row.amount) * mult);
      const hp = await getAdapter().applyDamage(actor, token, { total: amount, parts: null, multiplier: 1, heal: row.healing });
      result = { name: row.name, dealt: amount, hp };
    }
    await m.update({ [`flags.${MODULE_ID}.midi.${flagKey(row.key)}`]: skip ? "skipped" : "applied" });
    return result;
  },

  // Syrinscape
  "syrinscape.search": async ({ query = "", limit = 60 }) => {
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    const hits = syrSounds().filter((x) => {
      const hay = `${x.name} ${x.soundset ?? ""} ${x.type ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const moods = hits.filter((x) => x.type === "mood" || x.id.startsWith("m:"));
    const rest = hits.filter((x) => !(x.type === "mood" || x.id.startsWith("m:")));
    const pick = [...moods, ...rest].slice(0, Math.min(200, Number(limit) || 60));
    return { total: hits.length, results: pick.map((x) => ({ id: x.id, name: x.name, set: x.soundset ?? null, kind: x.type === "mood" || x.id.startsWith("m:") ? "mood" : x.sub_type ?? "element" })) };
  },
  "syrinscape.play": async ({ id }) => {
    const S = syr();
    need(id, "id");
    const isMood = String(id).startsWith("m:");
    const ok = isMood ? await S.utils.playMood(id) : await S.utils.playElement(id);
    if (ok === false) throw new ActionError("NOT_PLAYED", "Syrinscape didn't play it. Check that Syrinscape is signed in (module settings) and its player is open.");
    return { playing: true, id };
  },
  "syrinscape.stopAll": async () => { await syr().utils.stopAll(); return { ok: true }; },

  // Monk's Common Display
  /** What the table display shows: screen gm|scene|combat|controlled|<tokenId>, focus the same; on/off for each. */
  "display.set": async ({ screen, focus, screenOn, focusOn }) => {
    if (!hasCommonDisplay()) throw new ActionError("NOT_AVAILABLE", "Monk's Common Display is not active");
    const ok = (v) => typeof v === "string" && /^(gm|scene|combat|controlled|[A-Za-z0-9]{16})$/.test(v);
    const perScene = !!game.settings.get(MCD, "per-scene");
    for (const [k, v] of [["screen", screen], ["focus", focus]]) {
      if (v == null) continue;
      if (!ok(v)) throw new ActionError("BAD_PARAMS", `${k} must be gm, scene, combat, controlled or a token id`);
      if (perScene && canvas?.scene) await canvas.scene.setFlag(MCD, k, v);
      else await game.settings.set(MCD, k, v);
    }
    if (screenOn != null) await game.settings.set(MCD, "screen-toggle", !!screenOn);
    if (focusOn != null) await game.settings.set(MCD, "focus-toggle", !!focusOn);
    return displayState();
  },

  // Monk's Enhanced Journal
  "slideshow.control": async ({ journalId, op }) => {
    if (!hasMejSlides()) throw new ActionError("NOT_AVAILABLE", "Monk's Enhanced Journal is not active");
    const journal = game.journal.get(need(journalId, "journalId"));
    if (!journal) throw new ActionError("NOT_FOUND", "Slideshow not found");
    const sheet = slideSheet(journal);
    switch (op) {
      case "play": await sheet.playSlideshow(); break;
      case "pause": await sheet.pauseSlideshow(); break;
      case "stop": await sheet.stopSlideshow(); break;
      case "next": sheet.nextSlide(); break;
      case "prev": sheet.previousSlide(); break;
      default: throw new ActionError("BAD_PARAMS", "op must be play, pause, stop, next or prev");
    }
    return { name: journal.name, state: journal.pages.contents[0]?.flags?.[MEJ]?.playstate ?? null };
  },
};
