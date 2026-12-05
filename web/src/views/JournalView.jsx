import { useEffect, useRef, useState } from "preact/hooks";
import { act, bridge, journalTarget, consumeRollPrefs, toast, state } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Empty, FoundryHtml, Img } from "../components/ui.jsx";

export function JournalView() {
  const [query, setQuery] = useState(localStorage.getItem("ftd.jq") ?? "");
  const [results, setResults] = useState(null);
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showList, setShowList] = useState(true);
  const [notes, setNotes] = useState([]);
  const sceneId = state.value.scene?.id;
  useEffect(() => {
    request("journal.sceneNotes").then(setNotes).catch(() => setNotes([]));
  }, [sceneId, bridge.value.online]);
  const debounce = useRef();
  const readerRef = useRef();

  const search = async (q) => {
    try { setResults(await request("journal.search", { query: q, limit: 60 })); }
    catch (e) { if (e.code !== "BRIDGE_OFFLINE") toast(e.message, "error"); setResults([]); }
  };
  useEffect(() => {
    clearTimeout(debounce.current);
    localStorage.setItem("ftd.jq", query);
    debounce.current = setTimeout(() => search(query), query ? 250 : 0);
  }, [query, bridge.value.online]);

  const open = async (uuid) => {
    setLoading(true);
    try {
      setPage(await request("journal.page", { uuid }));
      readerRef.current?.scrollTo?.(0, 0);
      if (window.innerWidth < 900) setShowList(false);
    } catch (e) { toast(e.message, "error"); }
    setLoading(false);
  };
  // Opened from a statblock / content link elsewhere.
  useEffect(() => {
    if (journalTarget.value?.uuid) { open(journalTarget.value.uuid); journalTarget.value = null; }
  }, [journalTarget.value]);

  const onRoll = (formula, flavor) => act("roll.formula", { formula, flavor, ...consumeRollPrefs() }, { success: formula });
  const onLink = (uuid) => (/JournalEntry/.test(uuid) ? open(uuid) : act("document.open", { uuid }));

  return (
    <div class="h-full flex">
      {showList && (
        <div class="w-full md:w-80 lg:w-96 shrink-0 border-r border-slate-800 flex flex-col min-h-0">
          <div class="p-3 border-b border-slate-800">
            <input class="inp" type="search" placeholder="Search journals & pages…" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
          </div>
          <div class="scroll-y flex-1 p-2">
            {!query && notes.length > 0 && (
              <div class="mb-3">
                <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold px-1 mb-1.5">📍 On this scene · {state.value.scene?.name}</div>
                <div class="flex flex-col gap-1">
                  {notes.map((n) => (
                    <div key={n.uuid + n.x} class="flex items-stretch">
                      <button type="button" onClick={() => open(n.uuid)}
                        class={`press flex-1 min-w-0 text-left text-sm px-3 py-2 rounded-l-lg border ${page?.uuid === n.uuid ? "border-amber-400 bg-amber-500/10" : "border-slate-800 bg-slate-900"}`}>
                        <span class="block truncate">{n.label}</span>
                      </button>
                      <button type="button" title="Pan the GM view here" onClick={() => act("canvas.pan", { x: n.x, y: n.y })}
                        class="press px-3 rounded-r-lg border border-l-0 border-slate-800 bg-slate-900 text-slate-400">⌖</button>
                    </div>
                  ))}
                </div>
                <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold px-1 mt-4 mb-1.5">All journals</div>
              </div>
            )}
            {results == null ? <Empty>Loading…</Empty> : results.length === 0 ? <Empty>No matches.</Empty> : results.map((j) => (
              <div key={j.uuid} class="mb-2">
                <button type="button" onClick={() => open(j.uuid)}
                  class={`press w-full text-left rounded-xl px-3 py-2.5 border ${page?.entryUuid === j.uuid ? "border-amber-400 bg-amber-500/10" : "border-slate-800 bg-slate-900"}`}>
                  <div class="font-semibold truncate">{j.name}</div>
                  {j.folder && <div class="text-xs text-slate-500 truncate">{j.folder}</div>}
                </button>
                {query && j.pages?.length > 0 && (
                  <div class="pl-3 mt-1 flex flex-col gap-1">
                    {j.pages.map((p) => (
                      <button type="button" key={p.uuid} onClick={() => open(p.uuid)} class="press text-left text-sm text-slate-300 px-2 py-1.5 rounded-lg hover:bg-slate-800 truncate">↳ {p.name}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      <div ref={readerRef} class={`flex-1 min-w-0 scroll-y ${showList ? "hidden md:block" : ""}`}>
        {!page ? <Empty>{loading ? "Loading…" : "Pick a journal to read it here."}</Empty> : (
          <article class="max-w-3xl mx-auto p-4 sm:p-6">
            <div class="flex flex-wrap items-center gap-2 mb-3 sticky top-0 bg-[#0b0d12]/95 py-2 z-10">
              <Btn size="sm" class="md:hidden" onClick={() => setShowList(true)}>◀ List</Btn>
              <Btn size="sm" class="hidden md:inline-block" onClick={() => setShowList(!showList)}>{showList ? "⇤ Focus" : "⇥ List"}</Btn>
              <div class="flex-1" />
              <Btn size="sm" tone="amber" onClick={() => act("journal.show", { uuid: page.uuid, force: true }, { success: "Shown to players" })}>👁 Show page to players</Btn>
              {page.entryUuid !== page.uuid && (
                <Btn size="sm" onClick={() => act("journal.show", { uuid: page.entryUuid, force: true }, { success: "Journal shown" })}>Show whole entry</Btn>
              )}
            </div>
            <div class="text-sm text-slate-400">{page.entryName}</div>
            <h1 class="text-3xl font-bold text-amber-300 font-serif mb-3">{page.name}</h1>
            {page.pages?.length > 12 && (
              <div class="flex items-center gap-2 mb-4">
                <Btn size="sm" disabled={page.pages[0].uuid === page.uuid} onClick={() => open(page.pages[page.pages.findIndex((p) => p.uuid === page.uuid) - 1].uuid)}>◀</Btn>
                <select class="inp flex-1" value={page.uuid} onChange={(e) => open(e.currentTarget.value)}>
                  {page.pages.map((p, i) => <option key={p.uuid} value={p.uuid}>{i + 1}. {p.name}</option>)}
                </select>
                <Btn size="sm" disabled={page.pages.at(-1).uuid === page.uuid} onClick={() => open(page.pages[page.pages.findIndex((p) => p.uuid === page.uuid) + 1].uuid)}>▶</Btn>
              </div>
            )}
            {page.pages?.length > 1 && page.pages.length <= 12 && (
              <div class="flex gap-1.5 overflow-x-auto mb-4 pb-1">
                {page.pages.map((p) => (
                  <button type="button" key={p.uuid} onClick={() => open(p.uuid)}
                    class={`press shrink-0 rounded-lg px-3 min-h-10 text-sm border ${p.uuid === page.uuid ? "bg-amber-500 text-black border-amber-300" : "bg-slate-800 border-slate-700"}`}>{p.name}</button>
                ))}
              </div>
            )}
            {page.type === "image" && <Img src={page.src} size={900} class="w-full rounded-xl mb-3 !object-contain" />}
            {page.type === "video" && page.src && <video src={page.src} controls playsInline class="w-full rounded-xl mb-3" />}
            {page.type === "pdf" && page.src && <a href={page.src} target="_blank" rel="noopener" class="underline text-amber-300">Open PDF ↗</a>}
            {page.html && <FoundryHtml html={page.html} onRoll={onRoll} onLink={onLink} />}
            {page.caption && <p class="text-slate-400 italic mt-2">{page.caption}</p>}
          </article>
        )}
      </div>
    </div>
  );
}
