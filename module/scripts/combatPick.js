// Which combat the deck shows and drives. Foundry's game.combat is whatever the GM's tracker happens to be viewing,
// which can be an old fight on another scene (QA on a big world: the deck drove a months-old combat, and players'
// initiative went into it). The deck instead follows the scene the GM is looking at.

/**
 * Pick the combat for a scene. Pure. combats: [{ id, sceneId (null = not linked to a scene), active, started,
 * tokenSceneIds: [sceneId of each combatant's token] }].
 * A combat linked to the scene wins (active, then started, then newest). A combat that isn't linked to any scene
 * counts only if it is empty or has someone on this scene. Combats tied to other scenes never count.
 */
export function pickCombat(combats, sceneId) {
  if (!sceneId) return null;
  const best = (list) => list.find((c) => c.active) ?? list.find((c) => c.started) ?? list.at(-1) ?? null;
  const linked = combats.filter((c) => c.sceneId === sceneId);
  if (linked.length) return best(linked);
  const loose = combats.filter((c) => c.sceneId == null && (!c.tokenSceneIds.length || c.tokenSceneIds.includes(sceneId)));
  return best(loose);
}

const summary = (c) => ({
  id: c.id, sceneId: c.scene?.id ?? null, active: !!c.active, started: !!c.started,
  tokenSceneIds: [...(c.combatants ?? [])].map((x) => x.token?.parent?.id ?? x.sceneId ?? c.scene?.id ?? null).filter(Boolean),
});

/**
 * The combat the deck works with: the one for the scene the GM is viewing. Only with no viewed scene at all does
 * it fall back to the active scene. (Falling back whenever the viewed scene had no fight sent "Start" and players'
 * initiative on a new scene into the old fight on the players' scene.)
 */
export function deckCombat() {
  const all = game.combats?.contents ?? [...(game.combats ?? [])];
  if (!all.length) return null;
  const sceneId = canvas?.scene?.id ?? game.scenes?.viewed?.id ?? game.scenes?.active?.id ?? null;
  const pick = pickCombat(all.map(summary), sceneId);
  return pick ? all.find((c) => c.id === pick.id) ?? null : null;
}

/**
 * Run fn with game.combat pointing at this combat. System code (dnd5e's rollInitiative) adds and rolls into
 * game.combat, so this is how a roll lands in the fight the deck means rather than the one the tracker shows.
 */
// One at a time: two overlapping calls would each save and restore game.combat, and the later restore could
// leave the override in place for good (or drop it under the other call). Initiative rolls are quick.
let combatQueue = Promise.resolve();
export function withCombat(combat, fn) {
  if (!combat) return fn();
  const run = async () => {
    // Its turn in the queue came: the fight may have been ended meanwhile.
    if (typeof game.combats?.get === "function" && combat.id && !game.combats.get(combat.id)) {
      throw Object.assign(new Error("That fight has ended."), { code: "NO_COMBAT" });
    }
    if (game.combat === combat) return fn();
    const own = Object.getOwnPropertyDescriptor(game, "combat"); // Foundry: none (a getter on Game); tests: a plain field
    Object.defineProperty(game, "combat", { get: () => combat, configurable: true });
    try { return await fn(); } finally {
      if (own) Object.defineProperty(game, "combat", own); else delete game.combat;
    }
  };
  const p = combatQueue.then(run, run);
  combatQueue = p.catch(() => {});
  return p;
}

/**
 * The viewed scene's fight, starting one if there is none. Two taps at once (two decks rolling initiative as a
 * fight begins) share the one being created instead of making two encounters.
 */
const creating = new Map(); // sceneId -> Promise<Combat>
export function sceneCombat(scene) {
  const have = deckCombat();
  if (have) return Promise.resolve(have);
  if (!creating.has(scene.id)) {
    const p = Promise.resolve(Combat.create({ scene: scene.id, active: true })).finally(() => creating.delete(scene.id));
    creating.set(scene.id, p);
  }
  return creating.get(scene.id);
}

/** Add token documents to a combat, skipping ones already in it. Returns how many were added. */
export async function addCombatants(combat, scene, tokens) {
  const existing = new Set(combat.combatants.map((c) => c.tokenId));
  const fresh = tokens.filter((t) => !existing.has(t.id));
  if (!fresh.length) return 0;
  if (TokenDocument.createCombatants) await TokenDocument.createCombatants(fresh, { combat });
  else await combat.createEmbeddedDocuments("Combatant", fresh.map((t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
  return fresh.length;
}
