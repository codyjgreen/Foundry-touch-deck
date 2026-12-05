# Playing on The Forge (or another remote host)

The deck works when Foundry is hosted somewhere else: The Forge, a rented server, a friend's machine, or AMP. Nothing runs on the host except the module files. The connection to the deck goes through **your GM browser tab**.

## The two rules

### 1. Install the module from GitHub

On the host's Foundry setup screen, open **Add-on Modules**, click **Install Module**, and paste:

```
https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json
```

Don't use the relay's own Manifest URL (the `http://192.168.x.x:30500/module/module.json` one). That address is on your home network, and The Forge can't reach it. Updates arrive through Foundry's normal update check.

### 2. Run the relay on the same computer as your GM browser

The relay must run on the computer where you open Foundry as GM. Leave the module's **Relay URL** at `ws://127.0.0.1:30500/ws`.

Why: The Forge uses HTTPS. Browsers only let an HTTPS page open a plain `ws://` connection to the same computer (`127.0.0.1`). So the module in your browser tab can reach a relay on your own computer, but not one on another machine.

Use **Chrome, Edge or Firefox** for the GM tab. If Chrome asks about local network access, click **Allow**.

## Setting it up

1. Install the relay on your GM computer (see [Installing](Installing.md)).
2. Install the module on The Forge from the GitHub address above, and enable it in your world.
3. On the same GM computer, open your Forge world in the browser and log in as GM.
4. Open the deck on your tablet and pair (see [First run and pairing](First-run-and-pairing.md)). The **Foundry wants to connect** bar shows your Forge address, for example `https://yourname.forge-vtt.com`. Tap **Allow** if it matches.

## Good to know

- Your tablet must be on the same Wi-Fi as your GM computer. Remote players never connect to the relay.
- Everything the deck shows comes from your browser's copy of the world, so it adds no load to The Forge.
- Actions that change the world (doors, lights, HP) take one trip over the internet. The deck shows the result straight away anyway.
- Token art stored on The Forge's asset library goes through the relay's picture cache automatically.
- If your GM computer goes to sleep or you close the Foundry tab, the deck shows **Waiting for Foundry** and reconnects by itself when you're back.
- Only one browser connects: the one Foundry treats as the active GM. If you have an assistant GM logged in elsewhere, see [Troubleshooting](Troubleshooting.md#the-deck-says-waiting-for-foundry).

## What won't work

- Running the relay on a different computer from your GM browser (for example on a home server while you play on a laptop). The browser blocks it.
- Opening Foundry as GM on the tablet itself and expecting the deck to connect. The GM browser must be on the relay computer.
- Using the deck from outside your home network. The relay only answers devices on your local network. When travelling, use a phone hotspot or a VPN such as Tailscale so both devices are on the same network.
