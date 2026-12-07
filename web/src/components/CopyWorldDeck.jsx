// A world's first deck: start from a copy of another world's layout instead of from scratch.
import { useEffect, useState } from "preact/hooks";
import { Copy } from "lucide-preact";
import { deck, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn } from "./ui.jsx";
import { mutate } from "../lib/deckEdit.js";
import { plural } from "../lib/plural.js";

export function CopyWorldDeck() {
  const [worlds, setWorlds] = useState([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    request("deck.worlds").then((r) => { setWorlds(r.worlds ?? []); setPick(r.worlds?.[0]?.world ?? ""); }).catch(() => setWorlds([]));
  }, [deck.value?.world]);
  if (!worlds.length) return null;

  const copy = async () => {
    setBusy(true);
    try {
      const src = await request("deck.peek", { world: pick });
      const ok = await mutate((d) => {
        for (const k of ["pages", "hotbar", "moods", "profiles", "theme"]) if (src[k] !== undefined) d[k] = structuredClone(src[k]); else delete d[k];
        d.setup = { done: true, at: Date.now(), worlds: d.world ? [d.world] : [] };
      });
      if (ok) toast(`Copied ${src.worldTitle ?? "that world"}'s deck. Keys for its macros, music or scenes show as missing here until you change them.`, "ok", 6000);
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };

  return (
    <div class="px-3 pb-3 flex flex-wrap items-end gap-2 border-t border-rule pt-3">
      <label class="flex flex-col gap-1.5 flex-1 min-w-60"><span class="text-sm text-ink-2">Or start from another world's deck</span>
        <select class="inp" value={pick} onChange={(e) => setPick(e.currentTarget.value)}>
          {worlds.map((w) => <option key={w.world} value={w.world}>{w.title} ({plural(w.pages, "page")}, {plural(w.keys, "key")})</option>)}
        </select>
      </label>
      <Btn disabled={busy || !pick} onClick={copy}><Copy size={16} aria-hidden="true" />Copy its deck</Btn>
    </div>
  );
}
