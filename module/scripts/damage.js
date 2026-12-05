// Damage and healing actions. Group damage with saves (damage.prepare / applyRows / undo) lands here too.
import { getAdapter } from "./systems/index.js";
import { ActionError } from "./errors.js";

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
    for (const r of recipients.slice(0, 20)) {
      const hp = await adapter.applyDamage(r.actor, r.token, { total, parts: cleanParts, multiplier: m, heal: !!heal });
      applied.push({ tokenId: r.tokenId, name: r.name, hp });
    }
    if (!applied.length) throw new ActionError("NO_TARGETS", "None of those tokens could be found");
    return { applied, total: Math.floor(Math.abs(total) * m) };
  },
};
