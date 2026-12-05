// Theme packs. Each pack gives a few base colours per mode (stock, ink, accent = the second ink, live = "this is
// on now") and its fonts; everything else (rules, secondary inks, soft tints, ink on fills) is derived here and
// nudged until it meets WCAG AA. "gm" is the built-in GM Screen and sets nothing: styles.css is the source.
// Pure (no DOM): tokensFor() returns the CSS variables; lib/look.js applies them.

// ---- colour maths ----------------------------------------------------------------------------------
const hex2rgb = (h) => { const s = h.replace("#", ""); const v = s.length === 3 ? s.split("").map((c) => c + c).join("") : s; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)); };
const rgb2hex = (r) => `#${r.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
/** a → b by t (0..1), in sRGB. */
export const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((x, i) => x + (B[i] - x) * t)); };
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = (h) => { const [r, g, b] = hex2rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
/** Move fg toward white or black (whichever helps) until it reaches `min` contrast on bg. */
export function ensure(fg, bg, min) {
  if (contrast(fg, bg) >= min) return fg;
  const toward = luminance(bg) < 0.4 ? "#ffffff" : "#000000";
  for (let t = 0.04; t <= 1.0001; t += 0.04) { const c = mix(fg, toward, t); if (contrast(c, bg) >= min) return c; }
  return toward;
}
/** Make a fill dark (or light) enough that `text` on it reaches `min`. */
export function fillFor(fill, text, min) {
  if (contrast(text, fill) >= min) return fill;
  const toward = luminance(text) > 0.5 ? "#000000" : "#ffffff";
  for (let t = 0.04; t <= 1.0001; t += 0.04) { const c = mix(fill, toward, t); if (contrast(text, c) >= min) return c; }
  return toward;
}
/** White or the darkest ink, whichever reads better on bg. */
export const inkOn = (bg, dark = "#111111") => (contrast("#ffffff", bg) >= contrast(dark, bg) ? "#ffffff" : dark);

// ---- packs ------------------------------------------------------------------------------------------
/** Status colours keep their meaning in every pack; a pack may tint them. */
const STATUS = {
  dark: { ok: "#5fbf8a", okFill: "#2f7d55", warn: "#e8ac45", bad: "#ef7067", badFill: "#b23a31", magic: "#a88bea", magicFill: "#6c4fc4", info: "#7fb0ee", infoFill: "#2f62b0" },
  light: { ok: "#1f7346", okFill: "#237a4c", warn: "#8a5600", bad: "#b3261e", badFill: "#b3261e", magic: "#5a3fb0", magicFill: "#6c4fc4", info: "#1f5aa8", infoFill: "#2f62b0" },
};

export const PACKS = [
  { id: "gm", name: "GM Screen", blurb: "The original: charcoal-plum card stock, bone ink, oxblood and brass.", fonts: null,
    preview: { dark: { ground: "#121014", leaf: "#1d1a1f", ink: "#eceae6", accent: "#8c2433", live: "#d4ad3a" }, light: { ground: "#d6d4d1", leaf: "#f3f2f1", ink: "#1d1a1f", accent: "#8c2433", live: "#d3a32a" } } },
  { id: "parchment", name: "Parchment & Ink", blurb: "Classic fantasy: aged paper, sepia ink, sealing-wax red and gilt.",
    fonts: { display: "Cinzel", body: "Alegreya Sans", tracking: 0.02 },
    dark: { ground: "#15100a", leaf: "#221a11", ink: "#efe3c8", accent: "#9b2f1f", live: "#c9a14a" },
    light: { ground: "#d8c9a6", leaf: "#f4ead2", ink: "#2a1f14", accent: "#8e2a1a", live: "#b38a2e" } },
  { id: "arcane", name: "Arcane Night", blurb: "Spellbooks by starlight: deep indigo, silver ink, violet and teal.",
    fonts: { display: "Marcellus SC", capWeight: 400, tracking: 0.03 },
    dark: { ground: "#0a0a18", leaf: "#14142a", ink: "#e6e4f5", accent: "#5a4bd6", live: "#4fc8bd", magic: "#c5a8ff" },
    light: { ground: "#d8d8ec", leaf: "#f2f2fa", ink: "#1a1838", accent: "#4b3cc4", live: "#5fc2b8" } },
  { id: "neon", name: "Neon Terminal", blurb: "Sci-fi and cyberpunk: black glass, cyan and magenta, monospaced numbers.",
    fonts: { display: "Chakra Petch", num: "JetBrains Mono", tracking: 0.02 },
    dark: { ground: "#04060a", leaf: "#0c1117", ink: "#e6fbff", accent: "#c81f94", live: "#22d3ee", band: "deep", ok: "#3ee08f", bad: "#ff5c7a", info: "#5cc8ff" },
    light: { ground: "#dce5ea", leaf: "#f5f9fb", ink: "#0b1220", accent: "#ad167c", live: "#2cc4dc" } },
  { id: "verdant", name: "Verdant Grove", blurb: "Woodland and wilds: deep moss, birch-white ink, forest green and gold.",
    fonts: { display: "Alegreya SC" },
    dark: { ground: "#0b130e", leaf: "#142019", ink: "#e8efe4", accent: "#2f6f4a", live: "#d9b44a" },
    light: { ground: "#d2dbcd", leaf: "#f1f5ee", ink: "#172119", accent: "#2b6342", live: "#c9a43a" } },
  { id: "gothic", name: "Gothic Horror", blurb: "Candlelit dread: grave-ash grey, bone ink, fresh blood and candle flame.",
    fonts: { display: "IM Fell English SC", capWeight: 400, caps: "Barlow Condensed" },
    dark: { ground: "#090a09", leaf: "#141614", ink: "#e6e2d4", accent: "#a3121a", live: "#e08a3a" },
    light: { ground: "#c8c8c0", leaf: "#ecebe5", ink: "#151714", accent: "#8f0f16", live: "#d9822e" } },
  { id: "frost", name: "Frostbound", blurb: "Winter adventures: night ice, snow-white ink, glacier blue and lantern light.",
    fonts: { display: "Josefin Sans" },
    dark: { ground: "#09111a", leaf: "#111c27", ink: "#e8f3fb", accent: "#2f78b7", live: "#f0bf5a" },
    light: { ground: "#d4e2ed", leaf: "#f4f9fc", ink: "#0f2233", accent: "#1f5f99", live: "#e0a838" } },
  { id: "contrast", name: "High contrast", blurb: "Easiest to read: pure black and white, strong rules, a bright accent.", textScale: 1.1,
    fonts: null,
    dark: { ground: "#000000", leaf: "#000000", ink: "#ffffff", accent: "#ffd400", live: "#00e5ff", ruleMix: 0.55, ok: "#4dff9a", bad: "#ff6b6b", warn: "#ffd400", info: "#7cc4ff", magic: "#d4b3ff" },
    light: { ground: "#ffffff", leaf: "#ffffff", ink: "#000000", accent: "#1a1aff", live: "#ffd400", ruleMix: 0.6, ok: "#006b2e", bad: "#b00000", warn: "#7a4a00", info: "#003f99", magic: "#4b1fa3" } },
];
export const packById = (id) => PACKS.find((p) => p.id === id) ?? PACKS[0];

/** Font stacks: decorative display faces never carry the numbers unless the pack says so. */
export function fontVars(pack) {
  const f = pack?.fonts;
  if (!f) return {};
  const out = {};
  if (f.display) out["--font-cond"] = `"${f.display}", "Barlow Condensed", Barlow, ui-sans-serif, sans-serif`;
  if (f.body) out["--font-sans"] = `"${f.body}", Barlow, ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif`;
  out["--font-num"] = f.num ? `"${f.num}", ui-monospace, monospace` : `"Barlow Condensed", Barlow, ui-sans-serif, sans-serif`;
  // Faces that only come in one weight get it, rather than a faked bold.
  // Small-caps labels can use a plainer face than the headings (a thin display face fails at label size).
  if (f.caps) out["--font-caps"] = `"${f.caps}", Barlow, ui-sans-serif, sans-serif`;
  out["--cap-weight"] = String(f.caps ? 700 : f.capWeight ?? 700);
  out["--display-weight"] = String(f.capWeight ?? 700);
  // Wide display faces get less letter spacing so tab and button labels still fit.
  if (f.tracking != null) { out["--cap-tracking"] = `${f.tracking}em`; out["--bar-tracking"] = `${f.tracking + 0.02}em`; }
  return out;
}

/** The accent's companions (hover, ink on it, soft tint) for a given stock colour. */
export function accentVars(accent, leaf, mode) {
  const ox = accent;
  const oxInk = inkOn(ox);
  const fixedOx = fillFor(ox, oxInk, 4.5);
  return {
    "--ox": fixedOx, "--ox-ink": oxInk,
    "--ox-hi": mode === "dark" ? mix(fixedOx, "#ffffff", 0.12) : mix(fixedOx, "#000000", 0.1),
    "--ox-soft": mix(leaf, fixedOx, mode === "dark" ? 0.28 : 0.16),
  };
}

/** Every CSS variable for a pack in a mode ({} for the built-in GM Screen). accent overrides the pack's. */
export function tokensFor(packId, mode, accent = null) {
  const pack = packById(packId);
  if (pack.id === "gm") return accent && isHex(accent) ? accentVars(accent, mode === "light" ? "#f3f2f1" : "#1d1a1f", mode) : {};
  const b = pack[mode] ?? pack.dark;
  const st = { ...STATUS[mode], ...pick(b, ["ok", "warn", "bad", "magic", "info"]) };
  const { ground, leaf, ink } = b;
  const ruleMix = b.ruleMix ?? 0.16;
  const leaf2 = mix(leaf, ink, mode === "dark" ? 0.06 : 0.05);
  const leaf3 = mix(leaf, ink, mode === "dark" ? 0.11 : 0.1);
  // Secondary inks: as soft as they can be while still AA on the darkest panel they sit on.
  const ink2 = ensure(mix(ink, leaf, 0.25), leaf3, 4.5);
  const ink3 = ensure(mix(ink, leaf, 0.42), leaf2, 4.5);
  const live = b.live;
  const liveInk = inkOn(live, mode === "dark" ? leaf : ink);
  const t = {
    "--ground": ground, "--leaf": leaf, "--leaf-2": leaf2, "--leaf-3": leaf3,
    "--rule": mix(leaf, ink, ruleMix), "--rule-strong": ensure(mix(leaf, ink, Math.max(ruleMix + 0.2, 0.36)), leaf, 3),
    "--ink": ink, "--ink-2": ink2, "--ink-3": ink3,
    ...accentVars(accent && isHex(accent) ? accent : b.accent, leaf, mode),
    "--brass": fillFor(live, liveInk, 4.5), "--brass-ink": liveInk,
    "--brass-text": ensure(live, leaf, 4.5), "--brass-soft": mix(leaf, live, mode === "dark" ? 0.22 : 0.25),
    // Section bands: ink-on-leaf inverted by default; "deep" packs keep them dark with an accent rule (no glare).
    ...(b.band === "deep" ? bandVars(ground, live) : {}),
    "--shadow": mode === "dark" ? "0 6px 18px rgb(0 0 0 / .45)" : "0 6px 18px rgb(20 20 30 / .18)",
  };
  for (const k of ["ok", "bad", "magic", "info"]) {
    t[`--${k}`] = ensure(st[k], leaf2, 4.5);
    const fill = fillFor(st[`${k}Fill`] ?? st[k], "#ffffff", 4.5);
    t[`--${k}-fill`] = fill;
    if (k === "ok" || k === "bad") t[`--${k}-soft`] = mix(leaf, fill, mode === "dark" ? 0.25 : 0.18);
  }
  t["--warn"] = ensure(st.warn, leaf2, 4.5);
  // The indigo and pink key colours follow the pack too (between its info/magic and bad/magic inks).
  t["--indigo-fill"] = fillFor(mix(t["--info-fill"], t["--magic-fill"], 0.5), "#ffffff", 4.5);
  t["--pink-fill"] = fillFor(mix(t["--bad-fill"], t["--magic-fill"], 0.45), "#ffffff", 4.5);
  return t;
}
function bandVars(ground, live) {
  const band = mix(ground, live, 0.1);
  return { "--band": band, "--band-ink": ensure(live, band, 7), "--band-rule": live };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k]).map((k) => [k, o[k]]));

/** The few colours a preview card needs, for any pack (including the built-in one). */
export function previewColors(packId, mode, accent = null) {
  const pack = packById(packId);
  if (pack.id === "gm") {
    const p = pack.preview[mode];
    const a = accent && isHex(accent) ? accentVars(accent, p.leaf, mode) : { "--ox": p.accent, "--ox-ink": inkOn(p.accent) };
    return { ground: p.ground, leaf: p.leaf, ink: p.ink, ink2: mix(p.ink, p.leaf, 0.3), accent: a["--ox"], accentInk: a["--ox-ink"], live: p.live, liveInk: inkOn(p.live, mode === "dark" ? p.leaf : p.ink), rule: mix(p.leaf, p.ink, 0.16) };
  }
  const t = tokensFor(packId, mode, accent);
  return { ground: t["--ground"], leaf: t["--leaf"], ink: t["--ink"], ink2: t["--ink-2"], accent: t["--ox"], accentInk: t["--ox-ink"], live: t["--brass"], liveInk: t["--brass-ink"], rule: t["--rule"] };
}

/** Accent swatches offered in the picker (any colour is allowed through the colour input). */
export const ACCENTS = ["#8c2433", "#b4441f", "#9a6a00", "#2f6f4a", "#1f6f78", "#2f62b0", "#5a4bd6", "#8f2b7a", "#3d3d46"];
export const TEXT_SIZES = [{ value: 1, label: "Normal" }, { value: 1.125, label: "Large" }, { value: 1.25, label: "Larger" }];
