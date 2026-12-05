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

- The relay handles `deck.get`, `deck.save {doc}` (optimistic `rev` check; a mismatch returns `CONFLICT`) and `relay.info` itself.
- It forwards every other action to the bridge with a prefixed id and replies `BRIDGE_OFFLINE` if no bridge is connected, or `TIMEOUT` after 8 s.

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

`selPos` holds the selected tokens' centers; the deck computes door/light distances from it, so token movement doesn't rebuild heavy lists. `tokens[].hp` and `party[].hp` are compact `[value, max(, temp)]` arrays. `gm` = `{paused, onBreak, tables: [{id, name, img, folder}]}` (`onBreak` from Monk's Break Time). `selected[].pile` is `null`, or `{closed, locked}` when the token is an Item Piles pile. `capabilities` also reports `fxmaster`, `itempiles` and `breaktime`.

`targets` = `[{id, name, img}]`, the tokens the GM is targeting. `statuses` = `[{id, name, img, kind: "status"|"dfreds"}]`: everything `actor.condition` can toggle (system statuses, plus DFReds Convenient Effects as `dfreds:<name>` when that module is active). `selected[].applied` lists what is on each token in the same terms: status ids, and lower-cased DFReds effect names. `hotbar` = `[{slot 1–50, id, name, img}]`, the GM's own Foundry macro hotbar (filled slots only; slots 1–10 are page 1). `chat` = the last 40 chat messages, newest first, as plain text (never HTML): `[{id, ts, author, alias, tokenId, flavor, text, kind: attack|damage|healing|check|roll|chat, whisper:[names], blind, rolls:[{formula, total, type, properties, crit, fumble, damage}]}]`.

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
| `targets.damage` | `{tokenIds?, parts? \| amount, multiplier? = 1, heal?}` → `{applied:[{tokenId, name, hp}], total}`. Default = the GM's targets. With `parts`, dnd5e applies damage types (resistances, immunities, temp HP) like its own chat-card Apply. `multiplier` 0–4 (½, ×2) |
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
| `fx.play` | `{file \| preset \| sound, sound?, at: selected\|target\|point, x?, y?, scale?, name?, persist?, duration?}` (Sequencer). A database sound (or `sound` alone) just plays, no token needed; `sound` with an effect plays alongside it |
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
