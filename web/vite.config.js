import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

// The deck shows its own version on the status page (same number as the module and relay of a release).
const APP_VERSION = JSON.parse(readFileSync(new URL("../module/module.json", import.meta.url), "utf8")).version;

// `npm run build` writes straight into relay/public so the relay serves it.
// `npm run dev` proxies API + WebSocket to a relay running on :30500.
export default defineConfig({
  plugins: [preact(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  build: { outDir: "../relay/public", emptyOutDir: true, target: "safari15" },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:30500",
      "/ws": { target: "ws://127.0.0.1:30500", ws: true },
    },
  },
});
