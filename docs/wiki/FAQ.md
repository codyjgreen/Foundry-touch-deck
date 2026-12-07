# FAQ

## Do my players need to install anything?

No. Only the GM installs the relay and enables the module. Players never connect to the relay.

## Does it cost anything, or need an account?

No. It's open source and runs on your own computer and Wi-Fi. There's no account and nothing in the cloud.

## Which tablets and browsers work?

Any device with a modern browser on your Wi-Fi: iPad, iPhone, Android tablets and phones, or another computer. Add it to your Home Screen to run it full screen (see [First run and pairing](First-run-and-pairing.md#5-make-it-an-app-recommended)).

For the **GM browser** on the relay computer, use Chrome, Edge or Firefox.

## Can I use more than one tablet?

Yes. Sign in on as many devices as you like with the same PIN. They all share the same deck layout, and an edit on one shows up on the others straight away. Use **device profiles** if you want each device to show different pages (see [Building your deck](Building-your-deck.md#different-pages-on-different-devices)).

## Which game systems are supported?

D&D 5e (dnd5e 6.x) and Pathfinder 2e (pf2e 8.x) have full support. Any other system gets a simpler version: HP from the token's bar 1, items as "Use" buttons, macros, and the full Scene and Journals tabs.

## Which Foundry versions work?

Foundry VTT v14.

## Does it work with The Forge?

Yes. Install the module from the GitHub Manifest URL and run the relay on the same computer as your GM browser. See [Playing on The Forge](Playing-on-The-Forge.md).

## Can I run the relay on my Foundry server instead of my laptop?

Only if you also open Foundry as GM in a browser on that same server. The module runs in your GM browser tab and can only reach a relay on the same computer.

## Does it work on Linux?

Yes. There's an installed app (AppImage) and a portable ZIP for 64-bit Linux. See [Installing on Linux](Installing-on-Linux.md).

## Can I draw on the map from the tablet?

Yes. Use **Scene > Sketch**. Your lines, a fading laser pointer and even new walls and doors appear on the map in Foundry for everyone. See [Touch Sketch](Touch-Sketch.md).

## Is there a Mac app?

There's no installed app for Mac yet. Use the portable version (`-mac-arm64` for Apple Silicon, `-mac-x64` for Intel Macs). See [Installing](Installing.md#portable-version-windows-mac-or-linux).

## Why does Windows say "Windows protected your PC"?

The installer isn't code-signed yet, so Windows SmartScreen doesn't recognise it. Click **More info**, then **Run anyway**.

## Can I switch between the installed app and the portable version?

Yes. They share the same settings folder, so your PIN, pairing and layouts carry over. Just don't run both at once.

## Where are my layouts saved?

On the relay, in your settings folder (see [Installing](Installing.md#where-your-settings-are-kept)), in a `worlds` folder with one file per Foundry world. Not on the tablet. To keep a copy, use **Edit deck > Layout file ▾ > Export layout**.

## I run more than one world. Does each get its own deck?

Yes. Each Foundry world has its own pages, keys, moods and hotbar. When you open another world in Foundry, the tablet switches to that world's deck by itself, so you never see keys for another world's macros, music or scenes. The first time you open a world, the deck offers to set itself up for it, or to **start from another world's deck** as a copy. Going back to a world brings its deck back as you left it.

If you used the deck before version 0.14.2, your layout stays with the world you first set it up in. Your other worlds start fresh and can copy it.

## How do I change the PIN?

1. Quit the relay.
2. Open your settings folder (in the installed app, **Open settings folder**).
3. Edit `config.json` and change the `"pin"` value.
4. Start the relay again.

To sign out every device at once, delete `secret.json` in the same folder and restart the relay.

## Is it safe?

The deck is built for a trusted home network:

- Devices sign in with a 6-digit PIN. Wrong guesses are rate-limited. Treat the PIN like a GM password: anyone with it can control your game, including running your macros.
- The relay only answers devices on your local network, and only accepts Foundry from the same computer.
- The deck can only do a fixed list of actions. It never runs code you didn't write as a macro.
- Only tap **Allow** on a **Foundry wants to connect** request if the address shown is your Foundry.
- Traffic on your Wi-Fi isn't encrypted. At a convention or hotel, use your phone's hotspot or a VPN such as Tailscale.

Details: [SECURITY.md](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/SECURITY.md).

## Can I play from outside my home?

The relay only answers devices on your local network. Put the tablet and the GM computer on the same network, for example a phone hotspot, or join both to a VPN such as Tailscale.

## Can I try it without Foundry?

If you run from source, yes: `npm run demo` connects the deck to a fake world. See the [README](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/README.md#run-from-source).

## Where do I report a bug or ask for a feature?

[GitHub issues](https://github.com/codyjgreen/Foundry-touch-deck/issues). Security problems: please use GitHub's private vulnerability reporting instead (see [SECURITY.md](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/SECURITY.md)).
