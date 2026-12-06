# Updating

There are two parts to keep up to date: the **relay** (on your GM computer) and the **Foundry module**. The deck page on your tablet comes from the relay, so it updates with it.

Keep them on the same version. The **Status** page (tap the connection dot in the header) shows the deck, relay and module versions, and warns you when they don't match. Update whichever one is behind.

Your PIN, pairing and deck layouts are kept in your settings folder, separate from the program, so updating doesn't touch them. Before a big update it's still worth a backup: on the Deck tab use **Edit deck › Add pages ▾ › Export layout** to save your layout to a file, or copy `decks.json` from the settings folder.

## The installed app (Windows and Linux)

The app checks GitHub for a new version shortly after it starts, then every 6 hours. When it finds one, it downloads it in the background.

**It never installs by itself.** You choose when:

1. When the download is ready, you get a notification, and the window's **Updates** section says the new version is downloaded and ready.
2. Click **Restart and update** in the window. Or right-click the tray icon and choose **Restart to update to** (followed by the version number).
3. The app restarts in a few seconds. The deck and Foundry reconnect on their own.

Best done between sessions.

Other buttons in the **Updates** section:

- **Check now** checks straight away.
- **What's new** opens the release notes on GitHub.
- **Get beta versions early**: tick this to receive test releases before everyone else. Leave it off if you want only finished releases.

On Linux, updates only work when you run the `.AppImage` file itself.

## The portable version

1. Download the new ZIP from the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest).
2. Close the old relay window.
3. Extract the new ZIP anywhere and start it as before.

You can delete the old folder. Your settings live in your user profile, not in that folder.

## The Foundry module

Foundry updates the module like any other:

1. On Foundry's setup screen, open **Add-on Modules**.
2. Click **Update** next to **Foundry Touch Deck** (or **Update All**).
3. Restart your world, or reload the GM browser tab.

This works on The Forge too, because you installed the module from the GitHub Manifest URL.

## After updating

- If the deck looks odd, reload the page on the tablet. A Home Screen app can be closed and opened again.
- Open the **Status** page and check that all three versions match.
