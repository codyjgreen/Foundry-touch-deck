---
version: 1
slug: "src-app-jsx"
primary_target: "src/app.jsx"
related_targets: ["src"]
---

## Scope
The whole Touch Deck web app (web/src): shell, every tab, drawers, the deck editor. Visitor mode: Operate. Audience: a GM mid-session at the table, iPad landscape first, laptop browser second; dark and light themes with a toggle.

## Direction contract
THESIS: The deck is the GM screen the GM already sits behind: leaves of two-ink printed reference panels with reversed section bars and ruled tables. It refuses the category default, a grid of identical grey rounded tiles under one glowing accent.

OWN-WORLD: Charcoal-plum card stock with bone ink in dark; pale grey stock with charcoal ink in light. Oxblood is the printed second ink: header band, primary actions, whose turn it is. Brass marks live state (lit, open, on). Barlow Condensed caps for section bars, headings and big numbers; Barlow for text; tabular numerals. 4px corners, 1px rules, reversed bone or ink bars as leaf headers. Drawn line icons (Lucide), never emoji, in chrome.

STORY: The GM glances at a leaf and reads the game state from it (turn, HP, doors, lights), taps the key beside it, and looks back at the players. Nothing needs a second look or a manual.

FIRST VIEWPORT: Oxblood band across the top with world and scene on the left and the tabs in condensed caps on the right, roll mode and visibility tucked beside them. Below, the active tab as side-by-side leaves: on Token, initiative leaf at 330px left, selected token centre (name in 44px condensed caps, HP meter, a four-cell reference strip, actions as a ruled table with Attack/Damage keys), conditions and quick reference on the right. Primary action is the oxblood key in each row; Next turn sits at the foot of the initiative leaf.

FORM: The GM Screen, position 1 of my ordered list (taken as IMPECCABLE'S PICK). seed:cd38497b9d0b70b6. Signature move: every leaf opens with a reversed section bar, and the current turn row is printed in oxblood across the initiative leaf; leaves sit side by side on wide screens and stack on narrow ones.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved
Player-facing view is a later iteration; nothing here should prevent it.
