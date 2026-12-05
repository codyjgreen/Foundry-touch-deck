// Light / dark / follow-the-device. Stored per device; applied as <html data-theme>.
import { signal } from "@preact/signals";

const KEY = "ftd.theme";
export const themePref = signal(localStorage.getItem(KEY) ?? "auto"); // auto | dark | light
const media = window.matchMedia?.("(prefers-color-scheme: light)");

export function resolvedTheme() {
  return themePref.value === "auto" ? (media?.matches ? "light" : "dark") : themePref.value;
}
export function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#8c2433");
  window.dispatchEvent(new Event("ftd:mode")); // lib/look.js re-applies the pack for this mode
}
export function setTheme(p) {
  themePref.value = p;
  localStorage.setItem(KEY, p);
  applyTheme();
}
/** auto → dark → light → auto */
export const cycleTheme = () => setTheme({ auto: "dark", dark: "light", light: "auto" }[themePref.value] ?? "auto");
media?.addEventListener?.("change", () => { if (themePref.value === "auto") applyTheme(); });
