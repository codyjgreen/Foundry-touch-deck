// "Choose a …" lists for the action form, and the "Use what's on now" captures. Pure: everything comes in
// through `ctx` ({ state, params, weather, moods }), so the key editor, the step editor and the mood
// editor share one table.
//
// pickerOptions(kind, ctx) -> [{ label, sub?, icon?, on, params, hint }]
//   params: the action's params after picking; hint: { label, icon?, forceIcon?, color? } for the key face.

import { coerceField } from "./catalog.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const PICKER_NAME = {
  condition: "a condition", region: "a region behavior", area: "an area", lightTag: "a light group",
  weather: "a weather preset", mood: "a mood",
};
export const PICKER_EMPTY = {
  region: "No regions with behaviors on the scene you're viewing.",
  area: "No map-note areas with lights on the scene you're viewing.",
  lightTag: "No tagged light groups on this scene. You can still type a group name below.",
  weather: "No presets yet. FXMaster may still be loading, or not active.",
  mood: "No moods yet. Make one on the Scene tab, under Moods.",
};

const PICKERS = {
  macro: ({ state: s, params: p }) => (s.macros ?? []).map((m) => ({ label: m.name, icon: m.img, on: p.id === m.id, params: { ...p, name: m.name, id: m.id }, hint: { label: m.name, icon: m.img || undefined } })),
  playlist: ({ state: s, params: p }) => (s.playlists ?? []).map((x) => ({ label: x.name, on: p.playlistId === x.id, params: { ...p, name: x.name, playlistId: x.id }, hint: { label: x.name } })),
  scene: ({ state: s, params: p }) => [{ label: "No scene change (card only)", on: !p.sceneId, params: { ...p, sceneId: "" }, hint: {} },
    ...(s.scenes ?? []).map((x) => ({ label: x.name, sub: x.active ? "Players are here" : null, on: p.sceneId === x.id, params: { ...p, sceneId: x.id }, hint: { label: x.name.slice(0, 40) } }))],
  slideshow: ({ state: s, params: p }) => (s.gm?.slideshows ?? []).map((x) => ({ label: x.name, sub: x.slides ? `${x.slides} slides` : null, on: p.journalId === x.id, params: { ...p, journalId: x.id }, hint: { label: x.name.slice(0, 40), icon: "lucide:image" } })),
  tile: ({ state: s, params: p }) => (s.tiles ?? []).map((t) => ({ label: t.label, icon: t.img, on: p.tileId === t.id, params: { ...p, tileId: t.id }, hint: { label: t.label } })),
  table: ({ state: s, params: p }) => (s.gm?.tables ?? []).map((t) => ({ label: t.name, icon: t.img, on: p.tableId === t.id, params: { ...p, tableId: t.id }, hint: { label: t.name } })),
  token: ({ state: s, params: p }) => (s.tokens ?? []).map((t) => ({ label: t.name, icon: t.img, on: p.tokenId === t.id, params: { ...p, tokenId: t.id, name: t.name }, hint: { label: t.name, icon: "", forceIcon: true } })),
  condition: ({ state: s, params: p }) => (s.statuses ?? []).map((st) => ({
    label: st.name, sub: st.kind === "dfreds" ? "Convenient Effect" : null, icon: st.img, on: p.statusId === st.id,
    params: { ...p, statusId: st.id }, hint: { label: st.name, icon: st.img || undefined },
  })),
  region: ({ state: s, params: p }) => (s.regions ?? []).flatMap((r) => r.behaviors.map((x) => ({
    label: `${r.name} · ${x.name}`, sub: x.disabled ? "Off now" : "On now", on: p.regionId === r.id && p.behaviorId === x.id,
    params: { ...p, regionId: r.id, behaviorId: x.id }, hint: { label: `${r.name} · ${x.name}`.slice(0, 40) },
  }))),
  area: ({ state: s, params: p }) => (s.lightGroups ?? []).filter((g) => g.kind === "area").map((g) => ({
    label: g.name, sub: plural(g.count, "light"), on: p.group === g.name, params: { ...p, group: g.name, kind: "area" }, hint: { label: g.name, icon: "lucide:castle" },
  })),
  lightTag: ({ state: s, params: p }) => (s.lightGroups ?? []).filter((g) => g.kind !== "area").map((g) => {
    const { kind, ...rest } = p;
    return { label: g.name, sub: plural(g.count, "light"), on: p.group === g.name, params: { ...rest, group: g.name }, hint: { label: g.name, icon: "lucide:lightbulb" } };
  }),
  weather: ({ weather, params: p }) => (weather ?? []).map((w) => ({ label: w.label, on: p.name === w.name, params: { ...p, name: w.name }, hint: { label: w.label, icon: "lucide:rain" } })),
  mood: ({ moods, params: p }) => (moods ?? []).map((m) => ({
    label: m.name, sub: m.sceneName ?? null, icon: m.icon, on: p.moodId === m.id, params: { ...p, moodId: m.id },
    hint: { label: m.name, icon: m.icon || undefined, color: m.color },
  })),
};

export function pickerOptions(kind, ctx) {
  const fn = PICKERS[kind];
  if (!fn) return [];
  return fn({ ...ctx, params: ctx.params ?? {}, state: ctx.state ?? {} });
}

/**
 * Put a picker's suggestion on the key face, without overwriting what the GM chose: the label only
 * replaces "New key", the icon only the default sparkles (unless forced, e.g. token portraits), the
 * colour only plain stock.
 */
export function applyHint(b, hint) {
  if (!hint) return b;
  const next = { ...b };
  if (hint.label && (!b.label || b.label === "New key")) next.label = String(hint.label).slice(0, 40);
  if (hint.icon !== undefined && (hint.forceIcon || b.icon === "lucide:sparkles")) next.icon = hint.icon;
  if (hint.color && (!b.color || b.color === "slate")) next.color = hint.color;
  return next;
}

/** Preserve a macro link while editing its fallback text. Other pickers keep their field rules. */
export function setPickerField(action, params, field, raw) {
  const next = { ...params };
  const value = coerceField(field, raw);
  if (value === "" && field.type === "select") delete next[field.key];
  else next[field.key] = value;
  if (action !== "macro.execute") for (const key of field.clears ?? []) delete next[key];
  return next;
}

export function actionDefaults(entry) {
  const params = structuredClone(entry.params ?? {});
  // An empty array is a valid capture: it intentionally turns every light off.
  if (entry.capture === "lights") delete params.on;
  return params;
}

export function keyConfigurationError(action, entry, params) {
  if (!action) return "Choose what the key does first.";
  if (action === "mood.apply" && !params.moodId?.trim?.()) return "Pick a mood first.";
  if (action === "light.set" && !Array.isArray(params.on)) return "Capture the current lights first using “Use what's on now”.";
  if (!entry || entry.local || entry.editor) return null;
  const keys = Object.keys(entry.params ?? {}).filter((key) => entry.params[key] === "" && /(^id$|Id$|^name$|^group$|^text$|^tag$)/.test(key));
  if (!keys.length || keys.some((key) => params[key] != null && params[key] !== "") || params.id) return null;
  if (!entry.picker) return `Fill in ${keys.includes("tag") ? "the tag" : "the name"} first, so the key knows what to work on.`;
  return `Pick ${PICKER_NAME[entry.picker] ?? `a ${entry.picker}`} first, so the key knows what to work on.`;
}

// ---- "Use what's on now" -------------------------------------------------------

/** Params for a setter from Foundry's current state. `weatherActive` comes from weather.list. */
export function captureParams(kind, s, params = {}, { weatherActive = [] } = {}) {
  switch (kind) {
    case "lights": return { ...params, on: (s.lights ?? []).filter((l) => l.on).map((l) => l.id) };
    case "ambient": return { ...params, on: (s.sounds ?? []).filter((a) => a.on).map((a) => a.id) };
    case "audio": {
      const tracks = [];
      for (const p of s.playlists ?? []) for (const t of p.sounds ?? []) if (t.playing) tracks.push({ playlistId: p.id, soundId: t.id, name: t.name });
      return { ...params, tracks, playlists: [] };
    }
    case "weather": return { ...params, presets: [...weatherActive] };
    default: return params;
  }
}

/** The captured params in words, for under the button. */
export function captureNote(kind, p = {}) {
  switch (kind) {
    case "lights": return Array.isArray(p.on) ? `${plural(p.on.length, "light")} on${p.exact ? ", every other light off" : ""}` : "Capture the current lights before saving.";
    case "ambient": return `${plural(p.on?.length ?? 0, "ambient sound")} on${p.exact ? ", the rest off" : ""}`;
    case "audio": {
      const names = [...(p.playlists ?? []).map((x) => x.name), ...(p.tracks ?? []).map((x) => x.name)].filter(Boolean);
      return names.length ? `Plays ${names.join(", ")}${p.stopOthers ? "; stops everything else" : ""}` : p.stopOthers ? "Stops all music" : "Plays nothing";
    }
    case "weather": return p.presets?.length ? `Weather: ${p.presets.join(", ")}` : "Clears the weather";
    default: return "";
  }
}
