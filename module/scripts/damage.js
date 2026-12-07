// Damage and healing actions. Group damage with saves (damage.prepare / applyRows / undo) lands here too.
import { getAdapter } from "./systems/index.js";
import { ActionError } from "./errors.js";
import { isPlayerCharacter } from "./state.js";
import { undoing } from "./recap.js";

// ---- undo for applied damage ------------------------------------------------------------------
// Kept in memory on the GM's client: at most 10 batches, each for 30 minutes. Lost when Foundry reloads.
const UNDO_MAX = 10;
const UNDO_TTL = 30 * 60 * 1000;
const undoStore = new Map(); // id -> { at, rows: [{ actorUuid, tokenId, name, before, after }] }
let undoSeq = 0;

/** Same undo store for other HP changes (the Token tab's Dmg/Heal box). Returns an undo id or null. */
export function rememberHpChange(rows) { return remember(rows); }

function remember(rows) {
  if (!rows.length) return null;
  const now = Date.now();
  for (const [id, e] of undoStore) if (now - e.at > UNDO_TTL) undoStore.delete(id);
  while (undoStore.size >= UNDO_MAX) undoStore.delete(undoStore.keys().next().value);
  const id = `u${now.toString(36)}${(++undoSeq).toString(36)}`;
  undoStore.set(id, { at: now, rows });
  return id;
}

const sameHp = (a, b) => !!a && !!b && a.value === b.value && (a.temp ?? 0) === (b.temp ?? 0);
const hpTriple = (adapter, actor, token) => {
  const hp = adapter.hp(actor, token);
  return hp ? [hp.value, hp.max, hp.temp ?? 0] : null;
};

/** Apply to one recipient with a before/after snapshot for undo. */
async function applyTracked(adapter, r, opts) {
  const before = adapter.hpSnapshot(r.actor, r.token);
  const hp = await adapter.applyDamage(r.actor, r.token, opts);
  const after = adapter.hpSnapshot(r.actor, r.token);
  const dealt = before && after ? (before.value + (before.temp ?? 0)) - (after.value + (after.temp ?? 0)) : null;
  return { hp, dealt, undo: before && after ? { actorUuid: r.actor.uuid ?? null, actorId: r.actor.id, tokenId: r.tokenId, name: r.name, before, after } : null };
}

/** The GM's targets, or explicit token ids / uuids. */
function recipientsFor(tokenIds, uuids) {
  const explicit = (Array.isArray(tokenIds) && tokenIds.length) || (Array.isArray(uuids) && uuids.length);
  const list = explicit ? damageRecipients(tokenIds, uuids) : [...game.user.targets].filter((t) => t.actor).map((t) => ({ actor: t.actor, token: t, name: t.name, tokenId: t.id }));
  if (!list.length) throw new ActionError("NO_TARGETS", explicit ? "None of those tokens could be found" : "Target a token first");
  return list.slice(0, 20);
}

const ON_SAVE = ["half", "none", "full", "basic"];
const rowKey = (r) => r.tokenId ?? r.actor.uuid ?? r.actor.id;

/**
 * Who `targets.damage` hits: tokens on the viewed scene by id, plus token/actor uuids (a dnd5e roll's
 * own targets may be a linked actor's uuid, or a token on another scene). De-duplicated by actor.
 */
export function damageRecipients(tokenIds = [], uuids = []) {
  const out = [];
  const seen = new Set();
  const push = (actor, token, name) => {
    if (!actor) return;
    const key = token?.id ? `t:${token.id}` : `a:${actor.uuid ?? actor.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ actor, token: token ?? null, name: name ?? token?.name ?? actor.name, tokenId: token?.id ?? null });
  };
  for (const id of (Array.isArray(tokenIds) ? tokenIds : []).slice(0, 20)) {
    if (typeof id !== "string") continue;
    const t = canvas.tokens.get(id);
    if (t?.actor) push(t.actor, t);
  }
  const sync = globalThis.fromUuidSync;
  for (const uuid of (Array.isArray(uuids) ? uuids : []).slice(0, 20)) {
    if (typeof uuid !== "string" || !/^(Scene|Actor|Compendium)\./.test(uuid)) continue;
    // A token on the viewed scene first (its placeable carries the right synthetic actor).
    const tm = uuid.match(/(?:^|\.)Token\.([^.]+)/);
    const onCanvas = tm ? canvas.tokens.get(tm[1]) : null;
    if (onCanvas?.actor) { push(onCanvas.actor, onCanvas); continue; }
    let doc = null;
    try { doc = sync?.(uuid) ?? null; } catch { doc = null; }
    if (!doc) {
      const am = uuid.match(/^Actor\.([^.]+)$/);
      doc = am ? game.actors.get(am[1]) : null;
    }
    if (!doc) continue;
    if (doc.documentName === "Token") { push(doc.actor, doc.object ?? null, doc.name); continue; }
    const actor = doc.documentName === "Actor" ? doc : doc.actor;
    if (!actor) continue;
    const token = actor.token?.object ?? canvas.tokens.placeables.find((t) => t.actor?.id === actor.id && t.document?.actorLink) ?? null;
    push(actor, token);
  }
  return out;
}

/** Damage parts from the deck, cleaned: [{ total, type, properties }] or null. */
export function cleanDamageParts(parts) {
  if (!Array.isArray(parts)) return null;
  return parts.filter((x) => Number.isFinite(Number(x?.total))).slice(0, 20).map((x) => ({
    total: Number(x.total), type: typeof x.type === "string" ? x.type : null,
    properties: Array.isArray(x.properties) ? x.properties.filter((s) => typeof s === "string").slice(0, 10) : [],
  }));
}

export const DAMAGE_ACTIONS = {
  /**
   * Apply damage (or healing). Recipients: explicit `tokenIds` (viewed scene) and/or `uuids` (token or
   * actor uuids, e.g. a dnd5e roll's own targets), else the GM's current targets. `parts` from a damage
   * roll keep the damage types so resistances apply; otherwise `amount` is used. multiplier: 0.5 half, 2 double.
   */
  "targets.damage": async ({ tokenIds, uuids, amount, parts, multiplier = 1, heal = false }) => {
    const explicit = (Array.isArray(tokenIds) && tokenIds.length) || (Array.isArray(uuids) && uuids.length);
    const recipients = explicit ? damageRecipients(tokenIds, uuids) : [...game.user.targets].filter((t) => t.actor).map((t) => ({ actor: t.actor, token: t, name: t.name, tokenId: t.id }));
    if (!explicit && !recipients.length) throw new ActionError("NO_TARGETS", "Target a token first");
    const m = Number(multiplier);
    if (!Number.isFinite(m) || m < 0 || m > 4) throw new ActionError("BAD_PARAMS", "multiplier must be between 0 and 4");
    const cleanParts = cleanDamageParts(parts);
    const total = cleanParts?.length ? cleanParts.reduce((n, x) => n + x.total, 0) : Number(amount);
    if (!Number.isFinite(total) || total === 0) throw new ActionError("BAD_PARAMS", "Nothing to apply");
    const adapter = getAdapter();
    const applied = [];
    const undo = [];
    for (const r of recipients.slice(0, 20)) {
      const res = await applyTracked(adapter, r, { total, parts: cleanParts, multiplier: m, heal: !!heal });
      if (res.undo) undo.push(res.undo);
      applied.push({ tokenId: r.tokenId, name: r.name, hp: res.hp });
    }
    if (!applied.length) throw new ActionError("NO_TARGETS", "None of those tokens could be found");
    return { applied, total: Math.floor(Math.abs(total) * m), undoId: remember(undo) };
  },

  /**
   * Group damage, step 1: who gets hit, each one's save (rolled in parallel) and what the damage would be
   * at full, half and double after resistances. Changes nothing except posting the save rolls.
   * PCs roll with the band's rollMode; NPC saves stay GM-only unless the band says blind or self.
   */
  "damage.prepare": async ({ tokenIds, uuids, parts, amount, save, roll = true, mode, rollMode = "public", heal = false, playerSaves = false }) => {
    const recipients = recipientsFor(tokenIds, uuids);
    const cleanParts = cleanDamageParts(parts);
    const total = cleanParts?.length ? cleanParts.reduce((n, x) => n + x.total, 0) : Number(amount);
    if (!Number.isFinite(total) || total === 0) throw new ActionError("BAD_PARAMS", "Nothing to apply");
    const adapter = getAdapter();
    let sv = null;
    if (save && !heal) {
      if (typeof save.key !== "string" || !save.key) throw new ActionError("BAD_PARAMS", "Pick which save to roll");
      const dc = save.dc == null || save.dc === "" ? null : Number(save.dc);
      if (dc != null && (!Number.isFinite(dc) || dc < 0 || dc > 99)) throw new ActionError("BAD_PARAMS", "DC must be a number");
      const onSave = ON_SAVE.includes(save.onSave) ? save.onSave : "half";
      const label = adapter.saveOptions().find((o) => o.key === save.key)?.label ?? save.key;
      sv = { key: save.key, label, dc, onSave };
    }
    const estimate = (r, multiplier) => {
      try { return adapter.estimateDamage(r.actor, { total, parts: cleanParts, multiplier, heal: !!heal }); } catch { return null; }
    };
    const rows = await Promise.all(recipients.map(async (r) => {
      const pc = isPlayerCharacter(r.actor);
      const row = {
        key: rowKey(r), tokenId: r.tokenId, uuid: r.actor.uuid ?? null, actorId: r.actor.id ?? null, name: r.name, img: r.token?.document?.texture?.src ?? r.actor.img ?? null,
        pc, hp: hpTriple(adapter, r.actor, r.token), save: null,
        estimate: { full: estimate(r, 1), half: estimate(r, 0.5), double: estimate(r, 2) },
      };
      // The players roll their characters' saves themselves (the deck asks them): leave those rows open.
      // Only the world's own character sheet (a linked token, not an unlinked copy whose saves may differ), and only
      // where the deck's pass/fail maths is the whole story (dnd5e; PF2e's degrees of success are rolled here).
      const linked = !r.actor.isToken && (r.token?.document?.actorLink ?? true);
      const playerHasIt = pc && linked && game.system?.id === "dnd5e"
        && game.users.some((u) => !u.isGM && u.active && r.actor.testUserPermission?.(u, "OWNER"));
      if (sv && roll && playerSaves && playerHasIt) { row.ask = true; return row; }
      if (sv && roll) {
        const rm = pc || ["blind", "self"].includes(rollMode) ? rollMode : "gm";
        try { row.save = await adapter.rollSave(r.actor, { key: sv.key, dc: sv.dc, mode, rollMode: rm }); }
        catch (e) { row.error = e.message ?? String(e); }
      }
      return row;
    }));
    return { rows, total: Math.abs(total), heal: !!heal, save: sv };
  },

  /**
   * Group damage, step 2: apply per row. multiplier 0 / 0.25 / 0.5 / 1 / 2 keeps damage types (resistances);
   * override applies exactly that many points instead. Returns an undoId for damage.undo.
   */
  "damage.applyRows": async ({ parts, amount, heal = false, rows }) => {
    if (!Array.isArray(rows) || !rows.length) throw new ActionError("BAD_PARAMS", "No rows to apply");
    const cleanParts = cleanDamageParts(parts);
    const total = cleanParts?.length ? cleanParts.reduce((n, x) => n + x.total, 0) : Number(amount);
    if (!Number.isFinite(total)) throw new ActionError("BAD_PARAMS", "Nothing to apply");
    const adapter = getAdapter();
    const applied = [], skipped = [], undo = [];
    for (const row of rows.slice(0, 20)) {
      const [r] = damageRecipients(row?.tokenId ? [row.tokenId] : [], row?.uuid ? [row.uuid] : []);
      if (!r) { skipped.push({ key: row?.tokenId ?? row?.uuid ?? "?", name: row?.name ?? "?", reason: "missing" }); continue; }
      const override = row.override == null || row.override === "" ? null : Number(row.override);
      const m = Number(row.multiplier ?? 1);
      if (override != null && (!Number.isFinite(override) || override < 0)) throw new ActionError("BAD_PARAMS", `${r.name}: amount must be 0 or more`);
      if (override == null && (!Number.isFinite(m) || m < 0 || m > 4)) throw new ActionError("BAD_PARAMS", "multiplier must be between 0 and 4");
      if (override === 0 || (override == null && m === 0)) { applied.push({ key: rowKey(r), name: r.name, hp: hpTriple(adapter, r.actor, r.token), dealt: 0 }); continue; }
      const opts = override != null ? { total: override, parts: null, multiplier: 1, heal: !!heal } : { total, parts: cleanParts, multiplier: m, heal: !!heal };
      const res = await applyTracked(adapter, r, opts);
      if (res.undo) undo.push(res.undo);
      applied.push({ key: rowKey(r), name: r.name, hp: hpTriple(adapter, r.actor, r.token), dealt: res.dealt });
    }
    if (!applied.length) throw new ActionError("NO_TARGETS", "None of those tokens could be found");
    return { applied, skipped, undoId: remember(undo) };
  },

  /**
   * Put HP back as it was before a damage batch. A creature whose HP changed since (healed, hit again) is
   * skipped unless force. Doesn't undo side effects: concentration checks, death saves, defeated status.
   */
  "damage.undo": async ({ undoId, force = false }) => {
    const entry = typeof undoId === "string" ? undoStore.get(undoId) : null;
    if (!entry || Date.now() - entry.at > UNDO_TTL) { if (entry) undoStore.delete(undoId); throw new ActionError("NOT_FOUND", "That damage can't be undone any more (too old, already undone, or Foundry reloaded)"); }
    const adapter = getAdapter();
    const restored = [], skipped = [], keep = [];
    for (const row of entry.rows) {
      const token = row.tokenId ? canvas.tokens.get(row.tokenId) : null;
      let actor = token?.actor ?? null;
      if (!actor && row.actorUuid && globalThis.fromUuidSync) { try { actor = fromUuidSync(row.actorUuid) ?? null; } catch { actor = null; } }
      actor ??= game.actors.get(row.actorId) ?? null;
      if (!actor) { skipped.push({ name: row.name, reason: "missing" }); continue; }
      const now = adapter.hpSnapshot(actor, token);
      if (!force && !sameHp(now, row.after)) { skipped.push({ name: row.name, reason: "changed" }); keep.push(row); continue; }
      // The recap takes the undone hit out instead of counting this as healing.
      const mark = actor.uuid ?? null;
      if (mark) undoing.add(mark);
      try { await adapter.restoreHp(actor, token, row.before); } finally { if (mark) undoing.delete(mark); }
      const hp = adapter.hp(actor, token);
      restored.push({ name: row.name, hp: hp ? [hp.value, hp.max, hp.temp ?? 0] : null });
    }
    // Rows skipped because they changed stay undoable with force; everything else is done.
    if (keep.length) entry.rows = keep; else undoStore.delete(undoId);
    return { restored, skipped, undoId: keep.length ? undoId : null };
  },
};
