// Deck: pages of keys you lay out yourself. Edit mode adds drag-to-reorder, a form-based key editor,
// undo, and layout export/import.
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Pencil, Check, Plus, Sparkles, Download, Upload, Undo2, RefreshCw, GripVertical, Zap, Search, Copy, Play,
  ChevronLeft, ChevronRight, FileJson, X, LayoutGrid, ArrowLeftRight,
} from "lucide-preact";
import { deck, state, act, toast } from "../store.js";
import { request } from "../net/socket.js";
import { DeckButton, HoldButton } from "../components/DeckButton.jsx";
import { Btn, Drawer, Empty, Segmented, colorNames, COLORS, thumb } from "../components/ui.jsx";
import { CATALOG, CATALOG_GROUPS, catalogFor, catalogById, entryId, coerceField } from "../lib/catalog.js";
import { ICONS, ICON_NAMES, iconFor, isImageIcon } from "../lib/icons.js";
import { needsHold } from "../lib/live.js";
import { uid, history, mutate, undo, moveItem } from "../lib/deckEdit.js";

// Keys grow to fill big screens but stop at a comfortable size (and never shrink below a touch target).
const KEY_MAX_PX = 240;

/** Live keys for the scene being viewed: lights, darkness, playlists, combatants. */
function sceneButtons(s) {
  const buttons = [];
  const add = (b) => buttons.push({ id: uid(), ...b });
  add({ label: "Lights on", icon: "lucide:lightbulb", color: "amber", action: "light.all", params: { on: true } });
  add({ label: "Snuff all", icon: "lucide:lightbulb-off", color: "slate", action: "light.all", params: { on: false } });
  for (const v of [0, 0.5, 1]) add({ label: `Darkness ${v * 100}%`, icon: v === 0 ? "lucide:sun" : v === 1 ? "lucide:moon" : "lucide:dusk", color: "indigo", action: "scene.darkness", params: { value: v, animate: true } });
  for (const g of s.lightGroups) add({ label: g.name, icon: g.kind === "area" ? "lucide:castle" : "lucide:flame", color: "amber", action: "light.group", params: { group: g.name, kind: g.kind, on: "toggle" } });
  for (const p of s.playlists.filter((x) => x.sounds.length).slice(0, 8)) add({ label: p.name, icon: "lucide:music", color: "emerald", action: "audio.playlist", params: { playlistId: p.id, name: p.name, play: "toggle" } });
  add({ label: "Stop audio", icon: "lucide:stop", color: "red", action: "audio.stopAll", params: {} });
  for (const c of (s.combat?.combatants ?? []).filter((x) => x.tokenId).slice(0, 12)) add({ label: c.name, icon: "", color: c.isNPC ? "red" : "sky", action: "token.control", params: { tokenId: c.tokenId, name: c.name, pan: true } });
  return buttons;
}

export function DeckView() {
  const doc = deck.value;
  const [pageId, setPageId] = useState(() => localStorage.getItem("ftd.page"));
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState(null); // { where: "page"|"hotbar", button }
  const [naming, setNaming] = useState(null); // null | "new" | "rename"
  const [importing, setImporting] = useState(null); // parsed layout awaiting a choice
  const fileRef = useRef();
  if (!doc) return <Empty>Loading deck…</Empty>;
  const macrosPage = pageId === "__macros";
  const page = macrosPage ? null : doc.pages.find((p) => p.id === pageId) ?? doc.pages[0];
  const selectPage = (id) => { setPageId(id); localStorage.setItem("ftd.page", id); };
  const pageOf = (d) => d.pages.find((p) => p.id === page.id);

  const generatePage = () => {
    const s = state.value;
    if (!s.scene) return toast("No scene is being viewed in Foundry", "error");
    const buttons = sceneButtons(s);
    const id = uid();
    mutate((d) => d.pages.push({ id, name: s.scene.name.slice(0, 24), columns: 6, buttons, source: { kind: "scene", sceneId: s.scene.id } }));
    selectPage(id);
    toast(`Made a page with ${buttons.length} live keys`, "ok");
  };
  const refreshPage = () => {
    const s = state.value;
    if (!s.scene) return toast("No scene is being viewed in Foundry", "error");
    mutate((d) => { const p = pageOf(d); p.buttons = sceneButtons(s); p.source = { kind: "scene", sceneId: s.scene.id }; });
    toast(`Rebuilt from ${s.scene.name}`, "ok");
  };
  const importHotbar = () => {
    const macros = state.value.hotbar ?? [];
    if (!macros.length) return toast("Your Foundry hotbar is empty", "error");
    const buttons = macros.map((m) => ({ id: uid(), label: m.name.slice(0, 40), icon: m.img || "lucide:zap", color: "slate", action: "macro.execute", params: { id: m.id, name: m.name } }));
    const id = uid();
    mutate((d) => d.pages.push({ id, name: "Foundry hotbar", columns: 5, buttons }));
    selectPage(id);
    toast(`Copied ${buttons.length} macros`, "ok");
  };
  const exportLayout = () => {
    const { rev, ...layout } = doc;
    const blob = new Blob([JSON.stringify({ format: "foundry-touch-deck/layout", version: 1, ...layout }, null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "touch-deck-layout.json" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const readImport = async (file) => {
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.pages) || data.pages.some((p) => !Array.isArray(p.buttons))) throw new Error("This file isn't a Touch Deck layout.");
      setImporting(data);
    } catch (e) { toast(e.message.startsWith("This file") ? e.message : "Couldn't read that file as JSON.", "error"); }
  };
  const applyImport = (mode) => {
    const data = importing;
    setImporting(null);
    const fresh = data.pages.map((p) => ({ ...p, id: uid(), buttons: p.buttons.map((b) => ({ ...b, id: uid() })) }));
    mutate((d) => {
      if (mode === "replace") { d.pages = fresh; if (Array.isArray(data.hotbar)) d.hotbar = data.hotbar.map((b) => ({ ...b, id: uid() })); }
      else d.pages.push(...fresh);
    });
    selectPage(fresh[0]?.id);
    toast(mode === "replace" ? "Layout replaced. Undo is in the toolbar." : `Added ${fresh.length} page${fresh.length === 1 ? "" : "s"}`, "ok");
  };
  const saveName = (name) => {
    const n = name.trim().slice(0, 40);
    if (!n) return setNaming(null);
    if (naming === "new") { const id = uid(); mutate((d) => d.pages.push({ id, name: n, columns: 5, buttons: [] })); selectPage(id); }
    else mutate((d) => { pageOf(d).name = n; });
    setNaming(null);
  };
  const reorder = (where, from, to) => mutate((d) => { moveItem(where === "hotbar" ? d.hotbar : pageOf(d).buttons, from, to); });
  const pageIndex = page ? doc.pages.findIndex((p) => p.id === page.id) : -1;
  const movePage = (dir) => {
    if (pageIndex < 0 || pageIndex + dir < 0 || pageIndex + dir >= doc.pages.length) return;
    mutate((d) => { moveItem(d.pages, pageIndex, pageIndex + dir); });
  };
  /** Copy or move a key to another page ("__hotbar" = the pinned hotbar). */
  const sendKey = (button, from, toPage, moveIt) => {
    const { _new, ...clean } = button;
    const copy = { ...structuredClone(clean), id: uid() };
    const target = toPage === "__hotbar" ? "the pinned hotbar" : `“${doc.pages.find((p) => p.id === toPage)?.name ?? "page"}”`;
    mutate((d) => {
      const dest = toPage === "__hotbar" ? d.hotbar : d.pages.find((p) => p.id === toPage)?.buttons;
      if (!dest) return;
      dest.push(copy);
      if (moveIt) {
        if (from === "hotbar") d.hotbar = d.hotbar.filter((x) => x.id !== clean.id);
        else { const p = pageOf(d); p.buttons = p.buttons.filter((x) => x.id !== clean.id); }
      }
    }).then((ok) => { if (ok) toast(`${moveIt ? "Moved" : "Copied"} to ${target}. Undo is in the toolbar.`, "ok", 2200); });
    if (moveIt) setEdit(null);
  };
  const cols = page ? colsFor(page.columns) : 5;

  return (
    <div class="p-3">
      <div class="flex items-end gap-2 border-b-2 border-ink mb-3">
        <div class="flex items-end gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0" role="tablist" aria-label="Deck pages">
          {doc.pages.map((p) => (
            <button type="button" role="tab" aria-selected={page?.id === p.id} key={p.id} onClick={() => selectPage(p.id)}
              class={`press shrink-0 rounded-t px-4 min-h-11 cap text-lg ${page?.id === p.id ? "bg-ink text-leaf" : "text-ink-2 hover:bg-leaf-2"}`}>{p.name}</button>
          ))}
          <button type="button" role="tab" aria-selected={macrosPage} onClick={() => selectPage("__macros")}
            class={`press shrink-0 rounded-t px-4 min-h-11 cap text-lg inline-flex items-center gap-1.5 ${macrosPage ? "bg-ink text-leaf" : "text-ink-2 hover:bg-leaf-2"}`}>
            <Zap size={16} aria-hidden="true" />All macros
          </button>
        </div>
        <div class="flex items-center gap-1.5 pb-1.5 shrink-0">
          {editing && history.value.length > 0 && <Btn size="sm" onClick={undo}><Undo2 size={16} aria-hidden="true" />Undo</Btn>}
          <Btn size="sm" tone={editing ? "amber" : "slate"} onClick={() => { setEditing(!editing); setNaming(null); }}>
            {editing ? <><Check size={16} aria-hidden="true" />Done</> : <><Pencil size={16} aria-hidden="true" />Edit deck</>}
          </Btn>
        </div>
      </div>

      {editing && (
        <div class="leaf mb-3">
          <div class="bar">Edit deck<span class="bar-note">Drag a key by its grip to move it. Tap a key to change it.</span></div>
          <div class="p-2.5 flex flex-wrap items-center gap-2">
            {naming ? <NameInput initial={naming === "rename" ? page?.name : ""} label={naming === "new" ? "New page name" : "Page name"} onDone={saveName} onCancel={() => setNaming(null)} /> : <>
              <Btn size="sm" onClick={() => setNaming("new")}><Plus size={16} aria-hidden="true" />New page</Btn>
              <Btn size="sm" onClick={generatePage}><Sparkles size={16} aria-hidden="true" />Page from this scene</Btn>
              <Btn size="sm" onClick={importHotbar}><Zap size={16} aria-hidden="true" />Copy Foundry hotbar</Btn>
              <span class="w-px self-stretch bg-rule mx-1" aria-hidden="true" />
              <Btn size="sm" onClick={exportLayout}><Download size={16} aria-hidden="true" />Export layout</Btn>
              <Btn size="sm" onClick={() => fileRef.current?.click()}><Upload size={16} aria-hidden="true" />Import layout</Btn>
              <input ref={fileRef} type="file" accept="application/json,.json" class="hidden" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) readImport(f); }} />
            </>}
          </div>
          {importing && (
            <div class="px-3 py-2.5 border-t border-rule bg-brass-soft flex flex-wrap items-center gap-2" role="alert">
              <FileJson size={18} aria-hidden="true" />
              <span class="flex-1 min-w-48">This layout has {importing.pages.length} page{importing.pages.length === 1 ? "" : "s"}. Add them, or replace your whole deck?</span>
              <Btn size="sm" tone="amber" onClick={() => applyImport("add")}>Add pages</Btn>
              <Btn size="sm" tone="red" onClick={() => applyImport("replace")}>Replace deck</Btn>
              <Btn size="sm" onClick={() => setImporting(null)}><X size={16} aria-hidden="true" />Cancel</Btn>
            </div>
          )}
          {page && !naming && (
            <div class="px-2.5 py-2 border-t border-rule flex flex-wrap items-center gap-2">
              <span class="cap text-ink-2 mr-1">This page</span>
              <Btn size="sm" onClick={() => setNaming("rename")}><Pencil size={15} aria-hidden="true" />Rename</Btn>
              {doc.pages.length > 1 && (
                <span class="inline-flex gap-1" role="group" aria-label="Page order">
                  <Btn size="sm" disabled={pageIndex <= 0} onClick={() => movePage(-1)} aria-label="Move page left"><ChevronLeft size={16} aria-hidden="true" />Move left</Btn>
                  <Btn size="sm" disabled={pageIndex >= doc.pages.length - 1} onClick={() => movePage(1)} aria-label="Move page right">Move right<ChevronRight size={16} aria-hidden="true" /></Btn>
                </span>
              )}
              <Segmented label="Columns" value={page.columns} onChange={(n) => mutate((d) => { pageOf(d).columns = n; })}
                options={[3, 4, 5, 6, 8].map((n) => ({ value: n, label: `${n} across` }))} />
              {page.source?.kind === "scene" && <Btn size="sm" onClick={refreshPage}><RefreshCw size={15} aria-hidden="true" />Rebuild from this scene</Btn>}
              {doc.pages.length > 1 && <HoldButton onConfirm={() => { mutate((d) => { d.pages = d.pages.filter((p) => p.id !== page.id); }); toast("Page deleted. Undo is in the toolbar.", "info"); }}>Hold: delete page</HoldButton>}
            </div>
          )}
        </div>
      )}

      {macrosPage ? <MacroGrid /> : page ? (
        <SortableGrid
          editing={editing}
          items={page.buttons}
          onMove={(from, to) => reorder("page", from, to)}
          class="grid gap-3 mx-auto"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: `calc(${cols * KEY_MAX_PX}px + ${(cols - 1) * 0.75}rem)` }}
          render={(b) => <DeckButton button={b} editing={editing} onEdit={(button) => setEdit({ where: "page", button })} />}
          tail={editing && (
            <button type="button" onClick={() => setEdit({ where: "page", button: { id: uid(), label: "New key", icon: "lucide:sparkles", color: "slate", action: "macro.execute", params: { name: "" }, _new: true } })}
              class="press aspect-square rounded border-2 border-dashed border-rule-strong text-ink-2 flex flex-col items-center justify-center gap-1 font-semibold">
              <Plus size={32} aria-hidden="true" />Add key
            </button>
          )}
          empty={!editing && <Empty icon={LayoutGrid} title="An empty page">Tap “Edit deck”, then “Add key”.</Empty>}
        />
      ) : <Empty>No pages.</Empty>}

      {editing && (
        <div class="leaf mt-5">
          <div class="bar">Pinned hotbar<span class="bar-note">Shown at the bottom of every tab</span></div>
          <div class="p-3">
            <SortableGrid editing inline items={doc.hotbar} onMove={(from, to) => reorder("hotbar", from, to)} class="flex flex-wrap gap-2"
              render={(b) => <DeckButton button={b} compact editing onEdit={(button) => setEdit({ where: "hotbar", button })} />}
              tail={<Btn class="h-14" onClick={() => setEdit({ where: "hotbar", button: { id: uid(), label: "New key", icon: "lucide:sparkles", color: "slate", action: "combat.next", params: {}, _new: true } })}><Plus size={16} aria-hidden="true" />Add key</Btn>} />
          </div>
        </div>
      )}

      <ButtonEditor
        edit={edit}
        onClose={() => setEdit(null)}
        onSave={(button) => {
          const { _new, ...clean } = button;
          mutate((d) => {
            const list = edit.where === "hotbar" ? d.hotbar : pageOf(d).buttons;
            const i = list.findIndex((x) => x.id === clean.id);
            if (i >= 0) list[i] = clean; else list.push(clean);
          });
          setEdit(null);
        }}
        onDuplicate={(button) => {
          const { _new, ...clean } = button;
          const copy = { ...structuredClone(clean), id: uid(), label: `${clean.label} copy`.slice(0, 40) };
          mutate((d) => {
            const list = edit.where === "hotbar" ? d.hotbar : pageOf(d).buttons;
            const i = list.findIndex((x) => x.id === clean.id);
            list.splice(i >= 0 ? i + 1 : list.length, 0, copy);
          });
          setEdit({ where: edit.where, button: copy });
          toast("Copied. You're editing the copy.", "info", 1800);
        }}
        onDelete={(button) => {
          mutate((d) => {
            if (edit.where === "hotbar") d.hotbar = d.hotbar.filter((x) => x.id !== button.id);
            else { const p = pageOf(d); p.buttons = p.buttons.filter((x) => x.id !== button.id); }
          });
          setEdit(null);
          toast("Key deleted. Undo is in the toolbar.", "info");
        }}
        pages={doc.pages}
        where={edit?.where}
        currentPageId={page?.id}
        onSendTo={(button, toPage, moveIt) => sendKey(button, edit.where, toPage, moveIt)}
        onMove={(button, dir) => {
          const list = edit.where === "hotbar" ? doc.hotbar : page.buttons;
          const i = list.findIndex((x) => x.id === button.id);
          if (i >= 0 && i + dir >= 0 && i + dir < list.length) reorder(edit.where, i, i + dir);
        }}
      />
    </div>
  );
}

function NameInput({ initial = "", label, onDone, onCancel }) {
  const [v, setV] = useState(initial);
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <form class="flex flex-wrap items-center gap-2 flex-1" onSubmit={(e) => { e.preventDefault(); onDone(v); }}>
      <input ref={ref} class="inp !w-72 max-w-full" aria-label={label} placeholder={label} maxLength={40} value={v}
        onInput={(e) => setV(e.currentTarget.value)} onKeyDown={(e) => e.key === "Escape" && onCancel()} />
      <Btn size="sm" tone="amber" type="submit" disabled={!v.trim()}><Check size={16} aria-hidden="true" />Save</Btn>
      <Btn size="sm" onClick={onCancel}>Cancel</Btn>
    </form>
  );
}

/**
 * Drag-to-reorder by a grip handle (so the page still scrolls when you touch a key).
 * Pointer events, so it works the same with a finger, a pencil or a mouse.
 */
function SortableGrid({ editing, items, onMove, render, tail, empty, class: cls, style, inline }) {
  const [drag, setDrag] = useState(null); // { from, over, x, y }
  const root = useRef();
  if (!items.length && !tail) return empty || null;
  const indexAt = (x, y) => {
    const el = document.elementFromPoint(x, y)?.closest?.("[data-sort-idx]");
    return el && root.current?.contains(el) ? Number(el.dataset.sortIdx) : null;
  };
  const down = (i) => (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ from: i, over: i });
  };
  const move = (e) => {
    if (!drag) return;
    const over = indexAt(e.clientX, e.clientY);
    if (over != null && over !== drag.over) setDrag({ ...drag, over });
  };
  const up = () => {
    if (drag && drag.over !== drag.from) onMove(drag.from, drag.over);
    setDrag(null);
  };
  const keyMove = (i) => (e) => {
    const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (d && i + d >= 0 && i + d < items.length) { e.preventDefault(); onMove(i, i + d); }
  };
  return (
    <div ref={root} class={cls} style={style}>
      {items.map((b, i) => {
        const dragged = drag?.from === i;
        const over = drag && drag.over === i && drag.from !== i;
        return (
          <div key={b.id} data-sort-idx={i} style={inline ? undefined : { containerType: "inline-size" }} class={`relative ${inline ? "flex items-stretch" : ""} ${dragged ? "opacity-40" : ""} ${over ? "outline-[3px] outline-brass outline-offset-2 rounded" : ""}`}>
            {!inline && render(b)}
            {editing && (
              <button type="button" aria-label={`Move ${b.label}. Drag, or use the arrow keys.`}
                onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={keyMove(i)}
                class={`grid place-items-center text-leaf bg-ink/80 cursor-grab active:cursor-grabbing ${inline ? "w-9 rounded-l -mr-px" : "absolute top-0 left-0 w-10 h-10 rounded-br"}`}
                style={{ touchAction: "none" }}>
                <GripVertical size={18} aria-hidden="true" />
              </button>
            )}
            {inline && render(b)}
          </div>
        );
      })}
      {tail}
    </div>
  );
}

/** Every world macro, searchable, one tap to run (no deck setup needed). */
function MacroGrid() {
  const [q, setQ] = useState("");
  const all = state.value.macros ?? [];
  const macros = all.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div class="leaf">
      <div class="bar">All macros<span class="bar-note">{all.length} in this world</span></div>
      <div class="p-3">
        <div class="relative max-w-sm mb-3">
          <Search size={18} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
          <input class="inp !pl-10" type="search" aria-label="Search macros" placeholder="Search macros" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {macros.map((m) => (
            <button type="button" key={m.id} onClick={() => act("macro.execute", { id: m.id }, { success: m.name })}
              class="press flex flex-col items-center justify-center gap-1.5 rounded border border-rule-strong bg-leaf-2 p-2 min-h-24 text-center">
              {m.img ? <img src={thumb(m.img, 40)} alt="" class="w-10 h-10 object-contain" loading="lazy" decoding="async" /> : <Zap size={28} class="text-ink-3" aria-hidden="true" />}
              <span class="text-sm font-semibold leading-tight line-clamp-2">{m.name}</span>
            </button>
          ))}
        </div>
        {!macros.length && <Empty icon={Zap}>{all.length ? `No macro matches “${q}”.` : "This world has no macros yet."}</Empty>}
      </div>
    </div>
  );
}

// Fewer columns on narrow screens (phones, split view) regardless of page setting.
function colsFor(n) {
  const w = window.innerWidth;
  if (w < 500) return Math.min(n, 3);
  if (w < 800) return Math.min(n, 4);
  return n;
}

function ButtonEditor({ edit, onClose, onSave, onDuplicate, onDelete, onMove, onSendTo, pages = [], where, currentPageId }) {
  const [b, setB] = useState(null);
  const [paramsText, setParamsText] = useState("");
  const [err, setErr] = useState(null);
  const [pickQ, setPickQ] = useState("");
  const [iconQ, setIconQ] = useState("");
  const [weather, setWeather] = useState(null); // FXMaster presets, loaded when the weather picker opens
  const open = !!edit;
  if (open && (!b || b.id !== edit.button.id)) {
    setB(edit.button);
    setParamsText(JSON.stringify(edit.button.params ?? {}, null, 2));
    setErr(null);
    setPickQ("");
  }
  if (!open || !b) return null;
  const s = state.value;
  const entry = catalogFor(b.action, params0(paramsText));
  const set = (patch) => setB({ ...b, ...patch });
  const parsed = () => { try { return JSON.parse(paramsText || "{}"); } catch { return null; } };
  const params = parsed();
  const setParams = (p) => { setParamsText(JSON.stringify(p, null, 2)); setErr(null); };
  const setField = (f, raw) => {
    const next = { ...(params ?? {}) };
    const v = coerceField(f, raw);
    if (v === "" && f.type === "select") delete next[f.key]; else next[f.key] = v;
    // Typing a name after picking from the list unlinks the pick, so the key runs what you typed.
    for (const k of f.clears ?? []) delete next[k];
    setParams(next);
  };

  const fresh = (label) => b.label === "New key" || !b.label ? label : b.label;
  const pickers = {
    macro: s.macros?.map((m) => ({ label: m.name, icon: m.img, on: params?.id === m.id, apply: () => { setParams({ ...params, name: m.name, id: m.id }); set({ label: fresh(m.name), icon: b.icon === "lucide:sparkles" && m.img ? m.img : b.icon }); } })),
    playlist: s.playlists?.map((p) => ({ label: p.name, on: params?.playlistId === p.id, apply: () => { setParams({ ...params, name: p.name, playlistId: p.id }); set({ label: fresh(p.name) }); } })),
    tile: s.tiles?.map((t) => ({ label: t.label, icon: t.img, on: params?.tileId === t.id, apply: () => { setParams({ ...params, tileId: t.id }); set({ label: fresh(t.label) }); } })),
    table: s.gm?.tables?.map((t) => ({ label: t.name, icon: t.img, on: params?.tableId === t.id, apply: () => { setParams({ ...params, tableId: t.id }); set({ label: fresh(t.name) }); } })),
    token: s.tokens?.map((t) => ({ label: t.name, icon: t.img, on: params?.tokenId === t.id, apply: () => { setParams({ ...params, tokenId: t.id, name: t.name }); set({ label: fresh(t.name), icon: "" }); } })),
    condition: s.statuses?.map((st) => ({ label: st.name, sub: st.kind === "dfreds" ? "Convenient Effect" : null, icon: st.img, on: params?.statusId === st.id, apply: () => { setParams({ ...params, statusId: st.id }); set({ label: fresh(st.name), icon: b.icon === "lucide:sparkles" && st.img ? st.img : b.icon }); } })),
    region: (s.regions ?? []).flatMap((r) => r.behaviors.map((x) => ({ label: `${r.name} · ${x.name}`, sub: x.disabled ? "Off now" : "On now", on: params?.regionId === r.id && params?.behaviorId === x.id, apply: () => { setParams({ ...params, regionId: r.id, behaviorId: x.id }); set({ label: fresh(`${r.name} · ${x.name}`.slice(0, 40)) }); } }))),
    area: (s.lightGroups ?? []).filter((g) => g.kind === "area").map((g) => ({ label: g.name, sub: `${g.count} light${g.count === 1 ? "" : "s"}`, on: params?.group === g.name, apply: () => { setParams({ ...params, group: g.name, kind: "area" }); set({ label: fresh(g.name), icon: b.icon === "lucide:sparkles" ? "lucide:castle" : b.icon }); } })),
    lightTag: (s.lightGroups ?? []).filter((g) => g.kind !== "area").map((g) => ({ label: g.name, sub: `${g.count} light${g.count === 1 ? "" : "s"}`, on: params?.group === g.name, apply: () => { const { kind, ...rest } = params ?? {}; setParams({ ...rest, group: g.name }); set({ label: fresh(g.name), icon: b.icon === "lucide:sparkles" ? "lucide:lightbulb" : b.icon }); } })),
    weather: (weather ?? []).map((w) => ({ label: w.label, on: params?.name === w.name, apply: () => { setParams({ ...params, name: w.name }); set({ label: fresh(w.label), icon: b.icon === "lucide:sparkles" ? "lucide:rain" : b.icon }); } })),
  };
  if (entry?.picker === "weather" && weather == null && s.capabilities?.fxmaster) {
    setWeather([]);
    request("weather.list").then((r) => setWeather(r?.presets ?? [])).catch(() => setWeather([]));
  }
  const caps = s.capabilities ?? {};
  const hold = needsHold(b);
  const options = (entry?.picker ? pickers[entry.picker] ?? [] : []).filter((o) => !pickQ || o.label.toLowerCase().includes(pickQ.toLowerCase()));
  const icons = ICON_NAMES.filter((n) => !iconQ || n.includes(iconQ.toLowerCase()));
  const customIcon = b.icon && !b.icon.startsWith("lucide:") ? b.icon : "";

  return (
    <Drawer open={open} onClose={onClose} title={edit.button._new ? "New key" : `Edit “${edit.button.label}”`} wide>
      <div class="grid gap-5 md:grid-cols-[180px_minmax(0,1fr)]">
        <div class="md:sticky md:top-0 self-start">
          <div class="cap text-ink-2 mb-1.5">Preview</div>
          <div class="w-40" style={{ containerType: "inline-size" }}><DeckButton button={b} onEdit={() => {}} editing={false} /></div>
          <Btn size="sm" class="w-40 mt-2" onClick={() => act(b.action, params ?? {}, { success: "Sent to Foundry" })}><Play size={15} aria-hidden="true" />Try it</Btn>
        </div>
        <div class="flex flex-col gap-5 min-w-0">
          <Field label="Label"><input class="inp" value={b.label} maxLength={40} onInput={(e) => set({ label: e.currentTarget.value })} /></Field>

          <fieldset>
            <legend class="cap text-ink-2 mb-1.5">What it does</legend>
            <select class="inp" aria-label="Action" value={entry ? entryId(entry) : b.action} onChange={(e) => {
              const c = catalogById(e.currentTarget.value);
              if (!c) return;
              set({ action: c.action });
              setParams(c.params);
              setPickQ("");
            }}>
              {CATALOG_GROUPS.map((g) => (
                <optgroup key={g} label={g}>
                  {CATALOG.filter((c) => c.group === g && (!c.cap || caps[c.cap] || c === entry)).map((c) => <option key={entryId(c)} value={entryId(c)}>{c.label}</option>)}
                </optgroup>
              ))}
              {!entry && <option value={b.action}>{b.action} (custom)</option>}
            </select>
          </fieldset>

          {entry?.picker && (
            <fieldset>
              <legend class="cap text-ink-2 mb-1.5">Choose {PICKER_NAME[entry.picker] ?? `a ${entry.picker}`}</legend>
              <input class="inp mb-2" type="search" aria-label={`Search: ${PICKER_NAME[entry.picker] ?? entry.picker}`} placeholder="Search" value={pickQ} onInput={(e) => setPickQ(e.currentTarget.value)} />
              <div class="ruled border border-rule rounded max-h-56 scroll-y">
                {options.length ? options.map((o, i) => (
                  <button type="button" key={i} onClick={o.apply} aria-pressed={!!o.on}
                    class={`press w-full flex items-center gap-2 text-left px-3 min-h-11 ${o.on ? "bg-brass-soft font-semibold" : ""}`}>
                    {o.icon && isImageIcon(o.icon) && <img src={thumb(o.icon, 28)} alt="" class="w-7 h-7 object-contain shrink-0" loading="lazy" />}
                    <span class="truncate flex-1">{o.label}</span>
                    {o.sub && <span class="text-sm text-ink-3 shrink-0">{o.sub}</span>}
                    {o.on && <Check size={16} aria-hidden="true" />}
                  </button>
                )) : <p class="p-3 text-ink-2">{PICKER_EMPTY[entry.picker] && !pickQ ? PICKER_EMPTY[entry.picker] : `Nothing to choose from${pickQ ? ` for “${pickQ}”` : " in this world"}.`}</p>}
              </div>
            </fieldset>
          )}

          {entry?.fields?.length > 0 && (
            <fieldset class="grid sm:grid-cols-2 gap-3">
              <legend class="cap text-ink-2 mb-1.5">Settings</legend>
              {entry.fields.map((f) => <ParamField key={f.key} field={f} value={params?.[f.key]} onChange={(v) => setField(f, v)} />)}
            </fieldset>
          )}

          <fieldset>
            <legend class="cap text-ink-2 mb-1.5">Icon</legend>
            <input class="inp mb-2" type="search" aria-label="Search icons" placeholder="Search icons: fire, door, music…" value={iconQ} onInput={(e) => setIconQ(e.currentTarget.value)} />
            <div class="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1 max-h-52 scroll-y p-0.5">
              <button type="button" onClick={() => set({ icon: "" })} aria-pressed={!b.icon} title="No icon"
                class={`press h-11 rounded border text-xs font-semibold ${!b.icon ? "border-brass bg-brass-soft" : "border-rule bg-leaf-2 text-ink-2"}`}>None</button>
              {icons.map((n) => {
                const I = ICONS[n];
                const on = b.icon === `lucide:${n}` || (iconFor(b.icon) === I && !b.icon.startsWith("lucide:"));
                return (
                  <button type="button" key={n} title={n} aria-label={n} aria-pressed={on} onClick={() => set({ icon: `lucide:${n}` })}
                    class={`press h-11 rounded border grid place-items-center ${on ? "border-brass bg-brass-soft" : "border-rule bg-leaf-2"}`}><I size={20} aria-hidden="true" /></button>
                );
              })}
            </div>
            <label class="flex flex-col gap-1.5 mt-2">
              <span class="text-sm text-ink-2">Or an image path, URL or emoji</span>
              <input class="inp" placeholder="icons/svg/dice-target.svg" value={customIcon} onInput={(e) => set({ icon: e.currentTarget.value })} />
            </label>
          </fieldset>

          <fieldset>
            <legend class="cap text-ink-2 mb-1.5">Colour</legend>
            <div class="flex flex-wrap gap-2">
              {colorNames.map((c) => (
                <button type="button" key={c} onClick={() => set({ color: c })} aria-label={c} aria-pressed={b.color === c}
                  class={`press w-11 h-11 rounded border-2 ${COLORS[c]} ${b.color === c ? "ring-2 ring-brass ring-offset-2 ring-offset-leaf" : ""}`} />
              ))}
            </div>
          </fieldset>

          <label class="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={hold} onChange={(e) => set({ hold: e.currentTarget.checked })} />
            <span>
              <span class="font-semibold">Hold to confirm</span>
              <span class="block text-sm text-ink-2">The key only fires after a press and hold, so a stray tap can't trigger it.{b.hold == null && hold ? " On by default for this action." : ""}</span>
            </span>
          </label>

          <details class="border border-rule rounded">
            <summary class="cursor-pointer px-3 min-h-11 flex items-center cap text-ink-2">Advanced: raw parameters</summary>
            <div class="p-3 pt-0">
              <textarea class="inp font-mono text-sm min-h-32" aria-label="Parameters as JSON" value={paramsText} onInput={(e) => { setParamsText(e.currentTarget.value); setErr(null); }} />
              {!params && <p class="text-bad text-sm mt-1">This isn't valid JSON yet.</p>}
            </div>
          </details>
          {err && <p class="text-bad font-semibold" role="alert">{err}</p>}

          <div class="flex flex-wrap gap-2 border-t border-rule pt-4">
            <Btn tone="amber" size="lg" onClick={() => { if (!params) return setErr("Fix the raw parameters first: they aren't valid JSON."); onSave({ ...b, params }); }}><Check size={18} aria-hidden="true" />Save key</Btn>
            {!edit.button._new && <>
              <Btn onClick={() => onDuplicate({ ...b, params: params ?? b.params })}><Copy size={16} aria-hidden="true" />Duplicate</Btn>
              <Btn aria-label="Move earlier" onClick={() => onMove(b, -1)}><ChevronLeft size={18} /></Btn>
              <Btn aria-label="Move later" onClick={() => onMove(b, 1)}><ChevronRight size={18} /></Btn>
              <SendTo label="Copy to page…" pages={pages} skip={where === "hotbar" ? "__hotbar" : null} onPick={(to) => onSendTo({ ...b, params: params ?? b.params }, to, false)} />
              <SendTo label="Move to page…" pages={pages} skip={where === "hotbar" ? "__hotbar" : currentPageId} onPick={(to) => onSendTo({ ...b, params: params ?? b.params }, to, true)} />
              <div class="flex-1" />
              <HoldButton class="min-h-11" onConfirm={() => onDelete(b)}>Hold: delete key</HoldButton>
            </>}
          </div>
        </div>
      </div>
    </Drawer>
  );
}

const params0 = (text) => { try { return JSON.parse(text || "{}"); } catch { return null; } };
const PICKER_NAME = { condition: "a condition", region: "a region behavior", area: "an area", lightTag: "a light group", weather: "a weather preset" };
const PICKER_EMPTY = {
  region: "No regions with behaviors on the scene you're viewing.",
  area: "No map-note areas with lights on the scene you're viewing.",
  lightTag: "No tagged light groups on this scene. You can still type a group name below.",
  weather: "No presets yet. FXMaster may still be loading, or not active.",
};

/** "Copy to page…" / "Move to page…": a native select, so it works the same everywhere. */
function SendTo({ label, pages, skip, onPick }) {
  const targets = [...pages.filter((p) => p.id !== skip).map((p) => ({ id: p.id, name: p.name })), ...(skip === "__hotbar" ? [] : [{ id: "__hotbar", name: "Pinned hotbar" }])];
  if (!targets.length) return null;
  return (
    <label class="inline-flex items-center gap-1.5">
      <ArrowLeftRight size={16} class="text-ink-3" aria-hidden="true" />
      <select class="inp !w-auto !min-h-11" aria-label={label} value="" onChange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ""; if (v) onPick(v); }}>
        <option value="">{label}</option>
        {targets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
}

function ParamField({ field: f, value, onChange }) {
  const wide = f.type === "text" || f.type === "range";
  const label = <span class="text-sm text-ink-2">{f.label}</span>;
  if (f.type === "toggle3" || f.type === "bool") {
    const opts = f.type === "toggle3"
      ? [{ value: "toggle", label: "Toggle" }, { value: true, label: "On" }, { value: false, label: "Off" }]
      : [{ value: true, label: "Yes" }, { value: false, label: "No" }];
    const cur = f.type === "toggle3" ? (value === "toggle" || value == null ? "toggle" : !!value) : !!value;
    return <div class="flex flex-col gap-1.5">{label}<Segmented label={f.label} value={cur} onChange={onChange} options={opts} /></div>;
  }
  if (f.type === "select") {
    return (
      <label class={`flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`}>{label}
        <select class="inp" value={value ?? ""} onChange={(e) => onChange(e.currentTarget.value)}>
          {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    );
  }
  if (f.type === "range") {
    return (
      <label class="flex flex-col gap-1.5 sm:col-span-2">{label}
        <span class="flex items-center gap-3">
          <input type="range" min="0" max="1" step="0.05" class="flex-1 h-10" value={value ?? 0} onInput={(e) => onChange(e.currentTarget.value)} />
          <span class="num text-lg w-14 text-right">{Math.round((value ?? 0) * 100)}%</span>
        </span>
      </label>
    );
  }
  return (
    <label class={`flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`}>{label}
      <input class="inp" type={f.type === "number" ? "number" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} value={value ?? ""} onInput={(e) => onChange(e.currentTarget.value)} />
    </label>
  );
}

function Field({ label, children }) {
  return <label class="flex flex-col gap-1.5"><span class="cap text-ink-2">{label}</span>{children}</label>;
}
