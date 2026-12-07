# Troubleshooting

## Start with the status page

Tap the **world name** (or the dot beside it) in the deck's header. A small yellow mark on the dot means something needs attention: taps waiting to be sent, or an error in the last 10 minutes. The **Status** page shows:

- whether the deck reaches the relay, and the relay reaches Foundry, with the delay;
- the deck, relay and module versions, with a note when they don't match (update the one that's behind, see [Updating](Updating.md));
- which optional modules Foundry has active;
- every key that says **Missing**, and why;
- **Activity**: the last few hundred things the deck did, newest first. Each tap that changes something, every failure with Foundry's reason, connection drops, held taps. Switch to **Problems** to see only what went wrong. It's kept when you reload the page.

### Get a debug report

On the Status page, under **Activity**, tap **Copy report** (or **Download report** on a device that can't copy). The report is plain text with everything needed to look into a problem: versions, connection, the scene you're viewing, the party and where it came from, Foundry's active modules and recent failures, the relay's connection history, keys that can't find their target, and the activity list. It never includes your PIN, secrets or network addresses, and it leaves out user names and the code locations of Foundry errors unless you tick **Include user names and code locations** (only worth it if the developer asks). Paste it into a bug report or a message.

Then find your problem below.

## Installing

### Windows says "Windows protected your PC"

The installer and the portable start file aren't code-signed yet, so Windows SmartScreen warns about them. Click **More info**, then **Run anyway**.

### The Mac won't open the start file

The first time, right-click **Start Foundry Touch Deck.command** and choose **Open**, then confirm. After that, a double-click works.

### The installed app says "The relay isn't running"

The most common reason is that another copy of the relay is already using port 30500, usually the portable version in a console window. Close that window, then click **Try again**.

The portable version shows the same problem as **Port 30500 is already in use**. Close the other copy (check the tray for the installed app) and start it again.

If you need a different port, change `"port"` in `config.json` in your settings folder (see [Installing](Installing.md#where-your-settings-are-kept)), restart the relay, and change the module's **Relay URL** to match.

### There's no tray icon on Linux

Your desktop needs tray support. On GNOME, install the AppIndicator extension. Until then, run the AppImage again to bring the window back.

### The Linux AppImage won't start

- **"AppImages require FUSE to run":** install FUSE 2. On Ubuntu 24.04 and later run `sudo apt install libfuse2t64`, on Ubuntu 22.04 or Debian `sudo apt install libfuse2`, on Fedora `sudo dnf install fuse fuse-libs`.
- **"The SUID sandbox helper binary was found, but is not configured correctly":** start it with `--no-sandbox`, or use the portable ZIP.

More in [Installing on Linux](Installing-on-Linux.md#if-the-appimage-wont-start).

### The tablet can't reach a Linux computer

If the firewall is on, allow port 30500 from your home network. See [Installing on Linux](Installing-on-Linux.md#let-your-tablet-in-firewall).

## Connecting the tablet

### The header says "Relay offline" or "Connecting to the relay…"

The tablet can't reach the relay.

1. Check the relay is running (the app window or tray icon, or the portable console window).
2. Check the tablet is on the **same Wi-Fi** as the GM computer. Guest networks often block devices from seeing each other.
3. On Windows, allow the relay through the firewall on **Private networks**. If you clicked Cancel the first time, open **Windows Security > Firewall & network protection > Allow an app through firewall** and tick **Private** for Foundry Touch Deck (or Node.js for the portable version).
4. Make sure your Wi-Fi is set as a **Private** network in Windows, not Public.
5. If the address stopped working after a while, your computer's IP address may have changed. Use the address **by computer name** instead (`http://your-computer.local:30500`). The relay window shows it.
6. If the **computer name** address doesn't open (some routers and Android devices don't support `.local` names), use the **number** address from the relay window instead, like `http://192.168.0.42:30500`. If your computer has more than one network (Wi-Fi and a cable, or a VPN), the QR code may show the wrong one: try each address the window lists until one works.

### The PIN doesn't work

- Check you're typing the PIN shown in the relay window right now.
- After 5 wrong tries, that device is locked out for a while, and the wait doubles each time. Wait and try again.

### "Session expired — enter the PIN again"

Sessions last 30 days (you can change this with `"sessionDays"` in `config.json`). Enter the PIN again. This also happens to every device if someone deleted `secret.json` to sign everyone out.

### Signing everyone out, or after a PIN leaks

Changing the PIN stops **new** sign-ins with the old one, but screens that are already signed in stay signed in. To sign out one screen, use **Status › Screens** on the GM screen (or **Hold: sign out this screen** on the screen itself). To sign out **every** screen at once:

1. Close the relay (quit the app, or close the portable console window).
2. In your settings folder, delete `secret.json`. Change the PIN too if it leaked.
3. Start the relay again. Every screen asks for the PIN again.

### The page says "Unknown host name"

You opened the deck with a name the relay doesn't recognise. Use the address the relay window shows. To use your own name, add it to `"allowedHosts"` in `config.json` and restart the relay.

## Connecting Foundry

### The deck says "Waiting for Foundry"

The tablet reaches the relay, but Foundry isn't connected.

1. Open your world as **GM** in a browser **on the computer running the relay**. A browser on another computer can't connect.
2. Check **Foundry Touch Deck** is enabled in **Manage Modules**.
3. If Chrome asks about local network access or other apps and services on this device, click **Allow**.
4. If Foundry asks to pair, tap **Allow** in the **Foundry wants to connect** bar on the deck.
5. In **Configure Settings > Foundry Touch Deck**, check **Enable Touch Deck bridge on this browser** is on, and **Relay URL** is `ws://127.0.0.1:30500/ws` (unless you changed the port).
6. Only one GM browser connects: the one Foundry treats as the active GM. If two GMs are logged in and the deck keeps waiting, try again with only the GM on the relay computer logged in.

On The Forge, also see [Playing on The Forge](Playing-on-The-Forge.md).

### I accidentally tapped Deny

Reload the Foundry tab. Foundry asks again, and you can tap **Allow**.

### Foundry says "the relay rejected the bridge secret"

If the saved secret is simply out of date (for example after the relay's settings were reset), Foundry clears it and asks to pair again by itself. If you still see this message, check:

- The Foundry tab is on **the same computer as the relay**. The relay refuses Foundry from any other computer.
- Pairing isn't turned off. If you set `"pairing": false` in `config.json`, either paste the bridge secret into the module settings, or set it back to `true` and restart the relay.

Then reload the Foundry tab.

### It worked, then stopped

If the GM computer went to sleep or the Foundry tab closed, the deck shows **Waiting for Foundry** and reconnects by itself once you're back. Keep the GM computer awake during play.

If the Wi-Fi drops for a moment, taps that change the game and **never reached Foundry** are held and sent when Foundry is back. Taps older than 90 seconds are dropped rather than sent late (long enough to cover reloading Foundry on a big world), and so are taps made for a different moment: if what the tap depends on has changed in Foundry meanwhile (the scene for a door or light, the turn for Next turn, the targets for damage, the selected tokens for token keys and macros). Music, pause and time taps always go through. Foundry checks this too before it acts. **Discard** drops them straight away.

If the connection drops **after** a tap was sent but before Foundry answered, the deck can't know whether it happened, so it never sends it again by itself. It says "Check Foundry: it may have happened": look at Foundry, then tap again only if it didn't.

## Using the deck

### A key shows a red message, or does nothing

The deck shows Foundry's reason at the top. Common ones:

| Message | What to do |
|---|---|
| **Select a token first** | Select a token in Foundry, tap a token key, or pick one on the Token tab. |
| **No targets** / **Target a token first** | Press and hold a token in the Token tab's picker or combat tracker to target it. |
| **No active combat** | Start a combat first. |
| **Macro not found** | The macro was deleted or renamed. Edit the key and pick it again. |
| **Foundry did not answer in time** | Foundry was busy, or a dialog is waiting on the GM screen. Look at the Foundry tab. |
| **Hold to confirm** | This key needs a press and hold. |

The full list is in the guide: [A key shows a red message](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/docs/BUILD-YOUR-DECK.md#a-key-shows-a-red-message-or-does-nothing).

### A key has a "Missing" tag

It can't find what it points at on the scene you're viewing: a token, light group, playlist or macro. It may be on another scene, or renamed or deleted. Edit the key and pick it again. The **Status** page says why for each one.

### The Party tab is empty or wrong

Choose the party yourself: **Deck > Edit deck > Add pages ▾ > Suggested pages > Choose the party…** (or the **Party** step when the setup wizard opens). Your choice is saved in the world and used on every scene. Without a choice, the deck uses the characters assigned to players (**Settings > Users >** the player **> Character**), then player-owned characters, and as a last resort the character tokens on the scene you're viewing. See [Who counts as the party](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/docs/BUILD-YOUR-DECK.md#8-who-counts-as-the-party).

### The Scene tab shows the wrong scene

It follows the scene you're **viewing** in Foundry, not the one your players are on. Switch scenes in Foundry, or use **Scene > Scenes > View** on the deck.

### The deck switched pages by itself

That page is linked to the scene that just came up (it has a pin icon). Set **Follow scene** to **Off** on that device, or remove the page's link.

### More deck problems

The guide's [Troubleshooting](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/docs/BUILD-YOUR-DECK.md#13-troubleshooting) section covers macros, missing page tabs, Undo, and edits that didn't save.

## Still stuck?

[Open an issue](https://github.com/codyjgreen/Foundry-touch-deck/issues) and include:

- your operating system, and whether you use the installed app or the portable version;
- the versions from the **Status** page;
- where Foundry is hosted (your computer, a home server, The Forge…);
- what the deck's header says;
- the **debug report** (Status page > **Copy report**), which covers most of the above.

Don't post your PIN or bridge secret.
