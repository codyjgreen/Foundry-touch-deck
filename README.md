# Foundry Touch Deck

**Run Foundry VTT v14 from your iPad, phone or any browser.**

Foundry Touch Deck gives you a touch control panel laid out like a GM screen:
- big keys for combat, music, lights, doors and macros
- your party at a glance
- every roll with one-tap damage
- a sketch pad that draws on the map at the table

It runs on your own computer and Wi-Fi. There's no account, nothing in the cloud, and your players don't install anything. It works with Foundry hosted at home, on a server, or on The Forge.

**New here? Start with the [Quick start](docs/wiki/Quick-start.md). It takes about 10 minutes.**

![The deck on an iPad: a page of big colour-coded keys for combat, music, lights and macros, with the turn controls pinned along the bottom](docs/wiki/images/deck-tablet.png)

## What you can do

The deck has six tabs. Most of it works in an empty world with no setup.

| Tab | What it's for |
|---|---|
| **Deck** | Your own pages of big keys: start combat, set darkness, play music, run any macro. A **setup wizard** looks at your world and builds your first pages for you. |
| **Token** | The selected token's HP, AC, saves, skills and attacks, damage and heal, conditions, targeting, and the live combat tracker. |
| **Party** | Every player character at a glance, party rolls (you roll, or the players roll their own), Pause, the world clock and rests. |
| **Rolls** | Every roll made in Foundry, with one-tap damage, half, double or heal, group saves, and a dice tray. |
| **Scene** | Moods, **Touch Sketch**, doors, lights and darkness, music and ambient sounds, triggers, weather, effects and the scene list. |
| **Journals** | Read and search journals, open the rooms on this map, and show pages to your players. |

You can also pick from eight looks (GM screen, Parchment & Ink, Neon Terminal, Gothic Horror, High contrast and more), dark or light, and larger text.

### New: Touch Sketch

Draw on your tablet and it appears on the map in Foundry, so everyone at the table sees it.

- **Pen and marker** in eight colours and three sizes
- **Laser pointer** that fades away by itself
- **Ping** a spot for everyone
- **Eraser** that only touches your sketches
- **Walls:** draw a line and it becomes real walls, a door or a secret door
- **Traps:** with Trapwright on, pick a trap and tap the map to place it
- Pinch with two fingers to zoom and move around

Open it with **Scene > Sketch**. How to use it: [Touch Sketch](docs/wiki/Touch-Sketch.md).

### Works with your modules

Tagger, Monk's Active Tiles, Sequencer and JB2A, FXMaster, Monk's TokenBar, Item Piles and more. See [Optional modules](docs/wiki/Optional-modules.md).

**D&D 5e (6.x)** and **Pathfinder 2e (8.x)** have full support. Other systems get a simpler version (see [Supported game systems](docs/wiki/Using-the-deck.md#supported-game-systems)).

## Install

There are three pieces:
- the **relay**, a small program on your GM computer
- the **Foundry module**
- the **deck**, a web page your tablet opens from the relay

### 1. Get the relay

Put it on the computer where you log in to Foundry as GM. Download it from the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest):

| Your computer | Download | How to start it |
|---|---|---|
| **Windows** | `foundry-touch-deck-setup-<version>.exe` | Run it. If Windows says **"Windows protected your PC"**, click **More info**, then **Run anyway**. Allow **Private networks** if the firewall asks. |
| **Mac** | `foundry-touch-deck-mac-arm64.zip` (Apple Silicon) or `foundry-touch-deck-mac-x64.zip` (Intel) | Extract it, right-click **Start Foundry Touch Deck.command** and choose **Open**. |
| **Linux** | `foundry-touch-deck-<version>-x86_64.AppImage` | `chmod +x` the file, then run it. Full guide: **[Installing on Linux](docs/wiki/Installing-on-Linux.md)**. |
| **Any (no install)** | `foundry-touch-deck-win-x64.zip`, `-linux-x64.zip` or a Mac ZIP | Extract it and run the start file inside. It brings its own Node.js. |

A window opens with the deck address, a **PIN** and a **QR code**. More options: [Installing](docs/wiki/Installing.md).

### 2. Install the Foundry module

1. On Foundry's setup screen, open **Add-on Modules** and click **Install Module**.
2. Paste this Manifest URL and click **Install**:
   ```
   https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json
   ```
3. Open your world and enable **Foundry Touch Deck** in **Manage Modules**.
4. Log in as GM in a browser **on the same computer as the relay**.

### 3. Open the deck on your tablet

1. Put the tablet on the same Wi-Fi as your GM computer.
2. Scan the QR code with the tablet's camera, or type the address shown in the relay window.
3. Enter the PIN.
4. The deck shows **Foundry wants to connect**. Check that the address shown is your Foundry, then tap **Allow**. If your browser asks to allow access to your local network, click **Allow** there too.

When the header shows your world's name, you're connected. Step by step: [First run and pairing](docs/wiki/First-run-and-pairing.md).

## Playing on The Forge or another remote host

Foundry can live anywhere. Only two rules matter:

1. **Install the module from the GitHub Manifest URL above.**
2. **Run the relay on the same computer as your GM browser.** The module talks to the relay at `ws://127.0.0.1:30500/ws`. Use Chrome, Edge or Firefox.

Your players don't connect to the relay at all. More in [Playing on The Forge](docs/wiki/Playing-on-The-Forge.md).

## Help and guides

All guides are in the **[wiki](docs/wiki/Home.md)**:

- [Quick start](docs/wiki/Quick-start.md)
- [Installing](docs/wiki/Installing.md) and [Installing on Linux](docs/wiki/Installing-on-Linux.md)
- [First run and pairing](docs/wiki/First-run-and-pairing.md)
- [Using the deck](docs/wiki/Using-the-deck.md): a tour of every tab
- [Touch Sketch](docs/wiki/Touch-Sketch.md)
- [Building your deck](docs/wiki/Building-your-deck.md), and the full guide: [Build your deck](docs/BUILD-YOUR-DECK.md)
- [Updating](docs/wiki/Updating.md), [Troubleshooting](docs/wiki/Troubleshooting.md), [FAQ](docs/wiki/FAQ.md)

Found a bug or have an idea? [Open an issue](https://github.com/codyjgreen/Foundry-touch-deck/issues).

## Security in short

- Tablets sign in with a 6-digit **PIN**. Treat it like a GM password: anyone with it can control your game.
- The relay only answers devices on your local network, and only accepts Foundry from the same computer.
- Only tap **Allow** on a pairing request if the address shown is your Foundry server.
- Traffic on your Wi-Fi isn't encrypted. Use a network you trust.

Details below in [Security](#security), and in [SECURITY.md](SECURITY.md).

---

## For developers

### How it fits together

```
 GM's Chrome tab (Foundry on The Forge / AMP / anywhere)
   └─ foundry-touch-deck module ──ws://127.0.0.1:30500──┐
                                                         │  Node relay (your GM laptop)
 iPad Safari / any browser ──http://<laptop-ip>:30500 ───┘   serves the deck + routes messages
```

The module runs **inside the GM's browser tab** and connects out to the relay on the **same computer**. That works even when Foundry itself is hosted remotely over HTTPS: browsers allow `ws://127.0.0.1` from secure pages, and Chrome asks once for **local network access**. The iPad only talks to the relay over your LAN, so you don't need certificates or CORS setup. The message protocol is documented in [docs/PROTOCOL.md](docs/PROTOCOL.md).

### Run from source

1. Install **Node.js 20+** (from nodejs.org).
2. Set up the relay and web app:
   ```powershell
   git clone https://github.com/codyjgreen/Foundry-touch-deck foundry-touch-deck
   cd foundry-touch-deck
   npm install
   npm run build
   npm start
   ```
   The relay prints the **deck URL**, a **PIN**, the module's Manifest URL and a QR code. When run from source, settings are saved in `relay/data/config.json`, along with the bridge secret. (Set `FTD_DATA_DIR` to use another folder; the installed and portable versions use the settings folder in your user profile.)
   The first time, Windows Firewall asks whether to allow Node on **private networks**. Allow it, otherwise the iPad can't connect.

You can try the deck without Foundry: run `npm start` in one terminal and `npm run demo` in another. The demo connects the real module code to a fake world.

### Development

```
npm test           # relay unit tests + end-to-end tests against a fake Foundry
npm run test:visual         # screenshot checks of the main screens at six screen sizes (Playwright)
npm run test:visual:update  # accept the current screens as the new golden pictures
npm run dev:web    # Vite dev server with hot reload (proxies to a relay on :30500)
npm run demo       # fake Foundry world connected to your relay
npm run package:module -- <owner>/<repo>   # dist/module.zip + module.json for a GitHub release
npm run package:portable                   # the portable zips
scripts/deploy-module.sh <Data/modules/foundry-touch-deck> [owner:group]   # copy into a local server
```

For a self-hosted or AMP server on the same machine, `deploy-module.sh` copies the module into place (using `sudo` when the folder belongs to another user). Afterwards press F5 in the Foundry tab. For example, with AMP:
`scripts/deploy-module.sh /home/amp/.ampdata/instances/<INSTANCE>/foundry-vtt/data/Data/modules/foundry-touch-deck amp:amp`

Open `http://<relay>:30500/preview.html` to see the deck at iPad landscape, iPad portrait and phone sizes at once. Add `?only=phone` to show a single size.

Layout: `module/` (Foundry module), `relay/` (Express + ws), `web/` (Preact + Tailwind; builds into `relay/public`), `desktop/` (installed app), `test/` (fake Foundry + end-to-end tests), `docs/PROTOCOL.md`.

### Visual checks

`npm run test:visual` builds the deck, starts the relay and the demo world on port 39217 (each on a temporary copy of `test/visual/fixture`), signs in with the test PIN and compares Deck, Token, Scene, Party, Rolls, the Status drawer and the login screen with golden pictures at 360x800, 915x412, 768x1024, 1366x768, 2560x1080 and 412x915 at Large text. It also checks that nothing scrolls sideways, the login keypad fits, menus stay on screen at 320px and the main tabs are at least 44px. It is not part of `npm test`; the "Visual checks" workflow runs it on every push and pull request and uploads the differing pictures (`visual-diffs`) when it fails. The first time, run `npx playwright install chromium`.

Goldens live in `test/visual/__screenshots__/<os>/`. Only `linux` is committed, because that is what CI compares; on Windows or macOS the picture check is skipped until you run `npm run test:visual:update` to make local ones (ignored by git), and the layout checks run either way. When a change is meant to alter a screen, make new Linux goldens: run `npm run test:visual:update` on Linux or in WSL (Ubuntu 24.04, as in CI), or run the "Visual checks" workflow by hand with "update" ticked and commit the files from its `visual-goldens` artifact. Up to 1% of pixels may differ (`maxDiffPixelRatio` in `test/visual/playwright.config.mjs`).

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

### Security

Details and how to report problems are in [SECURITY.md](SECURITY.md).

- Deck devices sign in with a **PIN** (rate-limited per device and globally). Sessions are signed and last 30 days.
- The relay only answers LAN addresses and host names that belong to this computer, which blocks DNS-rebinding attacks. The Foundry bridge must run on the same computer.
- **Pairing prompts show the requesting web address.** Only tap Allow if it's your Foundry server. After pairing you can set `"pairing": false` in the config.
- The deck runs a fixed list of actions, never arbitrary code. Journal and biography HTML (which players can write) is cleaned with DOMPurify, and a strict Content-Security-Policy blocks scripts.
- Traffic on your network isn't encrypted, so use a trusted Wi-Fi (or a phone hotspot / Tailscale when travelling).

To change the PIN, edit `config.json` in the settings folder (`%APPDATA%\FoundryTouchDeck`, `~/Library/Application Support/FoundryTouchDeck` or `~/.config/foundry-touch-deck`; `relay/data/` when run from source) and restart the relay. To sign out every device, delete `secret.json` next to it. To open the deck by a custom host name, add it to `"allowedHosts"`.
