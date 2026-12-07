# Installing

You install two things: the **relay** on your GM computer, and the **Foundry module** in Foundry. Then you open the deck on your tablet (see [First run and pairing](First-run-and-pairing.md)).

In a hurry? The [Quick start](Quick-start.md) covers the usual path on one page. On Linux, go straight to [Installing on Linux](Installing-on-Linux.md).

## Before you start

- Install the relay on the computer where **you log in to Foundry as GM**. Not the Foundry server, unless that's also where you play.
- Your tablet or phone needs to be on the **same Wi-Fi** as that computer.
- You need Foundry VTT **v14**.

## Step 1: get the relay

There are two versions. Both run the same relay and keep your PIN, pairing and deck layouts in the same settings folder, so you can switch between them any time. Just don't run both at once.

| | Installed app | Portable version |
|---|---|---|
| Computers | Windows, Linux | Windows, Mac, Linux |
| Install | One-click installer (Windows), AppImage (Linux) | Extract a ZIP, nothing to install |
| Runs | In the tray, in the background | In a console window you keep open |
| Start with your computer | Yes, one tick box | No |
| Updates | Downloads them for you, installs when you click | Download the new ZIP yourself |

If you're on Windows or Linux, the installed app is the easiest.

### Installed app on Windows

1. Go to the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest) and download `foundry-touch-deck-setup-<version>.exe`.
2. Run it. It installs for your user only, so you don't need an admin password. It starts the app when it's done.
3. Windows may show **"Windows protected your PC"**. This is because the installer isn't code-signed yet. Click **More info**, then **Run anyway**.
4. If Windows Firewall asks, allow **Private networks**. Without this, your tablet can't reach the relay.

### Installed app on Linux

1. Download `foundry-touch-deck-<version>-x86_64.AppImage` from the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest).
2. Make it runnable: `chmod +x foundry-touch-deck-*-x86_64.AppImage`
3. Run it.

If it doesn't start (FUSE, sandbox or tray messages), or your tablet can't reach it, see **[Installing on Linux](Installing-on-Linux.md)**. That page has every step, the firewall commands and fixes for common errors.

### The app window and tray

When the app starts, a window shows:

- **Connect the iPad**: a QR code, the deck address, the address by computer name (it keeps working if your IP address changes), and the **Deck PIN**. Buttons: **Copy address** and **Open the deck here**.
- **Foundry**: whether Foundry is connected yet.
- **Updates**: see [Updating](Updating.md).
- **This computer**: **Start with Windows** (on Linux, **Start when I log in**), the settings folder, **Restart relay**, **Open settings folder** and **Quit**.

<!-- screenshot: the installed app's status window with the QR code and PIN -->

Closing the window does **not** stop the relay. It keeps running in the tray (the icons next to the clock). Click the tray icon to open the window again. Right-click it for a menu with **Show status, PIN and QR code**, **Open the deck in this browser**, **Copy deck address**, **Check for updates**, **Start with Windows**, **Restart relay**, **Open settings folder** and **Quit Foundry Touch Deck**.

Tick **Start with Windows** (or **Start when I log in**) and the relay starts in the tray each time you log in, without opening the window.

### Portable version (Windows, Mac or Linux)

1. Go to the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest) and download the ZIP for your computer:
   - Windows: `foundry-touch-deck-win-x64.zip`
   - Mac with Apple Silicon (M1 and later): `foundry-touch-deck-mac-arm64.zip`
   - Intel Mac: `foundry-touch-deck-mac-x64.zip`
   - Linux: `foundry-touch-deck-linux-x64.zip`
2. Extract it anywhere: your Desktop, a Documents folder, a USB stick.
3. Start it:
   - **Windows:** double-click **Start Foundry Touch Deck.bat**. If Windows says **"Windows protected your PC"**, click **More info**, then **Run anyway**. If the firewall asks about Node.js, allow **Private networks**.
   - **Mac:** the first time, right-click **Start Foundry Touch Deck.command** and choose **Open**. After that, a double-click works.
   - **Linux:** extract it with `unzip`, then run `./start-foundry-touch-deck.sh` from the extracted folder. See [Installing on Linux](Installing-on-Linux.md#option-b-the-portable-version-zip).
4. A console window opens. It shows the deck address, the address by computer name, the **Deck PIN**, the module's Manifest URL and a QR code. **Keep this window open while you play.** Closing it stops the relay.

The portable version brings its own copy of Node.js, so you don't need to install anything else.

## Step 2: install the Foundry module

1. On Foundry's setup screen, open **Add-on Modules** and click **Install Module**.
2. In **Manifest URL**, paste:
   ```
   https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json
   ```
3. Click **Install**.
4. Launch your world. As GM, open **Game Settings**, then **Manage Modules**, tick **Foundry Touch Deck** and save.
5. Log in as GM in a browser **on the computer running the relay**. Chrome, Edge and Firefox all work.

Foundry's **Update** button keeps the module current from then on.

### Another option for home servers

The relay also serves the module itself. The portable version prints its address as **Install module (Manifest URL)**, for example `http://192.168.1.50:30500/module/module.json`. You can paste that into Foundry instead of the GitHub address. This only works if your Foundry server can reach the relay's computer, for example a self-hosted or AMP server on your home network. On The Forge or any other remote host, use the GitHub address (see [Playing on The Forge](Playing-on-The-Forge.md)).

### Module settings

You normally don't need to change these. They're in **Configure Settings**, under **Foundry Touch Deck**, and only the GM sees them:

| Setting | What it does |
|---|---|
| **Enable Touch Deck bridge on this browser** | Turn this on for the browser on the computer that runs the relay. Only the active GM's browser connects. |
| **Relay URL** | Normally `ws://127.0.0.1:30500/ws`. Leave it alone unless you changed the relay's port. |
| **Bridge secret** | Leave it empty and pair from the deck instead (see [First run and pairing](First-run-and-pairing.md)). Or paste the secret from the relay's `config.json`. It's stored only in this browser. |
| **Use Midi-QOL for attacks (D&D 5e)** | When Midi-QOL is active, attack buttons run the full Midi workflow. |
| **Default group roll** | The Monk's TokenBar request used when a deck key doesn't name one. |

## Step 3: connect your tablet

Go to [First run and pairing](First-run-and-pairing.md).

## Where your settings are kept

Your PIN, pairing, deck layouts and settings live in one folder in your user profile. The installed app and the portable version share it:

| Computer | Folder |
|---|---|
| Windows | `%APPDATA%\FoundryTouchDeck` |
| Mac | `~/Library/Application Support/FoundryTouchDeck` |
| Linux | `~/.config/foundry-touch-deck` |

In the installed app, **Open settings folder** takes you there. The main file is `config.json`. It holds the PIN, the port (30500 unless you change it) and the bridge secret.

Because the folder is separate from the program, updating or reinstalling never loses your layouts.

## Uninstalling

- **Installed app on Windows:** open **Settings**, then **Apps**, find **Foundry Touch Deck** and uninstall it. Your settings folder is kept.
- **Installed app on Linux:** quit it from the tray and delete the AppImage. If you ticked **Start when I log in**, untick it first.
- **Portable version:** delete the extracted folder.

To remove your PIN and layouts too, delete the settings folder above.

## For tinkerers: run from source

If you'd rather run the relay from the source code, see [Run from source](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/README.md#run-from-source) in the README.
