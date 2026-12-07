# Quick start

From nothing to running Foundry from your tablet in about 10 minutes.

**You need:**
- Foundry VTT **v14**
- The computer you play Foundry on as GM (Windows, Mac or Linux)
- A tablet or phone on the **same Wi-Fi** as that computer

---

## 1. Start the relay on your GM computer

Download it from the [latest release](https://github.com/codyjgreen/Foundry-touch-deck/releases/latest):

| Your computer | Download | Then |
|---|---|---|
| **Windows** | `foundry-touch-deck-setup-<version>.exe` | Run it. If you see "Windows protected your PC", click **More info**, then **Run anyway**. |
| **Mac** | `foundry-touch-deck-mac-arm64.zip` (M1 and later) or `-mac-x64.zip` (Intel) | Extract it. Right-click **Start Foundry Touch Deck.command** and choose **Open**. |
| **Linux** | `foundry-touch-deck-<version>-x86_64.AppImage` | `chmod +x` it, then run it. More help: [Installing on Linux](Installing-on-Linux.md). |

A window opens with a **QR code** and a 6-digit **PIN**. Leave it running.

## 2. Add the module to Foundry

1. On Foundry's setup screen, go to **Add-on Modules**, then **Install Module**.
2. Paste this into **Manifest URL** and click **Install**:
   ```
   https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json
   ```
3. Open your world and turn on **Foundry Touch Deck** in **Manage Modules**.
4. Stay logged in as **GM** in a browser **on the same computer as the relay**.

## 3. Open the deck on your tablet

1. Scan the QR code with the tablet's camera.
2. Type the **PIN**.
3. The deck shows **Foundry wants to connect**. Tap **Allow**.
4. If your browser asks about access to your local network, click **Allow** there too.

When the top of the deck shows your **world's name**, you're done.

## 4. Let it build your first pages

A **setup wizard** opens on its own. Tick who's in your party and which pages you want, then tap **Make pages**.

**Tip:** on an iPad, tap **Share**, then **Add to Home Screen**. The deck then opens like an app.

<img src="images/deck-phone.png" width="320" alt="The deck on a phone, with big keys and the turn controls at the bottom">

---

## What next?

- [Using the deck](Using-the-deck.md): what every tab does
- [Touch Sketch](Touch-Sketch.md): draw on the map from your tablet
- [Building your deck](Building-your-deck.md): make your own keys

Playing on **The Forge** or a hosted server? It works the same way. Just run the relay on the computer with your GM browser. See [Playing on The Forge](Playing-on-The-Forge.md).

Something not working? See [Troubleshooting](Troubleshooting.md).
