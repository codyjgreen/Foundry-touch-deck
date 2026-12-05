import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";

// `npm run build` writes straight into relay/public so the relay serves it.
// `npm run dev` proxies API + WebSocket to a relay running on :30500.
export default defineConfig({
  plugins: [preact(), tailwindcss()],
  build: { outDir: "../relay/public", emptyOutDir: true, target: "safari15" },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:30500",
      "/ws": { target: "ws://127.0.0.1:30500", ws: true },
    },
  },
});
