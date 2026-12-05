# Foundry Touch Deck

A touch-friendly control deck for **Foundry VTT v14**, laid out like a GM screen with dark and light themes (Auto follows your device; the button at the top right switches), served from your own computer to an **iPad** or **any browser** on your network. It runs rolls, doors, lights, darkness, audio, Monk's Active Tiles, Regions, journals, and macros, and the deck stays in sync with Foundry in real time.

**New here?** 1. [Install](#install) the relay and the Foundry module. 2. [Connect a tablet](#connect-a-tablet). 3. [Build your deck](#build-your-deck).

```
 GM's Chrome tab (Foundry on The Forge / AMP / anywhere)
   └─ foundry-touch-deck module ──ws://127.0.0.1:30500──┐
                                                         │  Node relay (your GM laptop)
 iPad Safari / any browser ──http://<laptop-ip>:30500 ───┘   serves the deck + routes messages
```

There are three pieces: a **relay** (a small program on the GM's computer), a **Foundry module**, and the **deck** web page the relay serves to your tablet. The module runs **inside the GM's browser tab** and connects out to the relay on the **same computer**. That works even when Foundry itself is hosted remotely over HTTPS: browsers allow `ws://127.0.0.1` from secure pages, and Chrome asks once for **local network access** (click *Allow*). The iPad only talks to the relay over your LAN, so you don't need certificates or CORS setup.

## Install

### Step 1: run the relay

Run it on the computer where you'll be logged in to Foundry as GM.

There are two ways. Both run the same relay and keep your PIN, pairing and layouts in the same folder, so you can switch between them any time (just don't run both at once).

**Installed version (Windows and Linux): updates itself**

1. From the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest), download `foundry-touch-deck-setup-<version>.exe` (Windows) or `foundry-touch-deck-<version>-x86_64.AppImage` (Linux).
2. **Windows:** run the installer. It installs for your user only (no admin password) and starts the app. Windows may say *"Windows protected your PC"* because the installer isn't code-signed yet: click **More info → Run anyway**. If the firewall asks, allow **Private networks**.
   **Linux:** make the AppImage executable (`chmod +x`, or Properties → Allow executing) and run it.
3. A window shows the deck address, the **PIN** and a **QR code**. Close it and the relay keeps running: the **tray icon** (next to the clock) opens it again, opens the deck, copies the address, restarts the relay or quits.

- **Start with Windows** (or **Start when I log in** on Linux) in the window or tray menu starts the relay in the tray when you log in.
- **Updates:** it checks GitHub shortly after starting and every 6 hours, and downloads new versions in the background. It never installs by itself: when one is ready, the window and the tray offer **Restart and update** (a few seconds; the deck and Foundry reconnect on their own). Tick **Get beta versions early** to receive test releases first.
- On Linux the tray icon needs a desktop with tray support (GNOME needs the AppIndicator extension). Without one, run the app again to bring its window back.
- To uninstall on Windows: Settings → Apps → Foundry Touch Deck. Your settings folder is kept.

**Portable version (Windows, Mac, Linux): nothing to install**

1. From the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest), download the ZIP for your GM computer: `foundry-touch-deck-win-x64.zip`, `-mac-arm64` (Apple Silicon), `-mac-x64` (Intel Mac) or `-linux-x64`.
2. Extract it anywhere (Desktop, a USB stick…).
3. Double-click **Start Foundry Touch Deck** (`.bat` on Windows; on a Mac, right-click the `.command` file and choose **Open** the first time). The window shows the deck address, the PIN, the module's Manifest URL and a **QR code**. Keep it open while you play.
   - Windows may say *"Windows protected your PC"*: click **More info → Run anyway**. If the firewall asks about Node.js, allow **Private networks**.

It bundles its own Node.js. Your PIN, layouts and settings are kept in your user profile (`%APPDATA%\FoundryTouchDeck`, `~/Library/Application Support/FoundryTouchDeck` or `~/.config/foundry-touch-deck`), so updating is just extracting the new ZIP. Build them yourself with `npm run package:portable`.

**Or from source (Windows + Chrome shown)**

1. **Install Node.js 20+** (from nodejs.org).
2. Set up the relay and web app:
   ```powershell
   git clone <this repo> foundry-touch-deck
   cd foundry-touch-deck
   npm install
   npm run build
   npm start
   ```
   The relay prints the **deck URL**, a **PIN** and a QR code. They're saved in `relay/data/config.json`, along with the bridge secret.
   The first time, Windows Firewall asks whether to allow Node on **private networks**. Allow it, otherwise the iPad can't connect.

You can try the deck without Foundry: run `npm start` in one terminal and `npm run demo` in another. The demo connects the real module code to a fake world.

### Step 2: install the Foundry module

1. On Foundry's setup screen, go to *Add-on Modules → Install Module* and paste the **Manifest URL** the relay printed, for example `http://192.168.1.50:30500/module/module.json`. The relay serves the module itself, so you don't need GitHub, and Foundry's **Update** button keeps it current. This works for self-hosted and AMP servers that can reach the relay's computer. On The Forge or any other remote host, use the GitHub manifest instead (see [Playing on The Forge](#playing-on-the-forge-or-another-remote-host)).
2. Enable **Foundry Touch Deck** in your world and log in as GM **on the computer running the relay**.

### Step 3: pair Foundry with the relay

You only do this once per browser.

1. Open the deck on the iPad (see [Connect a tablet](#connect-a-tablet)) and enter the PIN.
2. Foundry asks to connect, and the deck shows **"Foundry wants to connect → Allow"**. Tap **Allow**.
3. If Chrome shows *"… wants to access other apps and services on this device"*, click **Allow**. Firefox doesn't ask.

The secret is stored only in that GM browser, so players never see it. You can paste the bridge secret into *Configure Settings → Foundry Touch Deck* instead if you prefer. If the relay is reset, Foundry simply asks to pair again.

Module settings (*Configure Settings → Foundry Touch Deck*, GM only): **Enable Touch Deck bridge on this browser**, **Relay URL** (normally `ws://127.0.0.1:30500/ws`), **Bridge secret**, and **Use Midi-QOL for attacks**. Only the active GM's browser connects.

## Connect a tablet

1. Put the tablet on the same Wi-Fi as the GM computer.
2. Scan the relay's QR code with the camera, or type the deck address it printed (`http://<laptop-ip>:30500`).
3. Enter the PIN. The header shows your world's name when everything is connected.
4. **Make it an app (no URL bar):** tap **Share** → **Add to Home Screen**. In Safari, Share is in the toolbar (or **••• → Share**; keep **Open as Web App** on); in Chrome it's the ⬆︎ icon at the right of the address bar. Launch **Touch Deck** from the Home Screen: it runs full screen whichever browser added it. It has its own storage, so enter the PIN once more. Tip: add it from the **"Or by computer name"** address the relay prints (`http://<computer>.local:30500`) so the icon keeps working if your laptop's IP changes.

Any browser works: a phone, a second laptop, or another tab. Every device shares the same deck layout.

## Build your deck

The deck works in an empty world: tokens, combat, the party, rolls, doors, lights, audio, journals and every macro show up with no setup. On top of that you build your own **pages of keys** for the things you do every session.

- Tap **Edit deck** on the Deck tab, then **New page** and **Add key**. Each key has a plain form: pick what it does, an icon and a colour.
- **Page from this scene** makes a page of live keys (lights, darkness, light groups, map-note areas, playlists, combatants) for the scene you're viewing.
- Any Foundry macro can be a key, and the **All macros** page lists every macro with no setup.
- The Scene tab's Effects browser (Sequencer) has a **Key** button that adds an effect key to the page you choose.
- Map notes, light groups (Tagger or the light's *Touch Deck group* field) and assigned player characters make the Scene and Party tabs much richer.

**Read the full guide: [docs/BUILD-YOUR-DECK.md](docs/BUILD-YOUR-DECK.md).** It covers every key action, macros, scene setup, recipes for common pages and troubleshooting. Starter layouts to import are in [docs/examples](docs/examples).

## Playing on The Forge (or another remote host)

Nothing runs on the Forge's servers except the module files. The bridge is your GM browser tab, so the setup is the same as above with two differences:

1. **Install from GitHub.** In the Forge's Foundry setup screen, *Add-on Modules → Install Module*, paste:
   `https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json`
   (The relay's own manifest URL is on your home network, which the Forge can't reach.) Updates arrive through Foundry's normal update check.
2. **Run the relay on the same computer as your GM browser** and keep the module's *Relay URL* at `ws://127.0.0.1:30500/ws`. The Forge is HTTPS, and browsers only let an HTTPS page open a plain `ws://` connection to the same computer. Use Chrome, Edge or Firefox for the GM tab, and click *Allow* if Chrome asks about local network access.

Good to know:
- The iPad must be on the same Wi-Fi as the GM computer. Remote players never connect to the relay.
- Everything the deck shows comes from your browser's copy of the world, so it adds no load to the Forge. Actions that change the world (doors, lights, HP) take one internet round trip, and the deck shows the result instantly anyway.
- Token art on the Forge's asset CDN goes through the relay's thumbnail cache automatically.
- If the GM computer sleeps or the tab closes, the deck shows *Waiting for Foundry* and reconnects by itself.

## What's on the deck

| Tab | What it does |
|---|---|
| **Deck** | A new deck offers **Suggest pages**: it looks at your world and builds ready-made pages (combat, music, macros, this scene, party checks, weather, effects, tables, moods) that you tick and rename. Pages can be **linked to scenes** and open by themselves when that scene comes up (follow the viewed scene, the players' scene, or off, per device), and can hide on other scenes. Pages of keys, each with an icon (pick from the built-in icon set, or use an image or emoji), a colour and an action. Tap **Edit deck** to add keys, drag them by their grip to reorder, and set each key up with plain form fields and pick lists (macros, playlists, tables, tokens, conditions, light groups, map-note areas, region behaviors, weather presets, moods; an *Advanced* box still takes raw JSON). A **Several actions in order** key runs up to 20 steps in order, with optional waits and Stop if a step fails. Keys can be duplicated, copied or moved to another page, and set to **Hold to confirm**; pages can be moved left or right; keys grow to fill the screen; every change can be undone, and **Export / Import layout** saves the whole deck as a JSON file. **Page from this scene** builds live keys for the current scene, and **Rebuild from this scene** refreshes that page later. You can also edit the **pinned hotbar** that shows on every tab; its **Macros** switch swaps it for your Foundry macro hotbar (all 5 pages, kept in sync), and **Copy Foundry hotbar** turns those macros into a deck page. Layouts are stored on the relay and shared by every device. The **All macros** page, always the last page tab, lists every world macro with search; one tap runs it, no setup needed. How-to: [Build your deck](docs/BUILD-YOUR-DECK.md). **Layouts…** adds ready-made pages (any system, table tools, D&D 5e, PF2e), and **device profiles** let each iPad or laptop show its own pages. |
| **Party** | The GM screen: every PC with HP, AC, passive Perception/Insight/Investigation, spell DC, conditions, concentration, inspiration and whether their player is online. Tap a PC for a damage/heal keypad (works even when they're not on the scene), select & pan, or their sheet. **Party roll** rolls a check or save for the whole party at once and lists the results on the deck, with optional DC pass/fail; who sees it follows the header unless you override it (pick Blind for a secret roll). A **Secret party roll** deck key opens the same results in a panel. **Roll tables** with search, a **Pause** key, and (with those modules) **Call a break** (Monk's Break Time) and **Award XP** (Monk's TokenBar). **Time and rest**: the world clock (calendar-aware) with +1 round … +8 h steps, and short / long rests for the whole party. **Players' view**: bring every player to the scene you're viewing, or ping a token for everyone. **Short rest…** / **Long rest…** preview what each character gets back, then list what they actually got. |
| **Token** | If nothing is selected, a **token picker** lists PCs, hostiles and others on the scene, with search and numbered duplicates like "Skum #3". Otherwise it shows the GM's selected token(s): portrait, HP bar, AC, defenses, resources, conditions, and damage/heal buttons. It has buttons for saves, ability checks, skills, initiative and attacks (Hit / Dmg / Crit; PF2e shows each multiple-attack-penalty step). The **Statblock** drawer shows the full monster with traits, actions, spells and lore; tapping an inline roll in it rolls in Foundry. **🎯 Target**, **Hide/Show** and a searchable **Conditions** drawer (system conditions, plus every DFReds Convenient Effect when that module is on — Bless, Haste, Hunter's Mark…) act on all selected tokens; current targets sit in a strip at the top, with a quick −/+ HP box that hits every target. **Press and hold** a token in the picker or the combat tracker to target it, or tap one in the **Tap to target** row under a selected token. **Hit** then shows the total and HIT/MISS against each target's AC, with a one-tap **Roll damage**; the damage card applies **−N, ½, ×2 or heal** to the targets (on dnd5e with damage types, so resistances count). The live **combat tracker** is alongside: add selected tokens, roll everyone's initiative, and per combatant target, roll or set initiative, mark defeated or remove. The "Next" marker (and the Next turn key) skips defeated combatants only when Foundry's **Skip Defeated** combat setting is on, like Foundry itself. **0.10:** tap an initiative number to change it, **Delay turn**, **Reaction used**, legendary-action chips and lair reminders, a **concentration check** card whenever a concentrating creature loses HP, and numbered **quick-pick** chips for repeated monsters. |
| **Rolls** | Every roll made in Foundry, newest first: who rolled, what for, the total and formula, crits, damage types, and Blind / whisper badges. Damage and healing rolls get **−N, ½, ×2 and heal** buttons that apply to your targets (or the selected token), each with **Undo**. **Saves…** (from the spell's DC when Foundry knows it) rolls every target's save at once and shows a table: pass/fail per creature, the HP each will lose after resistances, per-row ½/×2 or a typed amount, then **Apply all** with **Undo**. A **dice tray** builds rolls by tapping dice (Adv/Dis from the header applies to a single d20). A one-line strip under the header always shows the latest roll, with an unread badge on the tab. |
| **Scene** | **Moods:** capture the scene's darkness, lights, ambient sounds, music and weather (plus an optional effect and handout) and bring it all back with one tap; an **Active** tag shows which mood matches now, and **Make key** puts a mood on the deck. **Doors:** the doors nearest the selected token, with Open / Closed / Locked, secret-door reveal, and Close/Lock all. **Lights:** darkness slider and presets, light groups (Tagger tags or the light's *Touch Deck group* field), **automatic area groups** (the lights near each map note, e.g. "J13. Coral Maze", toggle together), and every light sorted by distance from the selected token, with search. **Audio:** playlists, tracks, ambient sounds, stop all. **Triggers:** Monk's Active Tiles and Region behavior toggles. **Weather** (FXMaster): every weather and atmosphere preset as a toggle, several at once, plus Clear all. **Effects** (Sequencer): search the JB2A / psfx database in any word order and tap to play on the selected or targeted tokens (an **On:** line shows who, with a token chooser); sounds play for everyone; recent picks are kept; **Key** adds an effect key to the page you choose. **Scenes:** view or activate a scene. |
| **Journals** | **On this scene** lists the map's room notes by their linked page title; tap one to read it, or ⌖ to pan the GM view there. You can also search titles and page text, read pages with clean formatting (with a page picker for long chapters), follow links between journals, and **Show to players**. |

The header sets the **roll mode** (Dis / Normal / Adv) and **who sees the roll** (Public / GM / Blind / Self). Adv/Dis resets after each roll unless you switch it to **Keep**.

### Module integrations (all optional)
- **Tagger**: tags on lights and doors become one-tap groups ("Torchlight", "Alarm") and door labels. Without Tagger, use the *Touch Deck group* field the module adds to the light config.
- **Monk's Active Tiles**: the Triggers tab lists active tiles; `tile.trigger` fires them with the selected tokens.
- **Sequencer / JB2A**: the Scene tab's Effects browser, and `fx.play` deck buttons (make one with the browser's **Key** button), play effects on selected or targeted tokens; `fx.stop` ends lingering ones.
- **Monk's TokenBar**: `tokenbar.request` asks players for a group roll; the Party tab awards XP, and the Token tab can make a defeated monster lootable.
- **FXMaster**: the Scene tab's Weather view toggles presets on the viewed scene, and **Weather preset** / **Clear all weather** deck keys do the same.
- **Item Piles**: the Token tab makes a token a loot pile, then opens/closes, locks, rattles, shows it to the players or reverts it. It shows what's in the pile and fills it: items from your world or compendiums, coins, or a roll on a loot table.
- **Monk's Break Time**: a Call a break key beside Pause on the Party tab, lit while the break runs.
- **Midi-QOL**: when it's enabled (module setting), D&D 5e attack buttons run the full Midi workflow, falling back to a plain roll if that fails. Note that the latest Midi-QOL release declares compatibility with dnd5e 5.x only, while dnd5e 6.x is the v14 system.
- **DFReds Convenient Effects**: every convenient effect appears in the Token tab's Conditions drawer and in the condition key's list.
- **Monk's Enhanced Journal**: journals are shown through core Foundry; slideshows can be played, paused and stepped from the Journals tab or a key.
- **Monk's Common Display**: the Party tab sets what the table display shows and focuses on.
- **Syrinscape Control**: search and play Syrinscape moods and sounds from Scene > Audio, and make keys for them.
- **Seasons & Stars / Simple Calendar Reborn**: the Party tab's clock shows the calendar date; time steps and rests move it.
- **Token Magic FX**: a **Token FX** drawer on the Token tab toggles presets on the selected tokens; `tmfx.apply` / `tmfx.clear` keys.
- **Scene Transitions**: **Title card…** on each scene (and a key) shows a title card to everyone, then optionally changes scene.

### Supported systems
**dnd5e 6.x** and **pf2e 8.x** have full support. **Any other system** gets a generic adapter: HP from the token's bar 1, items listed as "Use" buttons, macros, and everything on the Scene and Journal tabs.

### Status page
Tap the connection dot in the header: connection and delay, deck / relay / module versions (with a note when they don't match), detected modules, and every key that says **Missing** with the reason. Taps made during a short Wi-Fi drop are held for up to 30 seconds and sent when Foundry is back.

## Security
Summary below; details and how to report problems are in [SECURITY.md](SECURITY.md).
- Deck devices sign in with a **PIN** (rate-limited per device and globally). Sessions are signed and last 30 days.
- The relay only answers LAN addresses and host names that belong to this computer, which blocks DNS-rebinding attacks. The Foundry bridge must run on the same computer.
- **Pairing prompts show the requesting web address.** Only tap Allow if it's your Foundry server. After pairing you can set `"pairing": false` in the config.
- The deck runs a fixed list of actions, never arbitrary code. Journal and biography HTML (which players can write) is cleaned with DOMPurify, and a strict Content-Security-Policy blocks scripts.
- Traffic on your network isn't encrypted, so use a trusted Wi-Fi (or a phone hotspot / Tailscale when travelling).

To change the PIN, edit `relay/data/config.json` (portable version: the folder in your user profile) and restart the relay. To sign out every device, delete `secret.json` next to it. To open the deck by a custom host name, add it to `"allowedHosts"`.

## Development
```
npm test           # relay unit tests + end-to-end tests against a fake Foundry
npm run dev:web    # Vite dev server with hot reload (proxies to a relay on :30500)
npm run demo       # fake Foundry world connected to your relay
npm run package:module -- <owner>/<repo>   # dist/module.zip + module.json for a GitHub release
scripts/deploy-module.sh <Data/modules/foundry-touch-deck> [owner:group]   # copy into a local server
```
For a self-hosted or AMP server on the same machine, `deploy-module.sh` copies the module into place (using `sudo` when the folder belongs to another user). Afterwards press F5 in the Foundry tab. For example, with AMP:
`scripts/deploy-module.sh /home/amp/.ampdata/instances/<INSTANCE>/foundry-vtt/data/Data/modules/foundry-touch-deck amp:amp`

Open `http://<relay>:30500/preview.html` to see the deck at iPad landscape, iPad portrait and phone sizes at once. Add `?only=phone` to show a single size.

Layout: `module/` (Foundry module), `relay/` (Express + ws), `web/` (Preact + Tailwind; builds into `relay/public`), `test/` (fake Foundry + end-to-end tests), `docs/PROTOCOL.md`.

### The installed (desktop) app
`desktop/` is an Electron tray app that runs `relay/src/start.js` in-process (the portable launcher `relay/src/server.js` runs the same function). It's not an npm workspace, so Electron isn't downloaded for everyday work:
```
npm run build                      # deck web app into relay/public (the app packs it)
cd desktop && npm install
npm start                          # run from source (uses port 30500 and your normal settings folder)
npm run dist:win                   # dist/desktop/foundry-touch-deck-setup-<version>.exe (+ latest.yml)
npm run dist:linux                 # dist/desktop/foundry-touch-deck-<version>-x86_64.AppImage (+ latest-linux.yml)
```
`npm run sync` (part of each script) copies the version from `module/module.json` and the relay's dependencies into `desktop/package.json`; a test fails if they drift. Updates come from GitHub releases via `electron-updater` (`autoInstallOnAppQuit` is off: installing always waits for the user). The installer is unsigned; to sign it, add `azureSignOptions` (Microsoft Trusted Signing) or certificate settings under `win:` in `desktop/electron-builder.yml`.

### Releasing
1. Bump `version` in `module/module.json`, run `npm run sync` in `desktop/`, and commit.
2. Tag and push: `git tag v<version> && git push origin v<version>`. A tag with a dash (`v0.11.0-beta.1`) is published as a pre-release: only installed copies with **Get beta versions early** pick it up, and Foundry's `latest` manifest link ignores it.

GitHub Actions (`.github/workflows/release.yml`) checks the tag matches the version, runs the tests, builds `module.zip`, the portable zips, the Windows installer and the Linux AppImage (each on its own OS), and publishes them in one release with `SHA256SUMS.txt`. Foundry, The Forge and AMP install and update from:

`https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json`
