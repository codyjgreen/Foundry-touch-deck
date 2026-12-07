// Pick a Sequencer effect without knowing its name: mood ideas (fog, fire, darkness…) and drop-downs that walk
// the effects library one level at a time (pack, effect, then its variants). Typing a path is still possible.
import { useEffect, useRef, useState } from "preact/hooks";
import { Eye, Loader2 } from "lucide-preact";
import { toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn } from "./ui.jsx";

const nice = (name) => name.replace(/_/g, " ");
const LEVEL = ["Pack", "Effect"];

export function EffectPicker({ file, onPick, at = "center", scale = 1 }) {
  const cache = useRef(new Map()); // prefix → children
  const [, bump] = useState(0);
  const [path, setPath] = useState(() => (file ? file.split(".") : []));
  const [ideas, setIdeas] = useState(null);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);

  const load = async (prefix) => {
    if (cache.current.has(prefix)) return cache.current.get(prefix);
    const r = await request("fx.browse", prefix ? { prefix } : { prefix: "", suggest: true });
    // Sounds can't be shown on the map, so they're left out.
    const kids = r.children.filter((c) => !(c.leaf && c.sound));
    cache.current.set(prefix, kids);
    if (r.suggestions) setIdeas(r.suggestions);
    bump((n) => n + 1);
    return kids;
  };

  // Open the levels for the current path (an existing mood's effect shows where it lives).
  useEffect(() => {
    let live = true;
    (async () => {
      for (let i = 0; i <= path.length && live; i++) {
        const kids = await load(path.slice(0, i).join("."));
        if (i < path.length && !kids.some((c) => c.name === path[i])) break;
      }
    })().catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, []);

  /** Go to `segs`, then keep going while there's only one choice; a complete effect is picked. */
  const go = async (segs) => {
    let p = segs;
    try {
      for (;;) {
        const parent = await load(p.slice(0, -1).join("."));
        const here = parent.find((c) => c.name === p.at(-1));
        if (!here) break;
        if (here.leaf) { onPick(p.join(".")); break; }
        const kids = await load(p.join("."));
        if (kids.length !== 1) { onPick(""); break; }
        p = [...p, kids[0].name];
      }
      setPath(p);
    } catch (e) { setError(e.message); }
  };

  const levels = [];
  for (let i = 0; i <= path.length; i++) {
    const kids = cache.current.get(path.slice(0, i).join("."));
    if (!kids) break;
    const picked = kids.find((c) => c.name === path[i]);
    if (i === path.length && kids.length === 0) break;
    levels.push({ i, kids, value: picked ? path[i] : "" });
    if (!picked || picked.leaf) break;
  }
  const loaded = cache.current.has("");

  if (error) return <p class="text-ox">{error}</p>;
  if (!loaded) return <p class="text-ink-2 inline-flex items-center gap-2"><Loader2 size={16} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Loading effects…</p>;
  if (!cache.current.get("").length) return <p class="text-ink-2">No effects found. Install an effects pack for Sequencer, like JB2A.</p>;

  return (
    <div class="flex flex-col gap-3">
      {ideas?.length > 0 && (
        <label class="flex flex-col gap-1.5"><span class="text-sm text-ink-2">Mood ideas</span>
          <select class="inp" value="" onChange={(e) => { const v = e.currentTarget.value; if (v) go(v.split(".")); }}>
            <option value="">Choose a kind of effect…</option>
            {ideas.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.families.map((f) => <option key={f.path} value={f.path}>{nice(f.name)} ({f.count}) · {f.path.split(".")[0]}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <div class="grid sm:grid-cols-2 gap-3">
        {levels.map(({ i, kids, value }) => (
          <label key={path.slice(0, i).join(".")} class="flex flex-col gap-1.5"><span class="text-sm text-ink-2">{LEVEL[i] ?? "Option"}</span>
            <select class="inp" value={value} onChange={(e) => go([...path.slice(0, i), e.currentTarget.value])}>
              {!value && <option value="">Choose…</option>}
              {kids.map((c) => <option key={c.name} value={c.name}>{nice(c.name)}{c.leaf ? "" : ` (${c.count})`}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <p class="flex-1 min-w-0 text-sm">{file ? <>Effect: <code class="break-all">{file}</code></> : <span class="text-ink-2">Pick down to a single effect.</span>}</p>
        <Btn size="sm" disabled={!file} onClick={() => request("fx.play", { file, at, scale, duration: 4000 }).catch((e) => toast(e.message, "error"))}>
          <Eye size={15} aria-hidden="true" />Preview on the map
        </Btn>
      </div>
      {typing ? (
        <label class="flex flex-col gap-1.5"><span class="text-sm text-ink-2">Effect path</span>
          <input class="inp" placeholder="jb2a.fog_cloud.01.white" value={file} onInput={(e) => onPick(e.currentTarget.value.trim())}
            onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v) setPath(v.split(".")); }} />
        </label>
      ) : (
        <button type="button" class="self-start text-sm underline text-ink-2 min-h-11" onClick={() => setTyping(true)}>Type a path instead</button>
      )}
    </div>
  );
}
