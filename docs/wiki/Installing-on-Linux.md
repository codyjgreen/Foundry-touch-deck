# Installing on Linux

Touch Deck runs on Linux the same way it does on Windows. You put the **relay** on the computer where you play Foundry as GM, and your tablet connects to it over Wi-Fi.

Tested on Ubuntu 24.04 and 26.04. Other 64-bit (x86_64) distributions such as Fedora, Mint, Pop!_OS and Debian work the same way.

You have two choices:

| | App (AppImage) | Portable (ZIP) |
|---|---|---|
| Best for | A desktop you play on every week | Trying it out, or a computer without a tray |
| Runs | In the tray, in the background | In a terminal you keep open |
| Starts when you log in | Yes, one tick box | No |
| Updates | Offers them for you | Download the new ZIP |

Both keep your PIN and deck layouts in `~/.config/foundry-touch-deck`, so you can switch between them any time. Only run one at a time.

---

## Option A: the app (AppImage)

### 1. Download it

Go to the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest) and download `foundry-touch-deck-<version>-x86_64.AppImage`.

### 2. Make it runnable

In a terminal, in the folder you downloaded it to:

```bash
chmod +x foundry-touch-deck-*-x86_64.AppImage
```

Or right-click the file, choose **Properties**, and turn on **Allow executing file as program** (the wording depends on your desktop).

### 3. Start it

Double-click it, or run:

```bash
./foundry-touch-deck-*-x86_64.AppImage
```

A window opens with the **deck address**, a **PIN** and a **QR code**. You're ready for [Step 2: the Foundry module](#step-2-install-the-foundry-module).

### 4. Optional: start it when you log in

In the app window, tick **Start when I log in**.

Tip: move the AppImage somewhere permanent first, such as `~/Applications`. If you move it afterwards, untick and re-tick the box.

### If the AppImage won't start

| What you see | Fix |
|---|---|
| `AppImages require FUSE to run` or `dlopen(): error loading libfuse.so.2` | Install FUSE 2. Ubuntu 24.04 and later: `sudo apt install libfuse2t64`. Ubuntu 22.04 and Debian: `sudo apt install libfuse2`. Fedora: `sudo dnf install fuse fuse-libs`. |
| `The SUID sandbox helper binary was found, but is not configured correctly` | Start it with `./foundry-touch-deck-*-x86_64.AppImage --no-sandbox`. Or use the portable version, which doesn't need a sandbox. |
| No tray icon (GNOME) | Install the **AppIndicator and KStatusNotifierItem Support** extension. Until then, run the AppImage again to bring its window back. Ubuntu already includes it. |
| Nothing happens at all | Run it from a terminal to see the message, then check [Troubleshooting](Troubleshooting.md). |

---

## Option B: the portable version (ZIP)

Nothing to install, and no FUSE or tray needed. It brings its own copy of Node.js.

### 1. Download and extract it

Download `foundry-touch-deck-linux-x64.zip` from the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest), then extract it:

```bash
unzip foundry-touch-deck-linux-x64.zip
```

Use `unzip` (or your file manager). Some other tools drop the "runnable" setting from the files.

### 2. Start it

```bash
cd "Foundry Touch Deck"
./start-foundry-touch-deck.sh
```

The terminal shows:

```
Foundry Touch Deck relay
Deck (iPad / any browser):  http://192.168.1.50:30500
Or by computer name:        http://yourcomputer.local:30500
Deck PIN: 123456
```

and a QR code. **Keep this terminal open while you play.** Closing it stops the relay.

---

## Step 2: install the Foundry module

This is the same on every computer:

1. On Foundry's setup screen, open **Add-on Modules**, then **Install Module**.
2. Paste this into **Manifest URL** and click **Install**:
   ```
   https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json
   ```
3. Launch your world. Open **Game Settings**, then **Manage Modules**, tick **Foundry Touch Deck**, and save.
4. Log in as GM in **Chrome, Chromium, Edge or Firefox on this same Linux computer**.

Then follow [First run and pairing](First-run-and-pairing.md) to connect your tablet.

---

## Let your tablet in (firewall)

Most desktop Linux installs don't block it, so try the tablet first. If the tablet can't open the deck address, allow port 30500 from your home network:

**Ubuntu, Mint, Pop!_OS (ufw)**

```bash
sudo ufw allow from 192.168.0.0/16 to any port 30500 proto tcp
```

**Fedora (firewalld)**

```bash
sudo firewall-cmd --add-port=30500/tcp --permanent
sudo firewall-cmd --reload
```

If your network uses `10.x.x.x` addresses, put `10.0.0.0/8` in place of `192.168.0.0/16`.

---

## Good to know

- **Settings folder:** `~/.config/foundry-touch-deck`. The main file is `config.json`, which holds the PIN and the port.
- **Port already in use:** the relay says `Port 30500 is already in use`. Another copy is running, either the app in the tray or a portable terminal. Close it first.
- **Different port:** change `"port"` in `config.json`, restart the relay, and set the module's **Relay URL** to match, for example `ws://127.0.0.1:30600/ws`.
- **Snap or Flatpak browsers:** if Foundry can't reach `ws://127.0.0.1:30500`, try a browser from your distribution's own packages, or Firefox.
- **A Linux Foundry server:** the relay goes on the computer with **your GM browser**, not on the server. Only put it on the server if you also play from that computer's desktop.

## Uninstalling

- **App:** untick **Start when I log in**, quit from the tray, and delete the AppImage.
- **Portable:** delete the extracted folder.
- **Your PIN and layouts too:** `rm -r ~/.config/foundry-touch-deck`
