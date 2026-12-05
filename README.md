# Foundry Touch Deck

A touch-friendly control deck for **Foundry VTT v14**, served from your own computer to an **iPad** or **any browser** on your network. It runs rolls, doors, lights, darkness, audio, Monk's Active Tiles, Regions, journals, and macros, and the deck stays in sync with Foundry in real time.

```
 GM's Chrome tab (Foundry on The Forge / AMP / anywhere)
   └─ foundry-touch-deck module ──ws://127.0.0.1:30500──┐
                                                         │  Node relay (your GM laptop)
 iPad Safari / any browser ──http://<laptop-ip>:30500 ───┘   serves the deck + routes messages
```

The module runs **inside the GM's browser tab** and connects out to the relay on the **same computer**. That works even when Foundry itself is hosted remotely over HTTPS: browsers allow `ws://127.0.0.1` from secure pages, and Chrome asks once for **local network access** (click *Allow*). The iPad only talks to the relay over your LAN, so you don't need certificates or CORS setup.

## Quick start (Windows + Chrome)

1. **Install Node.js 20+** (from nodejs.org).
2. Set up the relay and web app:
   ```powershell
   git clone <this repo> foundry-touch-deck
   cd foundry-touch-deck
   npm install
   npm run build
   npm start
   ```
   The relay prints the **deck URL**, a **PIN**, and the **bridge secret**. They're saved in `relay/data/config.json`.
   The first time, Windows Firewall asks whether to allow Node on **private networks**. Allow it, otherwise the iPad can't connect.
3. **Install the module** in Foundry. Use either option:
   - *Add-on Modules → Install Module → Manifest URL*: `https://github.com/<you>/foundry-touch-deck/releases/latest/download/module.json` (after you publish a release, see below). This works on The Forge and AMP.
   - Or copy the `module/` folder to `Data/modules/foundry-touch-deck/`.
4. In your world, enable **Foundry Touch Deck**. Then open *Configure Settings → Foundry Touch Deck* **on the GM computer** and set:
   - Relay URL: `ws://127.0.0.1:30500/ws`
   - Bridge secret: the value printed by the relay

   These settings are stored only in that browser, so players never see the secret.
5. Chrome shows *"… wants to access other apps and services on this device"*. Click **Allow**. You'll see "Touch Deck relay connected."
6. On the iPad, open the deck URL in Safari and enter the PIN. Then tap **Share → Add to Home Screen** to get a full-screen app.

You can try the deck without Foundry: run `npm start` in one terminal and `npm run demo` in another. The demo connects the real module code to a fake world.

## What's on the deck

| Tab | What it does |
|---|---|
| **Deck** | Pages of custom buttons with an emoji or image icon, a color and an action. Tap **Edit** to add, remove, reorder or test buttons. You can also edit the **pinned hotbar** that shows on every tab. Layouts are stored on the relay and shared by every device. |
| **Token** | Shows the GM's selected token(s): portrait, HP bar, AC, defenses, resources, conditions, and damage/heal buttons. It has buttons for saves, ability checks, skills, initiative and attacks (Hit / Dmg / Crit; PF2e shows each multiple-attack-penalty step). The **Statblock** drawer shows the full monster with traits, actions, spells and lore; tapping an inline roll in it rolls in Foundry. The live **combat tracker** is alongside. |
| **Scene** | **Doors:** the doors nearest the selected token, with Open / Closed / Locked, secret-door reveal, and Close/Lock all. **Lights:** darkness slider and presets, Tagger light groups, each light individually, all on or off. **Audio:** playlists, tracks, ambient sounds, stop all. **Triggers:** Monk's Active Tiles and Region behavior toggles. **Scenes:** view or activate a scene. |
| **Journals** | Search titles and page text, read pages with clean formatting, follow links between journals, and **Show to players**. |

The header sets the **roll mode** (Dis / Normal / Adv) and **who sees the roll** (Public / GM / Blind / Self). Adv/Dis resets after each roll unless you switch it to **Keep**.

### Module integrations (all optional)
- **Tagger**: tags on lights and doors become one-tap groups ("Torchlight", "Alarm") and door labels. Without Tagger, use the *Touch Deck group* field the module adds to the light config.
- **Monk's Active Tiles**: the Triggers tab lists active tiles; `tile.trigger` fires them with the selected tokens.
- **Sequencer / JB2A**: `fx.play` buttons play effects on selected or targeted tokens, and `fx.stop` ends them.
- **Monk's TokenBar**: `tokenbar.request` asks players for a group roll.
- **Midi-QOL**: when it's enabled (module setting), D&D 5e attack buttons run the full Midi workflow, falling back to a plain roll if that fails. Note that the latest Midi-QOL release declares compatibility with dnd5e 5.x only, while dnd5e 6.x is the v14 system.
- **Monk's Enhanced Journal**: works as-is, because journals are shown through core Foundry.

### Supported systems
**dnd5e 6.x** and **pf2e 8.x** have full support. **Any other system** gets a generic adapter: HP from the token's bar 1, items listed as "Use" buttons, macros, and everything on the Scene and Journal tabs.

## Security
- Only the **active GM's** browser runs the bridge, and the relay accepts the bridge **only from the same computer** (`allowRemoteBridge: false`).
- Deck devices sign in with a **PIN**. Wrong guesses are rate-limited, and sessions are signed and last 30 days. The relay only answers devices on private/LAN addresses (`lanOnly`).
- The deck can only run the actions listed in `module/scripts/actions.js`. It **cannot run arbitrary code**; for custom logic, write a Foundry Macro and call it with `macro.execute`.
- Journal and statblock HTML is sanitized before display.

To change the PIN, edit `relay/data/config.json` and restart the relay. Existing sessions stay valid until they expire; to sign out every device, delete `relay/data/secret.json`.

## Development
```
npm test           # relay unit tests + end-to-end tests against a fake Foundry
npm run dev:web    # Vite dev server with hot reload (proxies to a relay on :30500)
npm run demo       # fake Foundry world connected to your relay
npm run package:module -- <owner>/<repo>   # dist/module.zip + module.json for a GitHub release
```

Layout: `module/` (Foundry module), `relay/` (Express + ws), `web/` (Preact + Tailwind; builds into `relay/public`), `test/` (fake Foundry + end-to-end tests), `docs/PROTOCOL.md`.

### Releasing the module
1. Bump `version` in `module/module.json`.
2. Run `npm run package:module -- <owner>/<repo>`.
3. Create a GitHub release tagged `v<version>` and attach `dist/module.json` and `dist/module.zip`.

Foundry (including The Forge and AMP) can then install and update the module from the manifest URL.
