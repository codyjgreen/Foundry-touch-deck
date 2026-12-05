// The deck's look: theme pack + accent + text size. The layout carries a default for every device
// (deck.theme = { pack, accent }); each device either follows it or keeps its own (localStorage "ftd.look").
// Light/dark stays per device (lib/theme.js). Applied as CSS variables on <html>.
import { signal, effect } from "@preact/signals";
import { deck } from "../store.js";
import { resolvedTheme } from "./theme.js";
import { tokensFor, fontVars, packById, isHex } from "./themes.js";

const KEY = "ftd.look";
const read = () => { try { return { follow: true, pack: "gm", accent: null, textSize: 1, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { follow: true, pack: "gm", accent: null, textSize: 1 }; } };
/** This device's choice: follow the deck default, or its own pack/accent. Text size is always per device. */
export const deviceLook = signal(read());

export function setDeviceLook(patch) {
  deviceLook.value = { ...deviceLook.value, ...patch };
  localStorage.setItem(KEY, JSON.stringify(deviceLook.value));
  applyLook();
}

/** The deck-wide default saved in the layout (or the built-in GM Screen). */
export const deckLook = () => {
  const t = deck.value?.theme;
  return { pack: packById(t?.pack).id, accent: isHex(t?.accent) ? t.accent : null };
};

/** What this device shows right now. */
export function effectiveLook() {
  const d = deviceLook.value;
  const base = d.follow ? deckLook() : { pack: packById(d.pack).id, accent: isHex(d.accent) ? d.accent : null };
  return { ...base, textSize: [1, 1.125, 1.25].includes(d.textSize) ? d.textSize : 1 };
}

let applied = [];
export function applyLook() {
  const root = document.documentElement;
  const look = effectiveLook();
  const pack = packById(look.pack);
  const vars = { ...tokensFor(look.pack, resolvedTheme(), look.accent), ...fontVars(pack) };
  for (const k of applied) if (!(k in vars)) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  applied = Object.keys(vars);
  root.dataset.pack = pack.id;
  // Text size scales everything (rem), touch targets included. High contrast starts a little larger.
  const scale = look.textSize * (pack.textScale ?? 1);
  root.style.fontSize = scale === 1 ? "" : `${scale * 100}%`;
  // Browser chrome (iPad status bar, Android task switcher) in the accent.
  const accent = getComputedStyle(root).getPropertyValue("--ox").trim();
  if (accent) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", accent);
}

let started = false;
/** Re-apply when the layout's default changes (another device saved it) or light/dark flips. */
export function startLook() {
  if (started) return;
  started = true;
  effect(() => { void deck.value?.theme; void deviceLook.value; applyLook(); });
  window.addEventListener("ftd:mode", applyLook);
}
