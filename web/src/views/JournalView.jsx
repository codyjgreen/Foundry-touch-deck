// Journals: a ruled index on the left, a readable page on the right, one tap to show players.
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Search, MapPin, LocateFixed, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, Eye, BookOpen, CornerDownRight,
  ExternalLink, Loader2, ZoomIn,
} from "lucide-preact";
import { act, bridge, journalTarget, consumeRollPrefs, toast, state } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Empty, FoundryHtml, Img, appWidth, useEdgeFade } from "../components/ui.jsx";
import { openImage } from "../components/ImageViewer.jsx";
import { Slideshows } from "../components/Extras.jsx";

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
    // One letter matches nearly every page and makes Foundry scan the whole world: wait for two.
    if (query.trim().length === 1) return;
    debounce.current = setTimeout(() => search(query), query ? 250 : 0);
  }, [query, bridge.value.online]);

  const open = async (uuid) => {
    setLoading(true);
    try {
      setPage(await request("journal.page", { uuid }));
      readerRef.current?.scrollTo?.(0, 0);
      if (appWidth() < 900) setShowList(false);
    } catch (e) { toast(e.message, "error"); }
    setLoading(false);
  };
  // Opened from a statblock / content link elsewhere.
  useEffect(() => {
    if (journalTarget.value?.uuid) { open(journalTarget.value.uuid); journalTarget.value = null; }
  }, [journalTarget.value]);

  const onRoll = (formula, flavor) => act("roll.formula", { formula, flavor, ...consumeRollPrefs() }, { success: formula });
  const onLink = (uuid) => (/JournalEntry/.test(uuid) ? open(uuid) : act("document.open", { uuid }));
  const idx = page?.pages?.findIndex((p) => p.uuid === page.uuid) ?? -1;
  const pagesFade = useEdgeFade([page?.entryUuid, showList]);
  // The picture in the page is a reading-width copy: as wide as the reader column, no wider than it is shown.
  const inlineSize = Math.min(768, Math.max(320, (readerRef.current?.clientWidth ?? 672) - 32));

  return (
    <div class="h-full flex p-3 gap-3 max-w-[105rem] mx-auto">
      {showList && (
        <nav aria-label="Journals" class="leaf w-full md:w-80 lg:w-96 shrink-0 flex flex-col min-h-0">
          <div class="bar">Journals</div>
          <div class="p-2.5 border-b border-rule bg-leaf-2">
            <div class="relative">
              <Search size={18} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
              <input class="inp !pl-10" type="search" aria-label="Search journals and pages" placeholder="Search journals and pages" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
            </div>
          </div>
          <div class="scroll-y flex-1">
            {!query && <Slideshows />}
            {!query && notes.length > 0 && (
              <>
                <div class="px-3 pt-3 pb-1.5 cap text-sm text-ink-2 flex items-center gap-1.5"><MapPin size={15} aria-hidden="true" />On this scene</div>
                <div class="ruled border-y border-rule">
                  {notes.map((n) => (
                    <div key={n.uuid + n.x} class={`flex items-stretch ${page?.uuid === n.uuid ? "bg-brass-soft" : ""}`}>
                      <button type="button" onClick={() => open(n.uuid)} aria-current={page?.uuid === n.uuid ? "page" : undefined}
                        class="press flex-1 min-w-0 text-left px-3 py-1.5 min-h-11">
                        {/* Linked page title first; the pin's own label ("02.1") as the secondary line. */}
                        <span class="block font-semibold truncate">{n.title ?? n.label}</span>
                        {n.note && <span class="block text-sm text-ink-2 truncate">Pin {n.note}</span>}
                      </button>
                      <button type="button" aria-label={`Pan the GM view to ${n.title ?? n.label}`} onClick={() => act("canvas.pan", { x: n.x, y: n.y })}
                        class="press w-12 grid place-items-center border-l border-rule text-ink-3"><LocateFixed size={17} /></button>
                    </div>
                  ))}
                </div>
                <div class="px-3 pt-4 pb-1.5 cap text-sm text-ink-2">All journals</div>
              </>
            )}
            {results == null ? <p class="p-3 text-ink-2 inline-flex items-center gap-2"><Loader2 size={16} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Loading…</p>
              : results.length === 0 ? <Empty icon={Search}>{query ? `No journal mentions “${query}”.` : "This world has no journals."}</Empty> : (
              <div class="ruled border-b border-rule">
                {results.map((j) => (
                  <div key={j.uuid}>
                    <button type="button" onClick={() => open(j.uuid)} aria-current={page?.entryUuid === j.uuid ? "page" : undefined}
                      class={`press w-full text-left px-3 py-2 min-h-12 ${page?.entryUuid === j.uuid ? "bg-brass-soft" : ""}`}>
                      <span class="block font-semibold truncate">{j.name}</span>
                      {j.folder && <span class="block text-sm text-ink-2 truncate">{j.folder}</span>}
                    </button>
                    {query && j.pages?.length > 0 && (
                      <div class="pb-1.5">
                        {j.pages.map((p) => (
                          <button type="button" key={p.uuid} onClick={() => open(p.uuid)}
                            class={`press w-full flex items-center gap-1.5 text-left text-sm pl-5 pr-3 min-h-11 ${page?.uuid === p.uuid ? "bg-brass-soft" : "text-ink-2"}`}>
                            <CornerDownRight size={14} class="shrink-0 text-ink-3" aria-hidden="true" /><span class="truncate">{p.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </nav>
      )}
      <div ref={readerRef} class={`leaf flex-1 min-w-0 scroll-y ${showList ? "hidden md:block" : ""}`}>
        {!page ? (
          <div class="h-full grid place-items-center">
            <Empty icon={loading ? Loader2 : BookOpen} title={loading ? "Opening…" : "Nothing open"}>{loading ? "" : "Pick a journal or a map pin to read it here."}</Empty>
          </div>
        ) : (
          <article>
            <div class="sticky top-0 z-10 bg-leaf">
            <div class="bar">Reader<span class="bar-note truncate">{page.entryName}</span></div>
            <div class="border-b border-rule px-3 py-2 flex flex-wrap items-center gap-2">
              <Btn size="sm" class="md:hidden" onClick={() => setShowList(true)}><ChevronLeft size={16} aria-hidden="true" />Journals</Btn>
              <Btn size="sm" class="hidden md:inline-flex" onClick={() => setShowList(!showList)}>
                {showList ? <><PanelLeftClose size={16} aria-hidden="true" />Wide reading</> : <><PanelLeftOpen size={16} aria-hidden="true" />Show list</>}
              </Btn>
              <div class="flex-1" />
              {page.entryUuid !== page.uuid && (
                <Btn size="sm" onClick={() => act("journal.show", { uuid: page.entryUuid, force: true }, { success: "Journal shown to players" })}>Show whole journal</Btn>
              )}
              <Btn size="sm" tone="red" onClick={() => act("journal.show", { uuid: page.uuid, force: true }, { success: "Page shown to players" })}><Eye size={16} aria-hidden="true" />Show players</Btn>
            </div>
            </div>
            <div class="max-w-3xl mx-auto px-4 sm:px-8 py-5">
              <div class="text-ink-2">{page.entryName}</div>
              <h1 class="cap text-[2.5rem] leading-[1.05] mb-4">{page.name}</h1>
              {page.pages?.length > 12 && (
                <div class="flex items-center gap-2 mb-5">
                  <Btn size="sm" aria-label="Previous page" disabled={idx <= 0} onClick={() => open(page.pages[idx - 1].uuid)}><ChevronLeft size={18} /></Btn>
                  <select class="inp flex-1" aria-label="Page" value={page.uuid} onChange={(e) => open(e.currentTarget.value)}>
                    {page.pages.map((p, i) => <option key={p.uuid} value={p.uuid}>{i + 1}. {p.name}</option>)}
                  </select>
                  <Btn size="sm" aria-label="Next page" disabled={idx >= page.pages.length - 1} onClick={() => open(page.pages[idx + 1].uuid)}><ChevronRight size={18} /></Btn>
                </div>
              )}
              {page.pages?.length > 1 && page.pages.length <= 12 && (
                <div ref={pagesFade} class="flex gap-1.5 overflow-x-auto no-scrollbar edge-fade mb-5 pb-1" role="tablist" aria-label="Pages">
                  {page.pages.map((p) => (
                    <button type="button" role="tab" aria-selected={p.uuid === page.uuid} key={p.uuid} onClick={() => open(p.uuid)}
                      class={`press shrink-0 rounded border px-3 min-h-11 text-sm font-semibold ${p.uuid === page.uuid ? "bg-ink text-leaf border-ink" : "bg-leaf-2 border-rule-strong text-ink-2"}`}>{p.name}</button>
                  ))}
                </div>
              )}
              {page.type === "image" && (page.src ? (
                // The whole picture is a button: it opens the viewer at full size, to zoom and pan with a mouse or fingers.
                <button type="button" onClick={() => openImage({ src: page.src, alt: page.name })} title="Open full size to zoom"
                  aria-label={`${page.name}: open full size to zoom`} class="press relative block w-full mb-3 rounded overflow-hidden cursor-zoom-in">
                  <Img src={page.src} size={inlineSize} class="w-full !object-contain" alt="" />
                  <span class="absolute right-2 top-2 inline-flex items-center gap-1.5 rounded border border-rule-strong bg-leaf text-ink text-sm font-semibold px-3 min-h-11 shadow-[var(--shadow)]" aria-hidden="true">
                    <ZoomIn size={16} />Zoom
                  </span>
                </button>
              ) : <Img src={page.src} size={inlineSize} class="w-full rounded mb-3 !object-contain" alt={page.name} />)}
              {page.type === "video" && page.src && <video src={page.src} controls playsInline class="w-full rounded mb-3" />}
              {page.type === "pdf" && page.src && <a href={page.src} target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 underline text-ox-hi font-semibold">Open the PDF<ExternalLink size={15} aria-hidden="true" /></a>}
              {page.html && <FoundryHtml html={page.html} onRoll={onRoll} onLink={onLink} />}
              {page.caption && <p class="text-ink-2 italic mt-2">{page.caption}</p>}
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
