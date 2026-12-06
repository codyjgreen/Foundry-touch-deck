---
name: Foundry Touch Deck
description: The GM Screen. Two-ink printed reference panels for running Foundry VTT from a tablet.
colors:
  ground-dark: "#121014"
  leaf-dark: "#1d1a1f"
  leaf-2-dark: "#28242b"
  leaf-3-dark: "#332e37"
  rule-dark: "#3a353e"
  rule-strong-dark: "#5a5560"
  ink-dark: "#eceae6"
  ink-2-dark: "#bcb7b2"
  ink-3-dark: "#948f99"
  ground-light: "#d6d4d1"
  leaf-light: "#f3f2f1"
  leaf-2-light: "#e7e5e3"
  leaf-3-light: "#dbd8d5"
  rule-light: "#c4c0bc"
  rule-strong-light: "#8f8a85"
  ink-light: "#1d1a1f"
  ink-2-light: "#47424c"
  ink-3-light: "#635e68"
  oxblood: "#8c2433"
  oxblood-hi: "#a52d3e"
  oxblood-ink: "#f8ecee"
  brass: "#d4ad3a"
  brass-text-dark: "#e3c25a"
  brass-text-light: "#7a5a05"
  ok-fill: "#2f7d55"
  bad-fill: "#b23a31"
  magic-fill: "#6c4fc4"
  info-fill: "#2f62b0"
typography:
  bar:
    fontFamily: "Barlow Condensed, ui-sans-serif, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    letterSpacing: "0.06em"
  display:
    fontFamily: "Barlow Condensed, ui-sans-serif, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.06em"
  number:
    fontFamily: "Barlow Condensed, ui-sans-serif, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1
  body:
    fontFamily: "Barlow, ui-sans-serif, -apple-system, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Barlow, ui-sans-serif, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
rounded:
  tag: "3px"
  sm: "4px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  leaf:
    backgroundColor: "{colors.leaf-dark}"
    rounded: "{rounded.sm}"
  bar:
    backgroundColor: "{colors.ink-dark}"
    textColor: "{colors.leaf-dark}"
    typography: "{typography.bar}"
    height: "36px"
  key-primary:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.oxblood-ink}"
    rounded: "{rounded.sm}"
    height: "44px"
  key-plain:
    backgroundColor: "{colors.leaf-2-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.sm}"
    height: "44px"
  key-live:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.leaf-dark}"
    rounded: "{rounded.sm}"
    height: "44px"
  header-band:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.oxblood-ink}"
    height: "56px"
  input:
    backgroundColor: "{colors.leaf-2-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.sm}"
    height: "44px"
---

# Design System: Foundry Touch Deck

## Overview

**The GM Screen.** The deck is a printed GM screen on a tablet: panels ("leaves") of reference
material, each headed by a reversed bar, printed in two inks. One ink is the stock's opposite
(bone on charcoal-plum in the dark theme, charcoal on pale stock in the light one). The second
ink is oxblood, which marks the header band, the primary key in a group and whose turn it is.
Brass marks anything that is live right now: a light that is on, a playing track, a pressed toggle.

It is a tool used mid-session, glanced at between sentences, so information is set like a
reference table: condensed capitals for headings and numbers, tabular figures, 1px rules between
rows, and no decoration that does not carry meaning. Both themes are first-class; the user picks
Auto, Dark or Light from the band.

## Colors

All colours live as CSS variables in `web/src/styles.css` (`--ground`, `--leaf`, `--ink`, `--ox`,
`--brass`, …), switched by `<html data-theme>`. Tailwind's slate/amber/emerald/red/violet/sky/stone
scales are remapped onto these variables, so no view hard-codes a hue.

### Primary
- **Oxblood** `#8c2433` (same in both themes): header band, primary keys (Attack, Next turn, Roll),
  the current combatant's row, drawer headers. Text on it is `--ox-ink`.

### Secondary
- **Brass** `#d4ad3a` fill for live state only (on, playing, active). The main action in a group is
  the accent (`red` tone), never brass; brass *text*
  uses `--brass-text` (`#e3c25a` dark, `#7a5a05` light) to keep 4.5:1.

### Neutral
- Dark stock: ground `#121014`, leaf `#1d1a1f`, raised `#28242b`/`#332e37`, rules `#3a353e`/`#5a5560`,
  ink `#eceae6` with `#bcb7b2` and `#948f99` for secondary and tertiary text.
- Light stock: ground `#d6d4d1`, leaf `#f3f2f1`, raised `#e7e5e3`/`#dbd8d5`, rules `#c4c0bc`/`#8f8a85`,
  ink `#1d1a1f` with `#47424c` and `#635e68`.
- Status inks: ok (HP, heal), bad (damage, down), warn (bloodied), magic (secret, blind),
  info (checks, sounds); each has `-fill` for solid keys and `-soft` for row tints.

### Named Rules
- **Two inks and a lamp.** Ink, oxblood, brass. A fourth colour only ever means a status
  (damage, healing, secret) and is always paired with a word.
- **Colour is never the only cue.** Live keys also get an "On" tag, the current turn a "Turn" tag,
  missing keys a dashed border and "Missing", HP a "Bloodied"/"Down" word.

## Typography

- **Barlow Condensed** 600/700, uppercase, `letter-spacing: .06em` (`.cap`): section bars, tab
  labels, token names, tags.
- **Barlow Condensed** 700 with tabular numerals (`.num`): every number a GM reads at a glance
  (HP, AC, initiative, roll totals, dice).
- **Barlow** 400–700: everything you read as a sentence, button labels, form fields (16px in inputs
  so iPad doesn't zoom).

### Hierarchy
Display name 2.5rem `.cap` → bar 1rem `.cap` on ink → body 1rem → label/secondary 0.875rem
`--ink-2` → tags 0.75rem `.cap` in a 3px-cornered box.

In-between steps are deliberate, not drift: 13px for dense table meta (initiative rows,
roll breakdowns), 15px for key labels in compact keys and chips, 17px for the large numbers
in rows (HP, totals), and 1.75rem for the compact token name on phones. Journal prose
(`.prose-fvtt`) keeps Foundry's own heading steps (1.75 / 1.4 / 1.15 / 1.0625rem). Keys
scale their label fluidly from 15px to 20px with the key's width. The 10–11px sizes appear
only inside the miniature pack previews in Appearance, never in the working UI.

## Layout

- App frame: oxblood band (world, scene, roll mode, who-sees-rolls, theme) → tab strip whose
  active tab is reversed ink and joins a 2px ink rule → content → pinned hotbar along the bottom.
- Leaves sit side by side on wide screens and stack on narrow ones: Token is
  `300px | 1fr | 320px` at xl, `300px | 1fr` at lg, one column below.
- Rows inside a leaf are ruled (`.ruled`), not carded. Grids of keys use 6px gaps.
- Touch targets are at least 44px tall; destructive actions are "Hold: …" keys that fill as you hold.

## Elevation & Depth

Flat print. Leaves are separated by the ground showing between them and a 1px rule, not by
shadows. The only shadow (`--shadow`) is under drawers and toasts, which genuinely float.

## Shapes

4px corners on leaves, keys, inputs; 3px on tags. 1px rules; 2px only for the tab-strip rule and
the hotbar's top rule. Lucide line icons at 16–20px (40px on deck keys).

## Components

### Buttons / Keys
`Btn` tones map to the inks: `slate` plain stock, `red` oxblood, `amber` brass, `emerald` ok,
`violet` magic, `sky` info, `damage` (taking HP: the bad ink in every pack). `active` adds a brass
ring. One `red` button per group (the main action); destructive actions are `HoldButton`s, never a
second red button. Sizes: sm and md 44px, lg 56px (nothing under 44px). Press feedback is a 0.97
scale over 120ms with an ease-out curve. Secondary actions that don't need to be visible all the
time go in a `Menu` (a button with a short list of labelled actions).

### Border language
A dashed border means one thing: **Missing** (a key that can't find its target). Edit mode is a solid
brass-text outline plus the grip; "some on" is a solid brass-text border plus a "Some on"/"Partly"
word; hidden tokens carry the eye-off icon; empty hotbar slots have no border.

### Pictures
`Img` never shows an empty box: with no picture it shows initials from `name` (decorative, next to a
visible name) or a quiet image-off glyph.

Journal pictures (picture pages and pictures in page text) open in the full-screen viewer
(`ImageViewer`, opened with `openImage`) at their real size: wheel or pinch to zoom, drag to pan,
double-click or double-tap for fit and 100%, plus visible buttons and keys. The reader shows a
reading-width copy with a "Zoom" chip on it.

### Chips / Tags
`.cap` 12px text in a 3px box: "Turn" (oxblood), "On" (brass), "Next", "Hidden", condition chips.

### Cards / Containers
`Section` = a **leaf**: `.leaf` panel with a `.bar` header (ink background, leaf-coloured condensed
caps, optional `.bar-note` and right-aligned controls).

### Inputs / Fields
`.inp`: raised stock, strong rule, 4px corners, brass focus outline. Search fields carry a Lucide
search icon inset on the left.

### Navigation
Tab strip with Lucide icons; active tab reversed (ink fill). Sub-sections use `Segmented`
(active segment = ink fill; on the band, bone on oxblood).

Sideways strips use `overflow-x-auto no-scrollbar` (with `edge-fade` to hint at more). That class
is all a new strip needs: on a mouse it shows a thin scrollbar and the wheel moves it sideways;
touch screens keep it bare. With a mouse, pressable things also get a hand cursor and a faint hover tint.

### Deck key (signature component)
Square key (`DeckButton`) with a 40px Lucide icon (or the user's image/emoji) and a label. Live
state: brass ring + "On"; the current combatant: "Turn"; off: 55% opacity; missing target: dashed
border and "Missing"; destructive: "Hold" corner mark with a fill-on-hold. In edit mode a grip in
the top-left drags the key; tapping opens the form editor.

## Theme packs

The GM Screen is the reference world; packs re-ink it without changing its structure (leaves, reversed section bars, ruled tables, the accent on the one primary action and on whose turn it is, the live colour for "on now"). Defined in `web/src/lib/themes.js`, applied by `web/src/lib/look.js`, chosen in **Appearance** (header, top right).

| Pack | Stock / ink | Accent (second ink) | Live | Heading face |
|---|---|---|---|---|
| GM Screen (default) | charcoal-plum / bone; pale grey / charcoal | oxblood | brass | Barlow Condensed |
| Parchment & Ink | dark leather / parchment; parchment / sepia | sealing-wax red | gilt | Cinzel (body Alegreya Sans) |
| Arcane Night | deep indigo / silver | violet | teal | Marcellus SC |
| Neon Terminal | black glass / ice | magenta | cyan | Chakra Petch (numbers JetBrains Mono); section bands stay dark with a cyan rule |
| Verdant Grove | moss / birch | forest green | gold | Alegreya SC |
| Gothic Horror | grave-ash grey / bone | fresh blood | candle flame | IM Fell English SC for headings, Barlow Condensed for labels |
| Frostbound | night ice / snow | glacier blue | lantern amber (warm, so "on" never reads as the accent) | Josefin Sans |
| High contrast | black / white | yellow (dark), blue (light) | cyan / yellow | Barlow, text 110% |

Pack levers besides colour: `--band` / `--band-ink` / `--band-rule` (section bars that stay dark instead of inverting), `--font-caps` (a plainer face for small-caps labels when the display face is thin), and `--cap-tracking` / `--bar-tracking` (tighter spacing for wide display faces so tab labels fit). The live colour must sit at a clearly different hue from the accent.

Rules:
- A pack gives only base colours per mode (ground, leaf, ink, accent, live, optional status tints). Everything else is derived and nudged to WCAG AA by `tokensFor()`; `test/themes.test.mjs` checks every pack, both modes, and any custom accent.
- Numbers (`.num`) use `--font-num`: a decorative heading face never carries HP, AC or initiative. Single-weight faces set `--cap-weight` instead of faking bold.
- Status colours (ok / warn / bad / magic / info) keep their meaning in every pack.
- The deck stores a default (`deck.theme = { pack, accent }`); each device follows it or keeps its own (localStorage `ftd.look`). Light/dark and text size are per device.

## Do's and Don'ts

### Do:
- Use oxblood for the one primary action in a group, and brass only for "this is on now".
- Set every glanceable number in `.num`.
- Pair every status colour with a word or icon.
- Keep both themes at WCAG AA (4.5:1 text, 3:1 large text and UI).
- Respect `prefers-reduced-motion` (motion is limited to press scale, drawer slide and toast fade).

### Don't:
- Don't use emoji as interface icons; Lucide only (users may still put emoji on their own keys).
- Don't add kicker/eyebrow labels above headings, gradient text, glows or one-sided accent bars.
- Don't hard-code hex in views; add a variable in `styles.css` if a colour is truly new.
- Don't use rounded corners above 4px or drop shadows on in-flow panels.
