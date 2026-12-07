# Touch Deck protocol (v1)

All traffic is JSON over one WebSocket at `/ws`. Every message has the envelope `{ v: 1, kind, ts?, ... }`.

## Authentication (first message, within 5 s)
| From | Message | Reply |
|---|---|---|
| Bridge (Foundry module) | `{kind:"auth", role:"bridge", secret, info:{user, world, system, foundry, module}}` | `{kind:"auth", ok, role, protocol}` |
| Deck | `{kind:"auth", role:"deck", session}` (session comes from `POST /api/login {pin, device}`) | `{kind:"auth", ok, bridge:{online,…}, deck:<layout>}` |

**Pairing.** A bridge with no secret sends `{kind:"auth", role:"bridge", pair:true, info}`. The relay replies `{kind:"auth", ok:false, pending:true, pairId}` and broadcasts `pair.updated` to decks. A deck answers with `relay.pairAnswer {pairId, allow}`. On approval the relay sends the bridge `{kind:"pair", ok:true, secret}`; the bridge stores the secret and reconnects. Pairing requests expire after 10 minutes, and at most 3 can be pending.

Close codes: `4001` means auth is missing or invalid, `4003` means the credentials or address were rejected, and `4000` means another bridge replaced this one.

## Requests and responses
Deck → relay: `{kind:"req", id, action, params}`.

- The relay handles `deck.get`, `deck.save {doc}` (optimistic `rev` check; a mismatch returns `CONFLICT`; a malformed layout returns `INVALID_DECKS`; over 512 KB returns `TOO_LARGE`; a layout from another world returns `WORLD_CHANGED`), `deck.worlds` (→ `{current, worlds: [{world, title, pages, keys, moods, at}]}`, the other worlds' layouts), `deck.peek {world}` (another world's layout, to copy) and `relay.info` itself.
- **One layout per world.** The bridge's auth `info` carries `world` (title) and `worldId`. When a bridge connects from another world, the relay loads that world's layout (`<data>/worlds/<worldId>.json`, or the starter layout) and sends `deck.updated` to every screen. Layouts carry `world` and `worldTitle`. A pre-0.15.1 `decks.json` becomes the layout of the first world in its `setup.worlds` (or of the first world to connect) and is kept as `decks.before-worlds.json`. Layouts saved under a world's title by older modules move to its id.
- It forwards every other action to the bridge with a prefixed id and replies `BRIDGE_OFFLINE` if no bridge is connected, or `TIMEOUT` after 8 s.
- Long actions get a longer budget (`LONG_ACTIONS` in `relay/src/hub.js`): `sequence.run` 70 s, `damage.prepare` 30 s, `party.rest` 30 s, `setup.inspect` 15 s. The web app waits 2 s longer than the relay for each, so the relay's `TIMEOUT` arrives first.

## Deck layout (`deck.get` / `deck.save`)
`{rev, world?, worldTitle?, hotbar: [button], pages: [{id, name, columns, buttons: [button], source?: {kind, …}, scenes?: [sceneId], sceneNames?: [name], hideOffScene?: boolean}], moods?: [mood], setup?: {done, at?}}`. Scene following and page hiding are done by the deck (`web/src/lib/sceneFollow.js`); the follow mode is per device (`localStorage["ftd.follow"]`: `viewed|active|off`).
A button is `{id, label, icon, color, action, params, hold?}`. The relay checks the shape: `pages[].scenes` and `sceneNames` must be string lists, and `moods` a list of objects with a unique string `id` and a `name`.

A mood (the module never sees these; the deck compiles them, see `mood.apply` below):
`{id, name, icon, color, sceneId|null, sceneName, switchScene?, darkness|null, lightsOn:[lightId]|null, lightGroups:[{group, kind, on}], ambientOn:[soundId]|null, audio:{tracks:[{playlistId, soundId, name}], playlists:[{playlistId, name}], stopOthers}|null, weather:{presets:[name]}|null, fx:{file, at:"center"|"selected", scale, persist}|null, journal:{uuid, name}|null}`. `null` means "leave this alone".

Deck-only actions (handled in the web app, never sent as such): `mood.apply {moodId}` is compiled into one `sequence.run` with `stopOnError:false`, in this order: `scene.view` (only when `switchScene` and another scene is viewed) → `scene.darkness` → `light.set {on: lightsOn, exact:true}` and one `light.group` per light group → `audio.ambientSet {on: ambientOn, exact:true}` → `audio.only` → `weather.set` → `fx.stop {name:"ftd-mood"}` then `fx.play {…, name:"ftd-mood"}` → `journal.show`. Light and ambient ids are skipped when the mood is linked to a different scene than the one viewed (unless it switches).

Response: `{kind:"res", id, ok:true, data}` or `{kind:"res", id, ok:false, error:{code, message}}`.

## Events (bridge → every deck)
| Topic | Data |
|---|---|
| `state.full` | Complete state (sent when the canvas changes or the bridge connects) |
| `state.patch` | Partial state: only the top-level keys that changed, batched over 80 ms. Unchanged keys are never sent |
| `state.diff` | Item-level changes for big id-keyed lists: `{key: {upsert: [items], remove: [ids]}}` |
| `bridge.status` | `{online, world, user, system, …}` (sent by the relay) |
| `deck.updated` | Deck layout saved from another device (sent by the relay) |
| `pair.updated` | Pending pairing requests `[{pairId, user, world, system}]` (sent by the relay) |
| `notify` | `{text, kind}` toast |

State keys: `world, system, foundry, capabilities, scene, scenes, tokens, selected, selPos, targets, statuses, hotbar, combat, doors, lights, lightGroups, sounds, playlists, tiles, regions, macros, party, gm`.
`scenes` lists every scene in the world (up to 600): `[{id, name, active, viewed, thumb, nav, folder}]`, the navigation bar's first (`nav: true`, in its order), then the rest by folder path (`"Chapter 2 / 1st Level"`, or `null`) and name.

`selPos` holds the selected tokens' centers; the deck computes door/light distances from it, so token movement doesn't rebuild heavy lists. `tokens[].hp` and `party[].hp` are compact `[value, max(, temp)]` arrays. `gm` = `{paused, onBreak, tables: [{id, name, img, folder}]}` (`onBreak` from Monk's Break Time). `selected[].pile` is `null`, or `{closed, locked}` when the token is an Item Piles pile. `capabilities` also reports `fxmaster`, `itempiles` and `breaktime`.

`targets` = `[{id, name, img}]`, the tokens the GM is targeting. `statuses` = `[{id, name, img, kind: "status"|"dfreds"}]`: everything `actor.condition` can toggle (system statuses, plus DFReds Convenient Effects as `dfreds:<name>` when that module is active). `selected[].applied` lists what is on each token in the same terms: status ids, and lower-cased DFReds effect names. `hotbar` = `[{slot 1–50, id, name, img}]`, the GM's own Foundry macro hotbar (filled slots only; slots 1–10 are page 1). `chat` = the last 40 chat messages, newest first, as plain text (never HTML): `[{id, ts, author, alias, tokenId, flavor, text, kind: attack|damage|healing|check|roll|chat, whisper:[names], blind, rolls:[{formula, total, type, properties, crit, fumble, damage}], targets, drawn, save}]`. `save` (damage only) is `{abilities, dc, onSave, item, guessed?}` or `null`. `saveOptions` (in the meta slice) lists `[{key, label}]` saves the system can roll. `roll.attack` damage results also carry `save`.

## Actions
`mode` is `normal|adv|dis`. `rollMode` is `public|gm|blind|self` (v14 message modes). `on`, `play` and `disabled` accept `true`, `false` or `"toggle"`.

| Action | Params |
|---|---|
| `state.get` | — |
| `token.control` / `token.pan` | `{tokenId, pan?}` |
| `canvas.pan` | `{x, y, scale?}` |
| `document.open` | `{uuid}`: opens the sheet on the GM screen |
| `actor.statblock` | `{tokenId}` → `{name, img, subtitle, stats[], sections[{title, html \| entries[{name, meta, html}]}]}` |
| `actor.hp` | `{tokenId, delta}`: negative is damage, positive is healing |
| `roll.check` | `{tokenId, kind: skill\|save\|ability\|initiative\|perception\|death\|concentration, key, mode, rollMode}` |
| `roll.attack` | `{tokenId, attackId, part: attack\|attack2\|attack3\|damage\|crit\|use, mode, rollMode}` → attack: `{kind:"attack", total, formula, crit, fumble, vs:[{tokenId, name, ac, hit}]}` (vs = current targets); damage/crit: `{kind:"damage", total, formula, crit, parts:[{total, type, properties}]}` |
| `targets.damage` | `{tokenIds?, uuids?, parts? \| amount, multiplier? = 1, heal?}` → `{applied:[{tokenId, name, hp}], total, undoId}`. Default = the GM's targets. With `parts`, dnd5e applies damage types (resistances, immunities, temp HP) like its own chat-card Apply. `multiplier` 0–4 (½, ×2) |
| `damage.prepare` | `{tokenIds?, uuids?, parts? \| amount, heal?, save?:{key, dc?, onSave: half\|none\|full}, roll? = true, mode?, rollMode?}` → `{rows:[{key, tokenId, uuid, name, img, pc, hp:[v,max,temp], save:{total, formula, nat, outcome: success\|failure\|null}\|null, error?, estimate:{full, half, double}}], total, heal, save:{key, label, dc, onSave}\|null}`. Default recipients = the GM's targets (≤20). Saves roll in parallel; PCs use `rollMode`, NPCs `gm` unless `rollMode` is `blind`/`self`. Estimates use the system's damage calculation (dnd5e `calculateDamage`). One recipient = re-roll that row |
| `damage.applyRows` | `{parts? \| amount, heal?, rows:[{tokenId \| uuid, multiplier 0–4, override?}]}` → `{applied:[{key, name, hp, dealt}], skipped, undoId}`. `override` applies exactly that many points (no resistances) |
| `damage.undo` | `{undoId, force?}` → `{restored:[{name, hp}], skipped:[{name, reason: changed\|missing}], undoId}`. Rows whose HP changed since are skipped unless `force`; `undoId` stays valid for those. The last 10 batches are kept for 30 min, in memory on the GM client |
| `roll.formula` | `{formula, flavor?, tokenId?, rollMode}` → `{formula, total}` |
| `combat.start` / `next` / `prev` / `rollNPC` / `rollAll` / `reset` / `end` | — (`rollAll`: everyone without initiative, PCs included; `reset`: clear all initiative) |
| `combat.add` | `{tokenIds?}`: default = selected tokens; creates an encounter if there is none → `{id, added}` |
| `combat.remove` / `combat.roll` | `{combatantId}` |
| `combat.setInit` | `{combatantId, value}` (`null` clears it) |
| `combat.defeated` | `{combatantId, defeated}`: also sets the system's defeated status, like Foundry's tracker |
| `token.target` | `{tokenId, on, releaseOthers?}` → `{targeted}` |
| `token.untargetAll` | — |
| `token.hide` | `{tokenId, hidden}` → `{hidden}` |
| `actor.condition` | `{tokenId \| actorId, statusId, on}` → `{statusId, on}`. `statusId` is a status id (`prone`) or `dfreds:<effect name>` |
| `door.set` | `{wallId, state: open\|closed\|locked}` |
| `door.reveal` | `{wallId, hide?}` |
| `door.all` | `{state}` |
| `door.group` | `{tag, state}` |
| `light.toggle` | `{lightId, on?}` |
| `light.group` | `{group, on, kind?: "tag"\|"area"}`. `area` means the lights whose nearest map note is `group` |
| `light.all` | `{on}` |
| `scene.darkness` | `{value 0–1, animate?}` |
| `scene.view` / `scene.activate` | `{sceneId \| name}` |
| `audio.playlist` | `{playlistId \| name, play}` |
| `audio.track` | `{playlistId, soundId, play}` |
| `audio.ambient` | `{soundId, on?}` |
| `audio.stopAll` | — |
| `tile.trigger` | `{tileId \| name}` (Monk's Active Tiles) |
| `region.behavior` | `{regionId, behaviorId, disabled}` |
| `journal.search` | `{query, limit?}` → `[{uuid, name, folder, pages[]}]` |
| `journal.sceneNotes` | — → `[{label, uuid, x, y}]`: map notes on the viewed scene that link to journals |
| `token.release` | — : deselect all tokens |
| `journal.page` | `{uuid}` → `{uuid, name, type, html, src, entryUuid, entryName, pages[]}` |
| `journal.show` | `{uuid \| name, force?}` |
| `macro.execute` | `{id \| name, args?}`: `args` keys are also spread into the macro scope |
| `fx.play` | `{file \| preset \| sound, sound?, at: selected\|target\|point\|center, x?, y?, scale?, name?, persist?, duration?}` (Sequencer). `center` = the middle of the scene's map area. A database sound (or `sound` alone) just plays, no token needed; `sound` with an effect plays alongside it |
| `fx.browse` | `{prefix? = "", suggest?}` → `{prefix, children: [{name, path, count, leaf, sound}], suggestions?: [{label, families: [{path, name, count}]}]}`: one level of the Sequencer database for drop-downs; `suggest` adds mood-friendly families (fog, darkness, fire, magic circles…) |
| `fx.search` | `{query, limit? = 60, under?}` → `{total, results: [{path, sound}], roots}`: Sequencer database (JB2A, psfx…) paths matching every word, shortest first |
| `weather.list` | → `{presets: [{name, label}], active: [names]}` (FXMaster) |
| `weather.toggle` | `{name}` → same as `weather.list` |
| `weather.stop` | Clears every scene effect → same as `weather.list` |
| `pile.create` | `{tokenIds?}` → `{created}`: turn tokens (default: selected) into Item Piles piles |
| `pile.op` | `{tokenId, op: close\|lock\|rattle\|show\|hide\|revert\|delete}`. `close`/`lock` toggle; `show`/`hide` open or close the pile window for online players |
| `tokenbar.xp` | `{xp, reason?}`: Monk's TokenBar XP for the party tokens on the viewed scene |
| `tokenbar.lootable` | `{tokenIds?}` → `{converted}` (Monk's TokenBar) |
| `break.start` / `break.end` | Monk's Break Time → `{onBreak}` |
| `fx.stop` | `{name?}` (Sequencer) |
| `tokenbar.request` | `{request, dc?, silent?, fastForward?, rollMode?}` (Monk's TokenBar) |
| `party.roll` | `{kind, key, mode?, rollMode? = "blind", actorIds?}` → `{results: [{actorId, name, total, error?}]}` sorted high→low; default = whole party |
| `table.roll` | `{tableId, rollMode? = "gm"}` → `{table, total, results: [text]}` |
| `game.pause` | `{paused: true\|false\|"toggle"}` → `{paused}` (broadcast to all clients) |
| `actor.hp` / `actor.statblock` | also accept `{actorId}` instead of `tokenId`, for PCs not on the viewed scene |
| `setup.inspect` | — → `{system:{id, version, title}, capabilities, combat:{active, started, combatants}, counts:{playlists, playlistsWithTracks, macros, hotbar, tables, party, journals}, scenes:[{id, name, active, viewed, doors, lights, notes, sounds, tiles}] (≤60, viewed/active first), checks:{skills, saves, other}\|null, weather:{presets}\|null, effects:[{label, path}]\|null}`. Read-only; used by the setup wizard. Not allowed as a sequence step |
| `sequence.run` | `{steps: [{action, params, delayMs?}], stopOnError? = true}` → `{ok, completed, total, stopped, results: [{action, ok, data?, error?}]}`. 1–20 steps; `delayMs` 0–10000 is a wait before that step; 60 s budget for the whole run. Every step is checked before any runs: nested `sequence.run`, `state.get`, `debug.stats`, `ping` and unknown actions are `BAD_PARAMS`. After a `scene.view` to another scene the next step waits for that scene's canvas (up to 10 s). `data` over 2 KB is dropped from `results` |
| `light.set` | `{on?: [lightId], off?: [lightId], exact? = false}` → `{changed, missing, lit}`. With `exact`, every light not in `on` is turned off. One update, only for lights that differ; running it twice changes nothing |
| `audio.ambientSet` | `{on?: [soundId], off?: [soundId], exact? = false}` → `{changed, missing}`: ambient sounds on the viewed scene, like `light.set` |
| `audio.only` | `{tracks?: [{playlistId, soundId, name?}], playlists?: [{playlistId, name?}], stopOthers? = true}` → `{started, stopped, missing}`. Starts what isn't playing yet (never restarts a playing track); with `stopOthers`, stops every other playlist and the other tracks of a playlist named only by tracks. A track whose `soundId` is gone is found by `name` |
| `weather.set` | `{presets: [name]}` → like `weather.list` plus `{toggled, unknown}`: exactly these FXMaster presets, toggling only the difference |
| `time.advance` | `{seconds}` (non-zero, up to ±30 days) → `{worldTime, label, source}`: `game.time.advance`; `label` is formatted by Seasons & Stars or Simple Calendar (Reborn) when active, else core / "Day N · HH:MM" |
| `party.rest` | `{kind: short\|long, actorIds?, advance?}` → `{kind, results:[{actorId, name, ok, hp?, error?}], time}`. No dialogs (dnd5e `shortRest`/`longRest`); `advance` adds 1 h / 8 h. Unsupported systems: `NOT_SUPPORTED` |
| `encounter.reveal` | `{tokenIds?, addToCombat? = true, rollNpc? = true, start? = true}` → `{revealed, added, rolled, started, names}`. Default tokens: selected hidden ones, else every hidden non-PC token on the viewed scene |
| `view.pull` | `{sceneId?}` → `{scene, pulled:[names]}`: pulls each connected player not already there (core `pullToScene`) |
| `view.ping` | `{tokenId? \| x, y, pull? = true}`: `canvas.ping` at the selected token (or first target) for everyone |
| `audio.volume` | `{playlistId, soundId?, volume 0–1}` → `{volume, tracks}`: sets `PlaylistSound.volume` (all tracks when `soundId` is left out) |
| `tmfx.presets` / `tmfx.apply` / `tmfx.clear` | Token Magic FX: `→ {presets}`; `{preset, target: selected\|targets, on: true\|false\|"toggle"}` → `{on, tokens}`; `{target}` → `{cleared}` |
| `scene.transition` | `{sceneId?, text, bgImg?, audio?, seconds? = 4}` (Scene Transitions `api.macro`) |

`gm` also carries `time: {worldTime, label, source}` (refreshed on `updateWorldTime`) and `canRest`. `playlists[].sounds[]` carry `volume`. `capabilities` also reports `tokenmagic` and `transitions`.

### Added in 0.10
| Action | Params |
|---|---|
| `party.restPreview` | `{kind: short\|long, actorIds?}` → `{kind, actors:[{actorId, name, img, hp, gains:[text]}]}`: what each PC should get back (estimates from the sheet). `party.rest` results now also carry `changes:[text]` from before/after snapshots |
| `concentration.roll` | `{tokenId \| actorId, dc, mode?, rollMode?}` → `{name, total, dc, outcome, still}` (dnd5e `rollConcentration` with a target) |
| `concentration.end` | `{tokenId \| actorId}` → `{name, still}` |
| `combat.delay` | `{combatantId}` → `{name, after, initiative}`: initiative just below the next non-defeated combatant; if it was their turn, the turn moves to that combatant |
| `combat.reaction` | `{combatantId, used: true\|false\|"toggle"}` → `{name, used}` (cleared when that creature's turn starts) |
| `combat.legendary` | `{combatantId \| tokenId \| actorId, kind: leg\|res, delta? = -1, reset?}` → `{name, kind, value, max}` (dnd5e `system.resources.legact/legres.spent`) |
| `midi.apply` | `{messageId, key, multiplier: 0.5\|1\|2, skip?}`: one target from a Midi-QOL GM damage card (`flags.midi-qol.undoDamage`, modes noCard / noCardMisses / yesCardNPC), applied exactly; marked in `flags.foundry-touch-deck.midi` |
| `syrinscape.search` / `syrinscape.play` / `syrinscape.stopAll` | `{query?, limit?}` → `{total, results:[{id, name, set, kind}]}`; `{id}` (`m:` moods, `e:` elements); — |
| `display.set` | `{screen?, focus?, screenOn?, focusOn?}` → the display state (Monk's Common Display settings, or scene flags when it's per scene). Values: `gm`, `scene`, `combat`, `controlled` or a token id |
| `slideshow.control` | `{journalId, op: play\|pause\|stop\|next\|prev}` (Monk's Enhanced Journal slideshow sheet) |

Events: `concentration` `{actorId, tokenId, name, img, damage, dc, spell, at}` when a concentrating creature loses HP (sent by the GM client that sees the update). Lair reminders arrive as `notify`.

State: `combat.combatants[]` carry `boss: {leg:[value,max]|null, res, lair:initiative|null}|null`, `reaction`, `delayed`, `concentrating`. `chat[].midi` lists Midi targets waiting for the GM. `gm.display` (Monk's Common Display) and `gm.slideshows` `[{id, name, state, slides}]`. `capabilities` adds `commonDisplay`, `syrinscape`, `slideshows`. `relay.info` returns `version` and `protocol`; the bridge reports the module's built-in `MODULE_VERSION` (Foundry's package list can lag on The Forge).

Layout: `profiles?: [{id, name}]` and `pages[].profiles?: [profileId]` (missing = every device). The device's profile is local (`localStorage["ftd.profile"]`).

### Added in 0.11.1 (Item Piles)
| Action | Params |
|---|---|
| `items.search` | `{query, limit?}` → `{results:[{uuid, name, img, type, source}]}`: world items, then Item compendiums; loot-like types only |
| `pile.addItems` | `{tokenId, items:[{uuid, quantity?}]}` (1–20) → `{added:[text]}` |
| `pile.removeItem` | `{tokenId, itemId, quantity?}` (omit for all) → `{name, removed, left}` |
| `pile.coins` | `{tokenId, coins:{gp:10, sp:4}, remove?}` → `{text, removed}` |
| `pile.rollTable` | `{tokenId, tableId, times?}` (1–20) → `{table, rolled, added:[text]}` |

State: `selected[].pile` adds `items:[{id, name, img, type, qty}]` (up to 60) and `coins:[{abbr, name, img, qty}]`.

### Added with Touch Sketch (Scene › Sketch)
| Action | Params |
|---|---|
| `sketch.map` | → `{sceneId, name, src, rect, gridSize, gridDistance, gridUnits, tokens:[{id, name, img, x, y, size, hidden}], strokes:[{id, color, width, alpha, hidden, points}], stamps:[{id, x, y, w, h, text, round, color, textColor, hidden}], areas:[{id, kind, x, y, radius, rotation, angle, length, width, color, hidden, label}], walls:[{id, c, door}], sketches, canUndo}` (absolute scene coordinates; only the deck's own sketches, spell areas and sketched walls) |
| `sketch.stroke` | `{points:[x, y, …], color?: "#rrggbb", width? = 6, tool?: pen\|marker\|laser, hidden?}` → `{id}` (laser: `{id, temp:true}`, deleted after 2.5 s). A Drawing flagged `flags.foundry-touch-deck.sketch`; `hidden` = GM only |
| `sketch.stamp` | `{x, y, stamp: 1–99\|x\|bang\|ask\|star\|text, text?, color?, size?, hidden?}` → `{id, label}`: a text Drawing (numbers and symbols in a filled circle) |
| `sketch.area` | `{kind: circle\|cone\|line, x, y, tx, ty, color?, hidden?}` → `{id, units, label}`: a Region with one shape (v14 spell area), whole grid steps, `displayMeasurements`; `hidden` = GM-only visibility |
| `sketch.erase` | `{x, y, radius?}` or `{points:[x, y, …], radius?}` (a swipe) → `{removed}`: only the deck's sketches, stamps and spell areas (an area when the eraser crosses its middle or edge) |
| `sketch.undo` | → `{undone: "stroke"\|"area"\|"walls"\|"door"\|"trap"\|null, removed}` (last sketch action on this scene, kept on the GM client; a door split puts the original wall back under its own id) |
| `sketch.clear` | → `{removed}`: every deck sketch, stamp and spell area on the viewed scene (sketched walls and traps stay). GM screens only |
| `sketch.walls` | `{points, kind?: wall\|door\|secret, snap? = true}` → `{walls}`: the line straightened into walls, ends on the half-grid. GM screens only |
| `sketch.room` | `{x0, y0, x1, y1, snap? = true}` → `{walls: 4}`. GM screens only |
| `sketch.door` | `{x, y, kind?: door\|secret, radius?}` → `{door: kind\|null}`: cuts a one-square door into the nearest sketched wall, or turns a sketched door back into a wall. GM screens only |
| `sketch.trapPresets` | → `{presets: [{id, name, pack, w, h, levels: [min, max]}], partyLevel}`: Trapwright's trap presets, by name. `NOT_AVAILABLE` without Trapwright |
| `sketch.trap` | `{presetId, x, y, tx?, ty?, level?}` → `{id, name, level, w, h}`: places a Trapwright trap through its API (hidden from players, like Trapwright's own placement). A tap uses the preset's size around the tapped square; with `tx, ty` it covers the squares between the corners. `level` 1–20, default the players' average. Undo removes it; erase and clear don't. GM screens only |

| `trap.sighting` | `{messageId, choice: finder\|all\|keep}` → `{answered: choice\|null}`: answers a Trapwright "spotted a trap" card, as the chat buttons do (null: it was already answered or the trap is gone). Needs Trapwright 0.2.1+ (`NOT_AVAILABLE` before). GM screens only |
| `trap.apply` | `{messageId, which?: index\|"all"}` → `{applied: n}`: applies a Trapwright result card's damage and conditions to one creature (its index on the card) or all still waiting. Needs Trapwright 0.2.1+. GM screens only |

State: `trapPrompts` lists Trapwright cards still waiting for the GM, newest first (at most 6, from the last 2 hours; empty without Trapwright 0.2.1+): `{id, kind: "sighting", at, trap, token, players, headline, detail}` or `{id, kind: "damage", at, trap, targets: [{index, name, detail}]}`. `id` is the chat message id.

State: `sketchRev` (a number) changes when drawings, sketched walls, sketch spell areas or tokens change on the viewed scene; the Sketch tab reloads `sketch.map` on it. With Trapwright active, `sketch.map` also has `trapwright: true` and `traps: [{id, name, x, y, w, h, state}]` (rectangles in scene pixels), and trap changes bump `sketchRev` too.
