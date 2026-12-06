// Quick encounter: search monsters (world + Actor compendiums), pick how many of each, and drop them hidden in
// the middle of the GM's view. "Hold: reveal & fight" in the Fight panel then starts it (module encounter.js).
import { useEffect, useRef, useState } from "preact/hooks";
import { signal } from "@preact/signals";
import { Search, Plus, Minus, Swords, X } from "lucide-preact";
import { request } from "../net/socket.js";
import { act, toast, state } from "../store.js";
import { Btn, Drawer, Img } from "./ui.jsx";

const I = { size: 16, "aria-hidden": "true" };
/** The last Quick encounter placed: { sceneId, tokenIds }. "Hold: reveal & fight" reveals exactly these. */
export const placedBatch = signal(null);
const MAX = 20;

export function QuickEncounterButton({ class: cls = "" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn size="sm" class={cls} onClick={() => setOpen(true)} title="Find monsters and place them hidden on this scene"><Swords {...I} />Quick encounter</Btn>
      <Drawer open={open} onClose={() => setOpen(false)} title="Quick encounter">
        {open && <QuickEncounter onDone={() => setOpen(false)} />}
      </Drawer>
    </>
  );
}

function QuickEncounter({ onDone }) {
  const [q, setQ] = useState(localStorage.getItem("ftd.encq") ?? "");
  const [res, setRes] = useState(null);
  const [picked, setPicked] = useState([]); // [{ uuid, name, img, challenge, count }]
  const [busy, setBusy] = useState(false);
  const [opId] = useState(() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`); // one placement per open drawer
  const timer = useRef();
  const seq = useRef(0); // only the newest search may show its results
  const placing = useRef(false); // a second tap before the re-render must not place (or toast) again
  useEffect(() => {
    clearTimeout(timer.current);
    if (!q.trim()) { setRes(null); return undefined; }
    timer.current = setTimeout(() => {
      localStorage.setItem("ftd.encq", q);
      setRes((r) => (r ? { ...r, loading: true } : { loading: true, results: [] }));
      const mine = ++seq.current;
      request("encounter.search", { query: q, limit: 30 }).then((r) => { if (mine === seq.current) setRes(r); }).catch((e) => { if (mine === seq.current) setRes({ error: e.message }); });
    }, 300);
    return () => clearTimeout(timer.current);
  }, [q]);
  const total = picked.reduce((n, p) => n + p.count, 0);
  const change = (x, d) => setPicked((list) => {
    const cur = list.find((p) => p.uuid === x.uuid);
    if (!cur) return d > 0 && total < MAX ? [...list, { ...x, count: 1 }] : list;
    const count = Math.max(0, Math.min(cur.count + d, cur.count + (MAX - total)));
    return count ? list.map((p) => (p.uuid === x.uuid ? { ...p, count } : p)) : list.filter((p) => p.uuid !== x.uuid);
  });
  const countOf = (x) => picked.find((p) => p.uuid === x.uuid)?.count ?? 0;
  const place = async () => {
    if (placing.current) return;
    placing.current = true;
    setBusy(true);
    try {
      // Placed on the scene the GM is looking at now; refused if the GM has moved on before Foundry answers.
      const d = await act("encounter.place", { entries: picked.map(({ uuid, count }) => ({ uuid, count })), sceneId: state.value.scene?.id ?? null, opId });
      if (!d) return;
      placedBatch.value = { sceneId: d.sceneId, tokenIds: d.tokenIds };
      toast(`Placed hidden: ${d.names.join(", ")}. Hold “Reveal & fight” when you're ready.`, "ok", 6000);
      setPicked([]);
      onDone();
    } finally { placing.current = false; setBusy(false); }
  };
  return (
    <div class="grid grid-cols-1 gap-3">
      <label class="relative block">
        <Search size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
        <input class="inp !pl-9" type="search" placeholder="Search monsters: goblin, wolf, bandit…" aria-label="Search monsters" value={q} onInput={(e) => setQ(e.currentTarget.value)} autoFocus />
      </label>
      {picked.length > 0 && (
        <section class="leaf" aria-label="Encounter">
          <div class="bar">Encounter<span class="bar-note">{total} of {MAX}</span></div>
          <div class="ruled">
            {picked.map((p) => (
              <div key={p.uuid} class="flex items-center gap-2 px-2.5 py-1.5 min-h-12">
                <Img name={p.name} src={p.img} size={32} class="w-8 h-8 rounded-[3px] shrink-0" />
                <span class="flex-1 min-w-0 font-semibold truncate">{p.name}{p.challenge ? <span class="font-normal text-sm text-ink-2"> · {p.challenge}</span> : null}</span>
                <Btn size="sm" onClick={() => change(p, -1)} aria-label={`One fewer ${p.name}`}>{p.count === 1 ? <X {...I} /> : <Minus {...I} />}</Btn>
                <span class="num text-lg w-7 text-center" aria-label={`${p.count} ${p.name}`}>{p.count}</span>
                <Btn size="sm" disabled={total >= MAX} onClick={() => change(p, 1)} aria-label={`One more ${p.name}`}><Plus {...I} /></Btn>
              </div>
            ))}
          </div>
          <div class="p-3 border-t border-rule">
            <Btn tone="red" size="lg" class="w-full" disabled={busy || !total} onClick={place}><Swords size={18} aria-hidden="true" />{busy ? "Placing…" : `Place ${total} hidden in the middle of the view`}</Btn>
          </div>
        </section>
      )}
      {res?.error ? <p class="text-bad" role="alert">{res.error}</p> : !res ? (
        <p class="text-ink-2">Searches your world's creatures and every creature compendium. Monsters from a compendium are added to a “Quick encounters” folder in Foundry the first time.</p>
      ) : res.loading && !res.results.length ? <p class="text-ink-2">Searching…</p> : !res.results.length ? <p class="text-ink-2">No creature matches “{q}”.</p> : (
        <div class="leaf ruled" aria-busy={res.loading ? "true" : undefined}>
          {res.results.map((x) => {
            const n = countOf(x);
            return (
              <div key={x.uuid} class="flex items-center gap-2 px-2.5 py-1.5 min-h-12">
                <Img name={x.name} src={x.img} size={32} class="w-8 h-8 rounded-[3px] shrink-0" />
                <span class="flex-1 min-w-0">
                  <span class="block font-semibold truncate">{x.name}</span>
                  <span class="block text-sm text-ink-2 truncate">{[x.challenge, x.source].filter(Boolean).join(" · ")}</span>
                </span>
                <Btn size="sm" tone="emerald" class="min-w-20 shrink-0" disabled={total >= MAX} onClick={() => change(x, 1)} aria-label={`Add ${x.name}${n ? ` (${n} picked)` : ""}`}><Plus {...I} />{n ? n : "Add"}</Btn>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
