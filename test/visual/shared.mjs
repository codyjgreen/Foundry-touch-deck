// Values the server launcher, the Playwright config and the tests all need to agree on.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..");
export const PORT = Number(process.env.FTD_VISUAL_PORT) || 39217;
export const PIN = "424242"; // test/visual/fixture/config.json; the relay only listens on 127.0.0.1
export const BASE_URL = `http://127.0.0.1:${PORT}`;
/** The instant every clock (relay, demo bridge, browser) is frozen at: 2026-01-10 19:30 UTC. */
export const NOW = Date.UTC(2026, 0, 10, 19, 30, 0);
export const AUTH_FILE = path.join(HERE, ".auth", "state.json");
