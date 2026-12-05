# v0.9 plan — group damage, setup wizard, moods & sequences, table tools

Everything ships in the regular version (tiers may come later, so keep features in separate files/modules
where it's natural). Foundry v14 + dnd5e 6.x are the targets (module.json minimum 14); keep adapter
interfaces system-neutral so PF2e can follow. Design rules: DESIGN.md (GM Screen; no emoji; state in words;
Lucide icons via web/src/lib/icons.js).

Key architectural facts
- The deck layout lives on the relay (relay/src/decks.js); the module never sees it. Page/mood logic runs in the web app; the module only runs generic actions.
- Relay forwards requests with an 8 s timeout (hub.js); web `request()` has 10 s (net/socket.js). Long actions need longer budgets.

## Batch 0 — shared refactors (land with Batch 1)
1. Split module action registry: `module/scripts/errors.js` (ActionError, need, sceneOrThrow, toggle); new `damage.js`, `sequence.js`, `setup.js`, `tabletools.js`; `actions.js` builds `ACTIONS = {...core, ...DAMAGE_ACTIONS, ...SEQUENCE_ACTIONS, ...SETUP_ACTIONS, ...TABLE_ACTIONS}`. sequence.js imports dispatch lazily (circular).
2. Long actions: `LONG_ACTIONS = {"damage.prepare":30000, "sequence.run":70000, "setup.inspect":15000, "party.rest":30000}` in hub.js forwardToBridge, mirrored in web/src/net/socket.js (+2 s). Relay test proves a long action survives the base timeout.
3. `deckPage` signal + `setDeckPage()` in store.js (persist `ftd.page`), replacing DeckView local state.
4. `web/src/lib/pageBuilders.js`: pure `sceneButtons`, hotbar import, later `suggestPages`.
5. `web/src/components/ActionForm.jsx` ({action, params, onChange(action, params, hint)}) extracted from ButtonEditor; pickers table to `web/src/lib/pickers.js`.
6. `prepParams(action, params)` split out of DeckButton runButton (band roll settings merge).

## Batch 1 — Sequence keys + Moods
Layout: sequence key `{action:"sequence.run", params:{steps:[{action, params, delayMs?}], stopOnError:true}}`.
`doc.moods: [{id, name, icon, color, sceneId|null, sceneName, switchScene?, darkness|null, lightsOn:[ids]|null,
lightGroups:[{group, kind, on}], ambientOn:[ids]|null, audio:{tracks:[{playlistId,soundId,name}], playlists:[{playlistId,name}], stopOthers}|null,
weather:{presets:[names]}|null, fx:{file, at:"center"|"selected", scale, persist}|null, journal:{uuid, name}|null}]` (null = leave alone).
Mood key `{action:"mood.apply", params:{moodId}}` is web-local (compiled to sequence.run). Relay decks.js validates `moods` array and `pages[].scenes` string array.

Module (sequence.js):
- `sequence.run {steps, stopOnError=true}` — 1–20 steps, delayMs 0–10000, 60 s budget; reject nested sequence.run, state.get, debug.stats, ping, unknown actions (BAD_PARAMS). After `scene.view` wait `Hooks.once("canvasReady")` (≤10 s). Returns `{ok, completed, total, stopped, results:[{action, ok, data?, error?}]}` (drop data >2 KB).
- Idempotent setters: `light.set {on, off?, exact?}` (one updateEmbeddedDocuments, only differing lights), `audio.ambientSet {on, exact?}`, `audio.only {tracks, playlists, stopOthers=true}` (never restart what's already playing), `weather.set {presets}` (toggle difference vs listActive).

Web:
- catalog: "Several actions in order" (editor:"sequence"), "Apply a mood" (picker mood, local:true), plus the four setters as step actions. catalog test skips `local` entries.
- `components/SequenceEditor.jsx`: step cards (summary, reorder, "Wait before" seconds, remove, expand → ActionForm), Add step, Stop-if-a-step-fails, Try it. Toasts: "4 of 4 steps done" / "Stopped at step 3: …". party.roll step opens results drawer.
- live.js: sequence badge = step count, missing if any step missing, needsHold if any step destructive; mood: Active / mixed / missing via moodMatch.
- `lib/mood.js`: captureMood, moodSteps (order: optional scene.view → darkness → light.set exact + groups → ambientSet → audio.only → weather.set → fx.stop name ftd-mood then fx.play → journal.show), moodMatch (darkness ±0.02, lights when on that scene, tracks exact/superset; ignore weather/fx/journal).
- Scene tab "Moods" sub-tab (`views/MoodsView.jsx`): cards with summary in words, Active tag, tap to apply, Edit, Make key, "Capture current mood" with include checklist; `components/MoodEditor.jsx` sections (Darkness, Lights, Ambient, Music, Weather if FXMaster, Effect if Sequencer, Journal).
- Moods export/import with the layout.

## Batch 2 — Setup wizard + per-scene pages
- Page fields `scenes?:[id]`, `sceneNames?:[name]`, `hideOffScene?`; wizard pages `source:{kind:"suggested", id}`; `doc.setup={done, at}`; per-device `localStorage ftd.follow = viewed|active|off` (default viewed).
- Module `setup.inspect` → `{system, capabilities, combat, counts:{playlists, playlistsWithTracks, macros, hotbar, tables, party, journals}, scenes:[{id,name,active,viewed,doors,lights,notes,sounds,tiles}] (≤60), weather:{presets}|null, effects:[{label,path}]|null}`.
- `suggestPages(inspect, state, doc)` → Combat, Music (≤15 playlists + Stop), Macros (hotbar or first 15), This scene (linked), Party checks (system-neutral via saveOptions/checks), Weather, Effects, Tables (≤15), Moods, Table tools (Batch 4). Existing same source.id → unchecked "You already have this page".
- `components/SetupWizard.jsx`: checklist with reasons + system/modules line → preview (compact DeckButtons, editable names) → "Make N pages" in one mutate (one Undo); banner on Deck tab when default/empty layout and not done (Dismiss); "Add suggested pages" in edit bar.
- `lib/sceneFollow.js`: currentSceneId(state, mode), pageForScene, visiblePages (never hide while editing), startSceneFollow() effect from main.jsx (switch page only when scene changes; never switches tabs).
- DeckView: MapPin on linked tabs; Follow scene segmented (Viewed/Active/Off); This page row: Linked to …×, Link to this scene, Scenes… picker, Hide on other scenes. "Page from this scene" links; Rebuild keeps links; offer to link old scene pages.

## Batch 3 — Group damage with saves
- `chat[].save` via `adapter.messageSave(m)` → `{abilities, dc, onSave:"half"|"none"|"full", item, guessed?}` (dnd5e: getAssociatedActivity / flags.dnd5e.activity.uuid; save activity fields; attack → same item's save activity, guessed).
- Adapter: saveOptions(), rollSave(actor,{key,dc,mode,rollMode}) → {total, formula, nat, outcome}, outcomeMultiplier(outcome,onSave), estimateDamage(actor,{parts,total,multiplier}) via actor.calculateDamage, hpSnapshot/restoreHp. Base returns null/defaults.
- Actions (damage.js): `damage.prepare` (≤20 recipients, parallel saves, PCs use band rollMode, NPC saves gm unless blind/self; single-recipient = re-roll), `damage.applyRows {parts?|amount, heal?, rows:[{tokenId|uuid, multiplier, override?}]}` → {applied, undoId}, `damage.undo {undoId, force?}` (restore only if HP unchanged since, else skipped reason changed). Undo store: Map ≤10, 30 min. `targets.damage` also returns undoId.
- Web: `lib/groupDamage.js` (pure), `components/GroupDamage.jsx` wide drawer mounted in app.jsx: total/types, saving throw row (ability, DC, On success Half/None/Full, prefilled "From Fireball"/"Guessed from the item", No save), Roll saves, ruled table (name, save total, Pass/Fail chip tap to flip, editable amount, Half/Double, Immune note), Apply all (sum), results + Undo. Entry points: RollsView ApplyBar "Saves…", TokenView RollResult, TokenView TargetHp "Saves…". Undo link on plain −N apply. Note in UI: undo doesn't reverse concentration/defeated side effects.

## Batch 4 — Table tools (from module research; each only when available)
Core (always):
- Time: Scene or Party tab "Time" panel showing world time (formatted via Seasons & Stars `game.seasonsStars.api.formatDate` / Simple Calendar Reborn if active, else core), keys +1 round(6 s)/+1 min/+10 min/+1 h/+8 h; action `time.advance {seconds}` (game.time.advance).
- Rest: `party.rest {kind:"short"|"long", actorIds?}` (dnd5e actor.shortRest/longRest with dialog:false, chat true; adapter-gated) + optional time advance; Party tab buttons (hold for long rest) + catalog keys.
- Encounter staging: `encounter.reveal {tokenIds?|hiddenOnScene:true, addToCombat=true, rollNpc=true, start=true}` — unhide hidden NPC tokens (selected or all hidden on viewed scene), add to combat, roll NPC initiative, start combat. Token tab / Deck key "Reveal & fight" (hold).
- Players' view: `view.pull {sceneId?}` pulls all players to the viewed scene (core pull — find the v14 API, e.g. game.socket "pullToScene" or Scene#pull), `view.ping {tokenId?|point, pull:true}` (canvas.ping with pull) — keys "Bring players here", "Look here".
- Volume: per-playlist and per-track volume sliders in Audio tab (PlaylistSound.update volume — world-level).
Integrations (integrations.js capability flags, hidden when inactive):
- Token Magic FX (`tokenmagic`): Token panel "Token FX" presets grid (TokenMagic.getPresets / addUpdateFilters / deleteFilters) + catalog key.
- Scene Transitions (`scene-transitions`): key "Scene with title card" (api.macro({sceneID, content, bgImg, …})).
- Monk's Common Display (`monks-common-display`) only if API is verifiable from source; else skip.
- Automated Animations (`autoanimations`): on/off key only if a setting/API can be verified; else skip.
Defer (note in docs/ROADMAP): Midi-QOL approval queue, Syrinscape, Monk's Enhanced Journal slideshows, PF2e Toolbelt.

## Done criteria per batch
npm test + web build pass; new unit + fake-foundry e2e tests; PROTOCOL.md and BUILD-YOUR-DECK.md updated; no emoji, state in words.

## Live verification list (QA)
dnd5e rollSavingThrow target/isSuccess and return shape; calculateDamage; getAssociatedActivity + flag path; onSave values; Dice So Nice delay vs 30 s; Midi double-apply; playlist audio.only on sequential/shuffle; FXMaster name match; Sequencer endEffects; canvasReady after scene.view; pull-to-scene API; rest dialogs suppressed.

## Status (2026-12-05)
- Batches 0–4 built, with unit and fake-Foundry tests; docs updated.
- Batch 4 skipped on purpose: Monk's Common Display and Automated Animations (their APIs couldn't be checked against source, so a key could silently do nothing).
- Deferred to a later version: Midi-QOL approval queue, Syrinscape Control, Monk's Enhanced Journal slideshows, PF2e Toolbelt, PF2e saves/rests in group damage and party rest.
- Needs checking in the live world (beyond the list above): `canvas.ping(point, {pull})`, `pullToScene` socket on v14, dnd5e `shortRest/longRest({dialog:false, advanceTime:false})`, Token Magic `getPreset({name, library})`, Scene Transitions `api.macro(opts, true)`, `game.time.calendar.format`.
