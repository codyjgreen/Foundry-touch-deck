// Instant feedback: apply the expected result locally, send the action, revert on failure.
// Foundry's real update (state.diff/patch) arrives ~40-60 ms later and overwrites our guess.
import { state, act } from "../store.js";

function regroup(lights, groups) {
  return groups.map((g) => {
    const members = lights.filter((l) => (g.kind === "area" ? l.area === g.name : l.tags.some((t) => t.toLowerCase() === g.name.toLowerCase())));
    const on = members.filter((l) => l.on).length;
    return { ...g, on: on === members.length ? true : on === 0 ? false : "mixed" };
  });
}

/** How a condition appears in a token's `applied` list: core status id, or the lower-cased DFReds name. */
export const conditionKey = (statusId) => (String(statusId).startsWith("dfreds:") ? String(statusId).slice(7).toLowerCase() : String(statusId));

const PREDICT = {
  "light.toggle": (s, p) => {
    const lights = s.lights.map((l) => (l.id === p.lightId ? { ...l, on: p.on ?? !l.on } : l));
    return { lights, lightGroups: regroup(lights, s.lightGroups) };
  },
  "light.group": (s, p) => {
    const inGroup = (l) => (p.kind === "area" ? l.area === p.group : l.tags.some((t) => t.toLowerCase() === String(p.group).toLowerCase()));
    const members = s.lights.filter(inGroup);
    const next = p.on === "toggle" || p.on == null ? !members.some((l) => l.on) : !!p.on;
    const lights = s.lights.map((l) => (inGroup(l) ? { ...l, on: next } : l));
    return { lights, lightGroups: regroup(lights, s.lightGroups) };
  },
  "light.all": (s, p) => {
    const lights = s.lights.map((l) => ({ ...l, on: !!p.on }));
    return { lights, lightGroups: regroup(lights, s.lightGroups) };
  },
  "game.pause": (s, p) => ({ gm: { ...s.gm, paused: p.paused === "toggle" || p.paused == null ? !s.gm.paused : !!p.paused } }),
  "door.set": (s, p) => ({ doors: s.doors.map((d) => (d.id === p.wallId ? { ...d, state: p.state } : d)) }),
  "door.all": (s, p) => ({ doors: s.doors.map((d) => ({ ...d, state: p.state })) }),
  "door.reveal": (s, p) => ({ doors: s.doors.map((d) => (d.id === p.wallId ? { ...d, type: "door" } : d)) }),
  "scene.darkness": (s, p) => ({ scene: { ...s.scene, darkness: p.value } }),
  "audio.playlist": (s, p) => ({ playlists: s.playlists.map((x) => (x.id === p.playlistId ? { ...x, playing: p.play === "toggle" ? !x.playing : !!p.play } : x)) }),
  "audio.track": (s, p) => ({
    playlists: s.playlists.map((x) => (x.id !== p.playlistId ? x : {
      ...x, sounds: x.sounds.map((t) => (t.id === p.soundId ? { ...t, playing: p.play === "toggle" ? !t.playing : !!p.play } : t)),
    })),
  }),
  "audio.ambient": (s, p) => ({ sounds: s.sounds.map((a) => (a.id === p.soundId ? { ...a, on: p.on ?? !a.on } : a)) }),
  "audio.stopAll": (s) => ({ playlists: s.playlists.map((x) => ({ ...x, playing: false, sounds: x.sounds.map((t) => ({ ...t, playing: false })) })) }),
  "token.target": (s, p) => {
    const was = s.targets.some((t) => t.id === p.tokenId);
    const on = p.on === "toggle" || p.on == null ? !was : !!p.on;
    const tok = s.tokens.find((t) => t.id === p.tokenId);
    const others = p.releaseOthers ? [] : s.targets.filter((t) => t.id !== p.tokenId);
    return { targets: on && tok ? [...others, { id: tok.id, name: tok.name, img: tok.img }] : others };
  },
  "token.untargetAll": () => ({ targets: [] }),
  "token.hide": (s, p) => {
    const cur = s.tokens.find((t) => t.id === p.tokenId)?.hidden;
    const hidden = p.hidden === "toggle" || p.hidden == null ? !cur : !!p.hidden;
    return {
      tokens: s.tokens.map((t) => (t.id === p.tokenId ? { ...t, hidden } : t)),
      selected: s.selected.map((t) => (t.tokenId === p.tokenId ? { ...t, hidden } : t)),
      watched: (s.watched ?? []).map((t) => (t.tokenId === p.tokenId ? { ...t, hidden } : t)), // a locked token's card
    };
  },
  "actor.condition": (s, p) => {
    const key = conditionKey(p.statusId);
    const flip = (t) => {
      if (t.tokenId !== p.tokenId) return t;
      const applied = t.applied ?? [];
      const on = p.on === "toggle" || p.on == null ? !applied.includes(key) : !!p.on;
      return { ...t, applied: on ? [...new Set([...applied, key])] : applied.filter((k) => k !== key) };
    };
    return { selected: s.selected.map(flip), watched: (s.watched ?? []).map(flip) }; // watched: a locked token's card
  },
  "combat.defeated": (s, p) => ({
    combat: s.combat && {
      ...s.combat,
      combatants: s.combat.combatants.map((c) => (c.id === p.combatantId ? { ...c, defeated: p.defeated === "toggle" || p.defeated == null ? !c.defeated : !!p.defeated } : c)),
    },
  }),
  "region.behavior": (s, p) => ({
    regions: s.regions.map((r) => (r.id !== p.regionId ? r : {
      ...r, behaviors: r.behaviors.map((b) => (b.id === p.behaviorId ? { ...b, disabled: p.disabled === "toggle" ? !b.disabled : !!p.disabled } : b)),
    })),
  }),
};

/** Like act(), but the UI changes immediately for actions whose outcome is predictable. */
export async function actNow(action, params = {}, opts) {
  const predict = PREDICT[action];
  let prev = null;
  if (predict && state.value.scene) {
    try {
      const patch = predict(state.value, params);
      prev = Object.fromEntries(Object.keys(patch).map((k) => [k, state.value[k]]));
      state.value = { ...state.value, ...patch };
    } catch { prev = null; }
  }
  navigator.vibrate?.(8);
  const result = await act(action, params, opts);
  if (result === undefined && prev) state.value = { ...state.value, ...prev }; // failed: put it back
  return result;
}
