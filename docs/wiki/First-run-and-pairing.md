# First run and pairing

This page takes you from "installed" to "connected". You need the relay running and the module enabled first (see [Installing](Installing.md)).

You only pair once per GM browser. After that, the deck connects by itself.

## 1. Start everything on the GM computer

1. Start the relay (the installed app, or the portable version's start file). Its window shows the deck address, the **Deck PIN** and a QR code.
2. In a browser **on the same computer**, open your world in Foundry and log in as **GM**.
3. Make sure **Foundry Touch Deck** is enabled in **Manage Modules**.

## 2. Open the deck on your tablet

1. Put the tablet on the **same Wi-Fi** as the GM computer.
2. Point the tablet's camera at the QR code in the relay window and tap the link that appears. Or type the deck address into the browser, for example `http://192.168.1.50:30500`.
3. The deck asks you to **Enter the PIN shown in the relay window**. Type the PIN and tap the arrow.

<img src="images/pairing-phone.png" width="320" alt="The deck's sign-in screen on a phone: a number pad and the PIN being typed">

You stay signed in on that device for 30 days.

Any browser works: an iPad, an Android tablet, a phone, a second laptop, or another tab on the GM computer. Every device you sign in with shows the same deck layout.

## 3. Approve Foundry

The first time, Foundry doesn't know the relay's secret yet, so it asks the deck for permission:

1. In Foundry you see a message: **Touch Deck: open the deck on your iPad (or any browser) and tap Allow to connect this Foundry.**
2. On the deck, a bar appears at the top: **Foundry wants to connect**. It shows the web address the request came from, and the GM, world and system it says it is.
3. Check that the address is **your Foundry server**. Then tap **Allow**. (Tap **Deny** if you don't recognise it.)
4. Chrome may ask whether the page can access other apps and services, or devices on your local network. Click **Allow**. Firefox doesn't ask.

Foundry shows **Touch Deck paired with the relay.** The secret is stored only in that GM browser, so your players never see it.

<!-- screenshot: the "Foundry wants to connect" bar on the deck with Allow and Deny -->

## 4. Check it's connected

Look at the deck's header, top left:

| Header says | Meaning |
|---|---|
| Your world's name | Everything is connected. |
| **Waiting for Foundry: log in as GM with the module on** | The tablet reaches the relay, but Foundry isn't connected yet. |
| **Connecting to the relay…** or **Relay offline** | The tablet can't reach the relay. |

For anything but your world's name, see [Troubleshooting](Troubleshooting.md).

Tap the **world name** in the header to open the **Status** page. It shows each connection, the versions of the deck, relay and module, which optional modules were found, and an activity log you can copy as a debug report.

## 4b. Let the setup wizard build your first pages

The first time the deck connects to Foundry with an empty deck, the **setup wizard** opens by itself (later, it's under **Deck > Edit deck > Add pages ▾ > Suggested pages**). It has four short steps:

1. **Your world**: what it found (scenes, playlists, macros, tables) and which optional modules are active, with what each one adds. It also lists popular modules that would add more, like FXMaster for weather or JB2A for spell effects.
2. **Party**: tick who's in the party. Party rolls, rests and the Party tab use this, on every scene.
3. **Pages**: tick the pages you want: combat, music, macros, a page for each scene with lights or doors, party checks, table tools, weather, spell effects (with JB2A), loot and rewards (Item Piles, TokenBar, Break Time), Token FX, table extras (Common Display, title cards, Syrinscape) and your moods.
4. **Check**: rename them, then **Make pages**. They're added after your own pages, and one **Undo** takes them all back.

When you open the deck in a world it hasn't been set up for, a **New world** banner offers the wizard again. **Not now** hides it for that world.

## 5. Make it an app (recommended)

Adding the deck to your Home Screen hides the address bar and runs it full screen.

**iPad or iPhone with Safari:**

1. Tap **Share** in the toolbar (or **•••**, then **Share**).
2. Tap **Add to Home Screen**. Keep **Open as Web App** on.
3. Open **Touch Deck** from your Home Screen.

**Chrome on iPad:** tap the Share icon at the right of the address bar, then **Add to Home Screen**.

The deck reminds you once on Apple devices. Tap **Got it** to hide the reminder.

Good to know:

- The Home Screen app has its own storage, so enter the PIN once more.
- Add it from the address **by computer name** (it looks like `http://your-computer.local:30500`). The relay window shows it. That address keeps working if your computer's IP address changes, so the icon won't break.

## If you'd rather not pair

You can paste the bridge secret into Foundry instead. Open the relay's `config.json` (in the installed app, **Open settings folder**), copy the `bridgeSecret` value, and paste it into **Configure Settings > Foundry Touch Deck > Bridge secret**.

If the relay's settings are ever reset, Foundry simply asks to pair again.

Once you've paired, you can turn pairing requests off completely for extra safety: set `"pairing": false` in `config.json` and restart the relay.

## Next

- [Using the deck](Using-the-deck.md): what each tab does.
- [Building your deck](Building-your-deck.md): make your first page. The quickest start is **Set up the deck** on the Deck tab.
