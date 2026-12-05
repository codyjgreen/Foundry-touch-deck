# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
A Game Master running a tabletop RPG session in Foundry VTT, sitting at a physical table (or at a desk for online play) with players. Foundry is open on a laptop; the Touch Deck runs beside it, mostly on an iPad or tablet in landscape and sometimes in a second laptop browser tab. The GM's attention is split between the players, their notes and Foundry, so every glance at the deck has to land in a second or two, often mid-sentence. Primary table: D&D 5e on Foundry v14, hosted on The Forge.

## Product Purpose
Foundry Touch Deck is a touch control surface for the GM: one-tap keys and live panels that drive Foundry without hunting through its UI. It covers running the fight (combat tracker, targets, attacks, applying damage, conditions), rolls (a live roll feed, dice tray, secret party rolls), the scene (doors, lights, audio, weather, effects, triggers, scenes), the party at a glance (HP, AC, passives, online status), journals, macros and loot. Success: the GM stops reaching for Foundry's sidebar during play, and the deck is understandable without reading docs.

## Positioning
Unlike a Stream Deck profile or a macro bar, the deck is live: keys and panels reflect Foundry's current state (a door shows whether it is open, a light group whether it is lit, the combatant whose turn it is), and it knows the game system, so attacks resolve against targets' AC and damage respects resistances. It runs in any browser on the local network through a small relay, with no app install.

## Operating Context
- Used during live sessions, for hours at a time, in rooms whose lighting varies from dim and moody to normal; both dark and light themes are needed.
- Touch first (iPad landscape, roughly 1024–1366 px wide), also used with a mouse in a laptop browser.
- Three pieces: a Foundry module (bridge), a Node relay on the LAN (WebSocket hub, PIN login), and this deck web app (Preact, Tailwind, served by the relay).
- Works alongside Foundry modules the GM already uses: Monk's Active Tiles, TokenBar and Break Time, Sequencer with JB2A/psfx, FXMaster, Item Piles, DFReds Convenient Effects, Tagger. Each integration only appears when the module is active.

## Capabilities and Constraints
- Tabs: Deck (custom key pages + pinned hotbar, with an editor), Token (selected token panel, token picker, combat tracker), Party, Rolls, Scene (Doors, Lights, Audio, Triggers, Weather, Effects, Scenes), Journals, All macros.
- Destructive actions require press-and-hold; a header sets roll mode (Dis/Normal/Adv) and visibility (Public/GM/Blind/Self).
- Supports dnd5e 6.x and pf2e 8.x fully, any other system through a generic adapter, so labels must not assume D&D terms everywhere.
- Content from Foundry (journal HTML, names, images) is untrusted and sanitised; images go through the relay's cache.
- Must stay fast on an older iPad over Wi‑Fi; no heavy assets.
- GM-focused today. A player-facing version may come in a later iteration; nothing now should assume players see the deck, and nothing should make that impossible later.

## Brand Commitments
Name: Foundry Touch Deck. No logo or brand palette exists yet. Open source on GitHub (codyjgreen/Foundry-touch-deck).

## Evidence on Hand
Real screens in this repo (web/src), a demo relay and fake Foundry for screenshots (scripts/demo-bridge.mjs). No testimonials, user counts or metrics; do not invent any.

## Product Principles
1. A glance is enough: state is visible on the key or panel itself, not behind a tap.
2. Big, forgiving targets; risky actions take a deliberate hold, never a stray tap.
3. Explain in place: names are tappable for "what does this do?", and empty states say what to do next.
4. Never fight Foundry: the deck mirrors Foundry's truth and degrades quietly when a module or system feature is missing.
5. Calm under pressure: the deck should lower the GM's load during a hectic fight, not add noise.

## Accessibility & Inclusion
Legible at arm's length on a tablet in dim and bright rooms (WCAG AA contrast in both themes), touch targets of at least 44 px, no meaning carried by colour alone (combat state, HP and hit/miss also use text or shape), and respect reduced-motion settings.
