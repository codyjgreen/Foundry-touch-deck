// Moods: a saved look and sound for a scene (darkness, lights, ambient, music, weather, an effect, a journal).
// Moods live in the deck layout (doc.moods) and are compiled here into one sequence.run; the Foundry
// module only ever sees generic actions. Pure: no store import, so node tests can use it.
//
// Mood fields: { id, name, icon, color, sceneId|null, sceneName, switchScene?, darkness|null,
//   lightsOn:[ids]|null, lightGroups:[{group, kind, on}], ambientOn:[ids]|null,
//   audio:{tracks:[{playlistId, soundId, name}], playlists:[{playlistId, name}], stopOthers}|null,
//   weather:{presets:[names]}|null, fx:{file, at:"center"|"selected", scale, persist}|null, journal:{uuid, name}|null }
// null always means "leave this alone".

export const MOOD_FX_NAME = "ftd-mood";

export function emptyMood(patch = {}) {
  return {
    name: "New mood", icon: "lucide:sparkles", color: "slate",
    sceneId: null, sceneName: null, switchScene: false,
    darkness: null, lightsOn: null, lightGroups: [], ambientOn: null,
    audio: null, weather: null, fx: null, journal: null,
    ...patch,
  };
}

/**
 * The current look and sound of the viewed scene as mood fields. `include` picks what to record
 * ({ scene, darkness, lights, ambient, audio, weather }); `weatherActive` is FXMaster's active list.
 */
export function captureMood(s, include = {}, { weatherActive = null } = {}) {
  const inc = { scene: true, darkness: true, lights: true, ambient: true, audio: true, weather: true, ...include };
  const out = {};
  if (inc.scene && s.scene) { out.sceneId = s.scene.id; out.sceneName = s.scene.name; }
  else { out.sceneId = null; out.sceneName = null; }
  out.darkness = inc.darkness && s.scene ? Math.round((s.scene.darkness ?? 0) * 100) / 100 : null;
  // A scene with no lights (or no ambient sounds) has nothing to record; null leaves them alone.
  out.lightsOn = inc.lights && s.lights?.length ? s.lights.filter((l) => l.on).map((l) => l.id) : null;
  out.ambientOn = inc.ambient && s.sounds?.length ? s.sounds.filter((a) => a.on).map((a) => a.id) : null;
  out.audio = inc.audio ? { tracks: playingTracks(s), playlists: [], stopOthers: true } : null;
  out.weather = inc.weather && Array.isArray(weatherActive) ? { presets: [...weatherActive] } : null;
  return out;
}

/** Every track playing right now: [{ playlistId, soundId, name }]. */
export function playingTracks(s) {
  const out = [];
  for (const p of s.playlists ?? []) for (const t of p.sounds ?? []) if (t.playing) out.push({ playlistId: p.id, soundId: t.id, name: t.name });
  return out;
}

/** Does this mood's scene-specific part (light and ambient ids) apply on the scene being viewed? */
const appliesHere = (mood, sceneId) => !mood.sceneId || mood.sceneId === sceneId;

/**
 * The steps that apply a mood, in this order: scene (if it switches), darkness, lights (exact, then
 * groups), ambient sounds, music, weather, effect, journal. `sceneId` = the scene being viewed now.
 * Light and ambient ids only belong to the mood's own scene, so they are skipped elsewhere unless
 * the mood switches to its scene first.
 */
export function moodSteps(mood, { sceneId = null } = {}) {
  const steps = [];
  const add = (action, params) => steps.push({ action, params });
  const switching = !!(mood.switchScene && mood.sceneId && mood.sceneId !== sceneId);
  if (switching) add("scene.view", { sceneId: mood.sceneId });
  const here = switching || appliesHere(mood, sceneId);
  if (mood.darkness != null) add("scene.darkness", { value: clamp01(mood.darkness), animate: true });
  if (here && Array.isArray(mood.lightsOn)) add("light.set", { on: [...mood.lightsOn], exact: true });
  for (const g of mood.lightGroups ?? []) if (g?.group) add("light.group", { group: g.group, ...(g.kind ? { kind: g.kind } : {}), on: !!g.on });
  if (here && Array.isArray(mood.ambientOn)) add("audio.ambientSet", { on: [...mood.ambientOn], exact: true });
  if (mood.audio) {
    add("audio.only", {
      tracks: (mood.audio.tracks ?? []).map((t) => ({ playlistId: t.playlistId, soundId: t.soundId, name: t.name })),
      playlists: (mood.audio.playlists ?? []).map((p) => ({ playlistId: p.playlistId, name: p.name })),
      stopOthers: mood.audio.stopOthers !== false,
    });
  }
  if (mood.weather) add("weather.set", { presets: [...(mood.weather.presets ?? [])] });
  if (mood.fx?.file) {
    add("fx.stop", { name: MOOD_FX_NAME });
    add("fx.play", { file: mood.fx.file, at: mood.fx.at === "selected" ? "selected" : "center", scale: Number(mood.fx.scale) || 1, persist: !!mood.fx.persist, name: MOOD_FX_NAME });
  }
  if (mood.journal?.uuid) add("journal.show", { uuid: mood.journal.uuid, force: true });
  return steps;
}

/** The sequence.run params for a mood. Moods keep going past a failed step (a missing light group, say). */
export function moodSequence(mood, ctx) {
  return { steps: moodSteps(mood, ctx), stopOnError: false };
}

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

/**
 * Is the mood showing right now? true (everything it sets matches), "mixed" (some of it), false (none),
 * or null (nothing to compare). Compares darkness (within 0.02), lights and ambient sounds (only when
 * on the mood's scene), light groups, and music (tracks exact when it stops others, else a superset).
 * Weather, the effect and the journal are not compared.
 */
export function moodMatch(mood, s) {
  if (!mood || !s?.scene) return null;
  const sceneId = s.scene.id;
  if (mood.switchScene && mood.sceneId && mood.sceneId !== sceneId) return false;
  const checks = [];
  if (mood.darkness != null) checks.push(Math.abs((s.scene.darkness ?? 0) - mood.darkness) <= 0.02);
  if (appliesHere(mood, sceneId)) {
    if (Array.isArray(mood.lightsOn)) {
      const known = new Set((s.lights ?? []).map((l) => l.id));
      checks.push(sameSet(new Set(mood.lightsOn.filter((id) => known.has(id))), new Set((s.lights ?? []).filter((l) => l.on).map((l) => l.id))));
    }
    if (Array.isArray(mood.ambientOn)) {
      const known = new Set((s.sounds ?? []).map((a) => a.id));
      checks.push(sameSet(new Set(mood.ambientOn.filter((id) => known.has(id))), new Set((s.sounds ?? []).filter((a) => a.on).map((a) => a.id))));
    }
  }
  for (const g of mood.lightGroups ?? []) {
    const cur = (s.lightGroups ?? []).find((x) => x.name.toLowerCase() === String(g.group).toLowerCase() && (!g.kind || x.kind === g.kind));
    if (cur) checks.push(cur.on === !!g.on);
  }
  if (mood.audio) {
    const playing = new Set(playingTracks(s).map((t) => `${t.playlistId}/${t.soundId}`));
    const want = new Set((mood.audio.tracks ?? []).map((t) => `${t.playlistId}/${t.soundId}`));
    const wholeIds = new Set((mood.audio.playlists ?? []).map((p) => p.playlistId));
    const wholeOk = [...wholeIds].every((id) => (s.playlists ?? []).find((p) => p.id === id)?.playing);
    const tracksOk = [...want].every((k) => playing.has(k));
    const othersOk = mood.audio.stopOthers === false || [...playing].every((k) => want.has(k) || wholeIds.has(k.split("/")[0]));
    checks.push(wholeOk && tracksOk && othersOk);
  }
  if (!checks.length) return null;
  const ok = checks.filter(Boolean).length;
  return ok === checks.length ? true : ok > 0 ? "mixed" : false;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The mood in words, one phrase per part it changes: ["Darkness 80%", "3 lights on, the rest off", …]. */
export function moodParts(mood) {
  const parts = [];
  if (mood.sceneId) parts.push(`${mood.switchScene ? "Switches to" : "For"} ${mood.sceneName ?? "its scene"}`);
  if (mood.darkness != null) parts.push(`Darkness ${Math.round(mood.darkness * 100)}%`);
  if (Array.isArray(mood.lightsOn)) parts.push(mood.lightsOn.length ? `${plural(mood.lightsOn.length, "light")} on, the rest off` : "Every light off");
  for (const g of mood.lightGroups ?? []) parts.push(`${g.group} ${g.on ? "on" : "off"}`);
  if (Array.isArray(mood.ambientOn)) parts.push(mood.ambientOn.length ? `${plural(mood.ambientOn.length, "ambient sound")} on` : "Ambient sounds off");
  if (mood.audio) {
    const names = [...(mood.audio.playlists ?? []).map((p) => p.name), ...(mood.audio.tracks ?? []).map((t) => t.name)].filter(Boolean);
    parts.push(names.length ? `Plays ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` and ${names.length - 2} more` : ""}${mood.audio.stopOthers !== false ? ", stops the rest" : ""}` : "Stops all music");
  }
  if (mood.weather) parts.push(mood.weather.presets?.length ? `Weather: ${mood.weather.presets.join(", ")}` : "Clears the weather");
  if (mood.fx?.file) parts.push("Plays an effect");
  if (mood.journal?.uuid) parts.push(`Shows ${mood.journal.name ?? "a journal"}`);
  return parts;
}
export const moodSummary = (mood) => moodParts(mood).join(" · ") || "Changes nothing yet";
