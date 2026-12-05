// Foundry Touch Deck relay, command-line launcher (npm start, portable builds): start it and print how to connect.
import { startRelay } from "./start.js";

let relay;
try {
  relay = await startRelay();
} catch (e) {
  const { loadConfig } = await import("./config.js");
  const cfg = loadConfig();
  if (e.code === "EADDRINUSE") {
    console.error(`\n  Port ${cfg.port} is already in use. Foundry Touch Deck is probably already running in another window (or the installed app is running in the tray).`);
    console.error(`  Close that first, or change "port" in ${cfg.configFile}\n`);
  } else console.error("\n  Relay failed to start:", e.message, "\n");
  process.exit(1);
}

const { cfg, urls, byName } = relay;
console.log(`\n  Foundry Touch Deck relay\n  ────────────────────────`);
console.log(`  Deck (iPad / any browser):  ${urls.join("  ") || `http://localhost:${cfg.port}`}`);
console.log(`  Or by computer name:        ${byName}   (survives IP changes; best for an iPad Home Screen icon)`);
console.log(`  Deck PIN:                   ${cfg.pin}`);
console.log(`  Foundry module settings →   Relay URL: ws://127.0.0.1:${cfg.port}/ws`);
console.log(`                              Pair from the deck, or use the bridge secret in the config file`);
console.log(`  Install module (Manifest URL): ${(urls[0] ?? `http://localhost:${cfg.port}`)}/module/module.json`);
console.log(`  Config file:                ${cfg.configFile}\n`);
if (urls[0] && process.env.FTD_NO_QR !== "1") {
  try {
    const qr = (await import("qrcode-terminal")).default;
    qr.generate(urls[0], { small: true }, (code) => console.log(`  Scan with the iPad camera to open the deck:\n${code.replace(/^/gm, "  ")}\n`));
  } catch { /* QR is a nicety */ }
}
