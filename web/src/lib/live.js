// "Live" key state, Material Deck style: a key reflects Foundry's current state, not just its label.
// Returns { on: true|false|"mixed"|null, badge?, img?, hp? } for a deck button.
import { state } from "../store.js";
import { nextUp } from "./combat.js";

const near = (a, b) => Math.abs((a ?? -1) - (b ?? -2)) < 0.02;
const lower = (x) => String(x ?? "").toLowerCase();

export function liveStatus(b) {
  const s = state.value;
  const p = b.params ?? {};
  switch (b.action) {
    case "light.group": {
      const g = s.lightGroups.find((x) => lower(x.name) === lower(p.group) && (!p.kind || x.kind === p.kind));
      return g ? { on: g.on, badge: `${g.count}` } : { on: null, missing: true };
    }
    case "light.all": {
      if (!s.lights.length) return { on: null };
      const n = s.lights.filter((l) => l.on).length;
      const allOn = n === s.lights.length, allOff = n === 0;
      // One-shot key: glow when already true, but never look "disabled".
      return { on: (p.on ? allOn : allOff) || null };
    }
    case "scene.darkness": return { on: near(s.scene?.darkness, p.value) || null };
    case "audio.playlist": {
      const pl = s.playlists.find((x) => x.id === p.playlistId) ?? s.playlists.find((x) => x.name === p.name);
      return pl ? { on: pl.playing } : { on: null, missing: true };
    }
    case "audio.stopAll": return { on: null, badge: s.playlists.some((x) => x.playing) ? "♪" : null };
    case "region.behavior": {
      const b2 = s.regions.find((r) => r.id === p.regionId)?.behaviors.find((x) => x.id === p.behaviorId);
      return b2 ? { on: !b2.disabled } : { on: null, missing: true };
    }
    case "door.set": {
      const d = s.doors.find((x) => x.id === p.wallId);
      return d ? { on: d.state === p.state, badge: d.state } : { on: null, missing: true };
    }
    case "combat.next":
    case "combat.prev": {
      const c = s.combat;
      if (!c?.started) return { on: null };
      const next = nextUp(c);
      return { on: null, badge: `R${c.round}`, sub: b.action === "combat.next" ? `→ ${next?.name ?? ""}` : null };
    }
    // State in words, not "On": a lit Start Combat key read like an instruction.
    case "combat.start": return s.combat?.started ? { on: true, tag: `In combat · R${s.combat.round}` } : { on: null, sub: s.combat ? "Not started yet" : null };
    case "actor.condition": {
      const t = s.selected[0];
      if (!t) return { on: null };
      const key = String(p.statusId ?? "").startsWith("dfreds:") ? String(p.statusId).slice(7).toLowerCase() : String(p.statusId ?? "");
      return { on: (t.applied ?? []).includes(key) };
    }
    case "token.untargetAll": return { on: null, badge: s.targets?.length ? `${s.targets.length}` : null };
    case "game.pause": return { on: !!s.gm?.paused, badge: s.gm?.paused ? "PAUSED" : null };
    case "token.control": {
      const t = s.tokens.find((x) => x.id === p.tokenId) ?? s.tokens.find((x) => x.name === p.name);
      if (!t) return { on: null, missing: true };
      return { on: s.selected.some((x) => x.tokenId === t.id), img: t.img, hp: t.hp, current: s.combat?.combatants.find((c) => c.id === s.combat.current)?.tokenId === t.id };
    }
    case "macro.execute": {
      const m = s.macros.find((x) => x.id === p.id) ?? s.macros.find((x) => x.name === p.name);
      return m ? { on: null, img: m.img } : { on: null, missing: true };
    }
    default: return { on: null };
  }
}

/** Actions that should require a deliberate hold instead of a tap. */
export const DESTRUCTIVE = new Set(["combat.end", "combat.reset", "scene.activate", "audio.stopAll", "door.all"]);
export const needsHold = (b) => b.hold ?? (DESTRUCTIVE.has(b.action) || (b.action === "light.all" && !b.params?.on));
