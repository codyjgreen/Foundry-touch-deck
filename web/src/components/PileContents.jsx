// Item Piles: what's in a loot pile, and a drawer to fill it (items from the world or compendiums, coins,
// or a roll on a loot table). Contents update live: they come with the selected token.
import { useEffect, useRef, useState } from "preact/hooks";
import { Plus, Minus, Search, Coins, Dices, PackagePlus } from "lucide-preact";
import { state, act } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Img, Segmented } from "./ui.jsx";

const I = { size: 16, "aria-hidden": "true" };

/** The pile's items and coins, with take-out buttons, plus the "Add to pile" button. */
export function PileContents({ tokenId, name, pile }) {
  const [open, setOpen] = useState(false);
  const items = pile.items ?? [];
  const coins = (pile.coins ?? []).filter((c) => c.qty > 0);
  const take = (it, quantity) => act("pile.removeItem", { tokenId, itemId: it.id, quantity }, {
    success: (d) => `Took ${d.removed > 1 ? `${d.removed}× ` : ""}${d.name} out${d.left ? ` (${d.left} left)` : ""}`,
  });
  return (
    <div class="mt-3 border-t border-rule pt-3">
      <div class="flex items-center gap-2 mb-2">
        <span class="cap text-ink-2">In the pile</span>
        <span class="text-sm text-ink-3">{items.length ? `${items.length} item${items.length === 1 ? "" : "s"}` : "Empty"}</span>
        <Btn size="sm" tone="emerald" class="ml-auto" onClick={() => setOpen(true)}><PackagePlus {...I} />Add to pile</Btn>
      </div>
      {coins.length > 0 && (
        <div class="flex flex-wrap gap-1.5 mb-2" aria-label="Coins in the pile">
          {coins.map((c) => <span key={c.abbr} class="inline-flex items-center gap-1 rounded-[3px] border border-rule px-2 py-1 text-sm"><Coins size={14} class="text-brass" aria-hidden="true" /><b class="num">{c.qty}</b> {c.abbr}</span>)}
        </div>
      )}
      {items.length > 0 && (
        <div class="leaf ruled max-h-72 overflow-y-auto">
          {items.map((it) => (
            <div key={it.id} class="flex items-center gap-2 px-2.5 py-1.5 min-h-12">
              <Img name={it.name} src={it.img} size={32} class="w-8 h-8 rounded-[3px] shrink-0" />
              <span class="flex-1 min-w-0 font-semibold break-words leading-tight">{it.name}</span>
              {it.qty > 1 && <span class="num text-lg text-ink-2">×{it.qty}</span>}
              {it.qty > 1 && <Btn size="sm" onClick={() => take(it, 1)} aria-label={`Take one ${it.name} out`}><Minus {...I} />1</Btn>}
              <Btn size="sm" onClick={() => take(it)} aria-label={`Take ${it.qty > 1 ? "all " : ""}${it.name} out`}>{it.qty > 1 ? "All" : "Take out"}</Btn>
            </div>
          ))}
        </div>
      )}
      {open && <FillPile tokenId={tokenId} name={name} coins={pile.coins ?? []} onClose={() => setOpen(false)} />}
    </div>
  );
}

const QTY = [1, 2, 5, 10].map((n) => ({ value: n, label: `×${n}` }));

function FillPile({ tokenId, name, coins, onClose }) {
  const [mode, setMode] = useState(localStorage.getItem("ftd.pilefill") ?? "items");
  const pick = (m) => { setMode(m); localStorage.setItem("ftd.pilefill", m); };
  return (
    <Drawer open onClose={onClose} title={`Add to ${name}`}>
      <Segmented label="What to add" value={mode} onChange={pick} class="mb-3"
        options={[{ value: "items", label: "Items" }, { value: "coins", label: "Coins" }, { value: "table", label: "Loot table" }]} />
      {mode === "items" && <AddItems tokenId={tokenId} />}
      {mode === "coins" && <AddCoins tokenId={tokenId} coins={coins} />}
      {mode === "table" && <RollTable tokenId={tokenId} />}
    </Drawer>
  );
}

function AddItems({ tokenId }) {
  const [q, setQ] = useState(localStorage.getItem("ftd.pileq") ?? "");
  const [qty, setQty] = useState(1);
  const [res, setRes] = useState(null);
  const timer = useRef();
  useEffect(() => {
    clearTimeout(timer.current);
    if (!q.trim()) { setRes(null); return undefined; }
    timer.current = setTimeout(() => {
      localStorage.setItem("ftd.pileq", q);
      request("items.search", { query: q, limit: 40 }).then(setRes).catch((e) => setRes({ error: e.message }));
    }, 250);
    return () => clearTimeout(timer.current);
  }, [q]);
  const add = (x) => act("pile.addItems", { tokenId, items: [{ uuid: x.uuid, quantity: qty }] }, { success: (d) => `Added ${d.added.join(", ")}` });
  return (
    <div>
      <label class="relative block mb-2">
        <Search size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
        <input class="inp !pl-9" type="search" placeholder="Search items: potion, rope, longsword…" aria-label="Search items" value={q} onInput={(e) => setQ(e.currentTarget.value)} autoFocus />
      </label>
      <div class="flex items-center gap-2 mb-2"><span class="text-sm text-ink-2">How many</span><Segmented label="How many to add" value={qty} onChange={setQty} options={QTY} /></div>
      {res?.error ? <p class="text-bad" role="alert">{res.error}</p> : !res ? (
        <p class="text-ink-2">Searches your world's items and every item compendium (spells, classes and features are left out).</p>
      ) : !res.results.length ? <p class="text-ink-2">Nothing matches “{q}”.</p> : (
        <div class="leaf ruled">
          {res.results.map((x) => (
            <div key={x.uuid} class="flex items-center gap-2 px-2.5 py-1.5 min-h-12">
              <Img name={x.name} src={x.img} size={32} class="w-8 h-8 rounded-[3px] shrink-0" />
              <span class="flex-1 min-w-0">
                <span class="block font-semibold truncate">{x.name}</span>
                <span class="block text-sm text-ink-2 truncate">{x.source}{x.type ? ` · ${x.type}` : ""}</span>
              </span>
              <Btn size="sm" tone="emerald" onClick={() => add(x)} aria-label={`Add ${qty} ${x.name}`}><Plus {...I} />{qty > 1 ? `${qty}` : "Add"}</Btn>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AddCoins({ tokenId, coins }) {
  const list = coins.length ? coins : ["PP", "GP", "EP", "SP", "CP"].map((abbr) => ({ abbr, qty: 0 }));
  const [vals, setVals] = useState({});
  const go = async (remove) => {
    const c = Object.fromEntries(Object.entries(vals).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k.toLowerCase(), Number(v)]));
    const r = await act("pile.coins", { tokenId, coins: c, remove }, { success: (d) => (d.removed ? `Took ${d.text} out` : `Added ${d.text}`) });
    if (r) setVals({});
  };
  const any = Object.values(vals).some((v) => Number(v) > 0);
  return (
    <div>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2 mb-3">
        {list.map((c) => (
          <label key={c.abbr} class="block">
            <span class="cap text-sm text-ink-2">{c.abbr}{c.qty ? <span class="font-normal normal-case text-ink-3"> · has {c.qty}</span> : null}</span>
            <input class="inp num text-lg" type="number" inputMode="numeric" min="0" placeholder="0" value={vals[c.abbr] ?? ""}
              onInput={(e) => setVals({ ...vals, [c.abbr]: e.currentTarget.value })} aria-label={`${c.abbr} to add or take`} />
          </label>
        ))}
      </div>
      <div class="flex flex-wrap gap-2">
        <Btn tone="emerald" disabled={!any} onClick={() => go(false)}><Plus {...I} />Add coins</Btn>
        <Btn disabled={!any} onClick={() => go(true)}><Minus {...I} />Take away</Btn>
      </div>
    </div>
  );
}

function RollTable({ tokenId }) {
  const tables = state.value.gm?.tables ?? [];
  const [q, setQ] = useState("");
  const [times, setTimes] = useState(1);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = tables.filter((t) => words.every((w) => `${t.name} ${t.folder ?? ""}`.toLowerCase().includes(w))).slice(0, 80);
  const roll = (t) => act("pile.rollTable", { tokenId, tableId: t.id, times }, {
    success: (d) => (d.added.length ? `${d.table}: ${d.added.join(", ")}` : `${d.table}: rolled, nothing to add`),
  });
  if (!tables.length) return <p class="text-ink-2">This world has no roll tables. Item Piles adds item results as items and coin results as coins.</p>;
  return (
    <div>
      <label class="relative block mb-2">
        <Search size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
        <input class="inp !pl-9" type="search" placeholder="Find a table" aria-label="Find a roll table" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      </label>
      <div class="flex items-center gap-2 mb-2"><span class="text-sm text-ink-2">Rolls</span>
        <Segmented label="How many rolls" value={times} onChange={setTimes} options={[1, 2, 3, 5].map((n) => ({ value: n, label: `×${n}` }))} /></div>
      <div class="leaf ruled max-h-96 overflow-y-auto">
        {shown.map((t) => (
          <div key={t.id} class="flex items-center gap-2 px-2.5 py-1.5 min-h-12">
            <Img name={t.name} src={t.img} size={32} class="w-8 h-8 rounded-[3px] shrink-0" />
            <span class="flex-1 min-w-0"><span class="block font-semibold truncate">{t.name}</span>{t.folder && <span class="block text-sm text-ink-2 truncate">{t.folder}</span>}</span>
            <Btn size="sm" tone="violet" onClick={() => roll(t)} aria-label={`Roll ${t.name} ${times} times into the pile`}><Dices {...I} />Roll</Btn>
          </div>
        ))}
      </div>
      <p class="text-sm text-ink-2 mt-2">Item results become items in the pile and coin results become coins. Text-only results add nothing.</p>
    </div>
  );
}
