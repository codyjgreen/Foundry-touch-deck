// Pure builders for whole pages of keys, from Foundry state. No store import, so node tests can use them.
// Page from this scene, Copy Foundry hotbar, and (with the setup wizard) suggested pages.
import { uid } from "./listops.js";

/** Live keys for the scene being viewed: lights, darkness, playlists, combatants. */
export function sceneButtons(s, newId = uid) {
  const buttons = [];
  const add = (b) => buttons.push({ id: newId(), ...b });
  add({ label: "Lights on", icon: "lucide:lightbulb", color: "amber", action: "light.all", params: { on: true } });
  add({ label: "Snuff all", icon: "lucide:lightbulb-off", color: "slate", action: "light.all", params: { on: false } });
  for (const v of [0, 0.5, 1]) add({ label: `Darkness ${v * 100}%`, icon: v === 0 ? "lucide:sun" : v === 1 ? "lucide:moon" : "lucide:dusk", color: "indigo", action: "scene.darkness", params: { value: v, animate: true } });
  for (const g of s.lightGroups ?? []) add({ label: g.name, icon: g.kind === "area" ? "lucide:castle" : "lucide:flame", color: "amber", action: "light.group", params: { group: g.name, kind: g.kind, on: "toggle" } });
  for (const p of (s.playlists ?? []).filter((x) => x.sounds?.length).slice(0, 8)) add({ label: p.name, icon: "lucide:music", color: "emerald", action: "audio.playlist", params: { playlistId: p.id, name: p.name, play: "toggle" } });
  add({ label: "Stop audio", icon: "lucide:stop", color: "red", action: "audio.stopAll", params: {} });
  for (const c of (s.combat?.combatants ?? []).filter((x) => x.tokenId).slice(0, 12)) add({ label: c.name, icon: "", color: c.isNPC ? "red" : "sky", action: "token.control", params: { tokenId: c.tokenId, name: c.name, pan: true } });
  return buttons;
}

/** One macro key per filled slot of the GM's Foundry hotbar, in slot order. */
export function hotbarButtons(hotbar = [], newId = uid) {
  return hotbar.map((m) => ({ id: newId(), label: m.name.slice(0, 40), icon: m.img || "lucide:zap", color: "slate", action: "macro.execute", params: { id: m.id, name: m.name } }));
}

/** A key that applies a mood. */
export function moodButton(mood, newId = uid) {
  return { id: newId(), label: String(mood.name ?? "Mood").slice(0, 40), icon: mood.icon || "lucide:sparkles", color: mood.color || "slate", action: "mood.apply", params: { moodId: mood.id } };
}
