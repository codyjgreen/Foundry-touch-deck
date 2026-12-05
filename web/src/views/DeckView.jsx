import { useState } from "preact/hooks";
import { deck, state, act, toast } from "../store.js";
import { request } from "../net/socket.js";
import { DeckButton, HoldButton } from "../components/DeckButton.jsx";
import { Btn, Drawer, Empty, colorNames, COLORS, thumb } from "../components/ui.jsx";
import { CATALOG, catalogFor } from "../lib/catalog.js";

const uid = () => Math.random().toString(36).slice(2, 9);

export function DeckView() {
  const doc = deck.value;
  const [pageId, setPageId] = useState(() => localStorage.getItem("ftd.page"));
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState(null); // { where: "page"|"hotbar", button }
  if (!doc) return <Empty>Loading deck…</Empty>;
  const macrosPage = pageId === "__macros";
  const page = macrosPage ? null : doc.pages.find((p) => p.id === pageId) ?? doc.pages[0];
  const selectPage = (id) => { setPageId(id); localStorage.setItem("ftd.page", id); };

  async function save(next) {
    try { deck.value = await request("deck.save", { doc: next }); }
    catch (e) {
      toast(e.message, "error");
      if (e.code === "CONFLICT") deck.value = await request("deck.get");
    }
  }
  const mutate = (fn) => { const next = structuredClone(doc); fn(next); save(next); };

  /** One tap: a page of live keys for the current scene (areas, light groups, playlists, combatants). */
  const generatePage = () => {
    const s = state.value;
    if (!s.scene) return toast("No scene is being viewed in Foundry", "error");
    const buttons = [];
    const add = (b) => buttons.push({ id: uid(), ...b });
    add({ label: "Lights on", icon: "💡", color: "amber", action: "light.all", params: { on: true } });
    add({ label: "Snuff all", icon: "🌑", color: "slate", action: "light.all", params: { on: false } });
    for (const v of [0, 0.5, 1]) add({ label: `Dark ${v * 100}%`, icon: v === 0 ? "☀️" : v === 1 ? "🌙" : "🌗", color: "indigo", action: "scene.darkness", params: { value: v, animate: true } });
    for (const g of s.lightGroups) add({ label: g.name, icon: g.kind === "area" ? "🏛️" : "🔥", color: "amber", action: "light.group", params: { group: g.name, kind: g.kind, on: "toggle" } });
    for (const p of s.playlists.filter((x) => x.sounds.length).slice(0, 8)) add({ label: p.name, icon: "🎵", color: "emerald", action: "audio.playlist", params: { playlistId: p.id, name: p.name, play: "toggle" } });
    add({ label: "Stop audio", icon: "⏹️", color: "red", action: "audio.stopAll", params: {} });
    for (const c of (s.combat?.combatants ?? []).filter((x) => x.tokenId).slice(0, 12)) add({ label: c.name, icon: "", color: c.isNPC ? "red" : "sky", action: "token.control", params: { tokenId: c.tokenId, name: c.name, pan: true } });
    const id = uid();
    mutate((d) => d.pages.push({ id, name: s.scene.name.slice(0, 24), columns: 6, buttons }));
    selectPage(id);
    toast(`Created a page with ${buttons.length} live keys`, "ok");
  };

  /** Copy Foundry's macro hotbar (every filled slot, in slot order) into a deck page you can rearrange. */
  const importHotbar = () => {
    const macros = state.value.hotbar ?? [];
    if (!macros.length) return toast("Your Foundry hotbar is empty", "error");
    const buttons = macros.map((m) => ({ id: uid(), label: m.name.slice(0, 40), icon: m.img || "⚡", color: "slate", action: "macro.execute", params: { id: m.id, name: m.name } }));
    const id = uid();
    mutate((d) => d.pages.push({ id, name: "Foundry hotbar", columns: 5, buttons }));
    selectPage(id);
    toast(`Imported ${buttons.length} macros`, "ok");
  };

  const addPage = () => {
    const name = prompt("Page name?");
    if (!name) return;
    const id = uid();
    mutate((d) => d.pages.push({ id, name, columns: 5, buttons: [] }));
    selectPage(id);
  };

  return (
    <div class="p-3">
      <div class="flex items-center gap-2 mb-3 overflow-x-auto">
        {doc.pages.map((p) => (
          <button type="button" key={p.id} onClick={() => selectPage(p.id)}
            class={`press shrink-0 rounded-xl px-4 min-h-11 font-semibold border ${page?.id === p.id ? "bg-amber-500 text-black border-amber-300" : "bg-slate-800 border-slate-700"}`}>
            {p.name}
          </button>
        ))}
        <button type="button" onClick={() => selectPage("__macros")}
          class={`press shrink-0 rounded-xl px-4 min-h-11 font-semibold border ${macrosPage ? "bg-amber-500 text-black border-amber-300" : "bg-slate-900 border-slate-700 text-slate-300"}`}>
          ⚡ All macros
        </button>
        {editing && <Btn size="sm" onClick={addPage}>+ Page</Btn>}
        {editing && <Btn size="sm" tone="emerald" onClick={generatePage}>✨ Page from this scene</Btn>}
        {editing && <Btn size="sm" tone="indigo" onClick={importHotbar}>📥 Import Foundry hotbar</Btn>}
        <div class="flex-1" />
        <Btn size="sm" tone={editing ? "amber" : "slate"} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</Btn>
      </div>

      {editing && page && (
        <div class="flex flex-wrap gap-2 mb-3 items-center text-sm">
          <span class="text-slate-400">Columns</span>
          {[3, 4, 5, 6, 8].map((n) => (
            <Btn key={n} size="sm" active={page.columns === n} onClick={() => mutate((d) => { d.pages.find((p) => p.id === page.id).columns = n; })}>{n}</Btn>
          ))}
          <Btn size="sm" onClick={() => { const name = prompt("Rename page", page.name); if (name) mutate((d) => { d.pages.find((p) => p.id === page.id).name = name; }); }}>Rename</Btn>
          {doc.pages.length > 1 && <HoldButton onConfirm={() => mutate((d) => { d.pages = d.pages.filter((p) => p.id !== page.id); })}>Hold: delete page</HoldButton>}
        </div>
      )}

      {macrosPage ? <MacroGrid /> : page ? (
        <div class="grid gap-3" style={{ gridTemplateColumns: `repeat(${colsFor(page.columns)}, minmax(0, 1fr))`, maxWidth: `${colsFor(page.columns) * 190}px` }}>
          {page.buttons.map((b) => (
            <DeckButton key={b.id} button={b} editing={editing} onEdit={(button) => setEdit({ where: "page", button })} />
          ))}
          {editing && (
            <button type="button" onClick={() => setEdit({ where: "page", button: { id: uid(), label: "New", icon: "✨", color: "slate", action: "macro.execute", params: { name: "" }, _new: true } })}
              class="press aspect-square rounded-2xl border-2 border-dashed border-slate-600 text-slate-400 text-4xl">+</button>
          )}
        </div>
      ) : <Empty>No pages.</Empty>}

      {editing && (
        <div class="mt-6">
          <h3 class="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-2">Pinned hotbar (all tabs)</h3>
          <div class="flex flex-wrap gap-2">
            {doc.hotbar.map((b) => <DeckButton key={b.id} button={b} compact editing onEdit={(button) => setEdit({ where: "hotbar", button })} />)}
            <Btn onClick={() => setEdit({ where: "hotbar", button: { id: uid(), label: "New", icon: "✨", color: "slate", action: "combat.next", params: {}, _new: true } })}>+ Hotbar button</Btn>
          </div>
        </div>
      )}

      <ButtonEditor
        edit={edit}
        onClose={() => setEdit(null)}
        onSave={(button) => {
          const { _new, ...clean } = button;
          mutate((d) => {
            const list = edit.where === "hotbar" ? d.hotbar : d.pages.find((p) => p.id === page.id).buttons;
            const i = list.findIndex((x) => x.id === clean.id);
            if (i >= 0) list[i] = clean; else list.push(clean);
          });
          setEdit(null);
        }}
        onDelete={(button) => {
          mutate((d) => {
            if (edit.where === "hotbar") d.hotbar = d.hotbar.filter((x) => x.id !== button.id);
            else { const p = d.pages.find((p) => p.id === page.id); p.buttons = p.buttons.filter((x) => x.id !== button.id); }
          });
          setEdit(null);
        }}
        onMove={(button, dir) => mutate((d) => {
          const list = edit.where === "hotbar" ? d.hotbar : d.pages.find((p) => p.id === page.id).buttons;
          const i = list.findIndex((x) => x.id === button.id);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j], list[i]];
        })}
      />
    </div>
  );
}

/** Every world macro, searchable, one tap to run (no deck setup needed). */
function MacroGrid() {
  const [q, setQ] = useState("");
  const macros = (state.value.macros ?? []).filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <input class="inp !w-72 mb-3" type="search" placeholder={`Search ${state.value.macros?.length ?? 0} macros`} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {macros.map((m) => (
          <button type="button" key={m.id} onClick={() => act("macro.execute", { id: m.id }, { success: m.name })}
            class="press flex flex-col items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 p-2 min-h-24 text-center">
            {m.img ? <img src={thumb(m.img, 40)} alt="" class="w-10 h-10 object-contain" loading="lazy" decoding="async" /> : <span class="text-3xl">⚡</span>}
            <span class="text-xs font-semibold leading-tight line-clamp-2">{m.name}</span>
          </button>
        ))}
      </div>
      {!macros.length && <Empty>No macros match.</Empty>}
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

function ButtonEditor({ edit, onClose, onSave, onDelete, onMove }) {
  const [b, setB] = useState(null);
  const [paramsText, setParamsText] = useState("");
  const [err, setErr] = useState(null);
  const [pickQ, setPickQ] = useState("");
  const open = !!edit;
  if (open && (!b || b.id !== edit.button.id)) {
    setB(edit.button);
    setParamsText(JSON.stringify(edit.button.params ?? {}, null, 2));
    setErr(null);
  }
  if (!open || !b) return null;
  const s = state.value;
  const entry = catalogFor(b.action);
  const set = (patch) => setB({ ...b, ...patch });
  const setParams = (p) => { setParamsText(JSON.stringify(p, null, 2)); };
  const parsed = () => { try { return JSON.parse(paramsText || "{}"); } catch { return null; } };

  const pickers = {
    macro: s.macros?.map((m) => ({ label: m.name, icon: m.img, apply: () => { setParams({ ...parsed(), name: m.name, id: m.id }); set({ label: b.label === "New" ? m.name : b.label, icon: b.icon === "✨" && m.img ? m.img : b.icon }); } })),
    playlist: s.playlists?.map((p) => ({ label: p.name, apply: () => setParams({ ...parsed(), name: p.name, playlistId: p.id }) })),
    tile: s.tiles?.map((t) => ({ label: t.label, icon: t.img, apply: () => setParams({ ...parsed(), tileId: t.id }) })),
    table: s.gm?.tables?.map((t) => ({ label: t.name, icon: t.img, apply: () => { setParams({ ...parsed(), tableId: t.id }); set({ label: b.label === "New" ? t.name : b.label }); } })),
    token: s.tokens?.map((t) => ({ label: t.name, icon: t.img, apply: () => { setParams({ ...parsed(), tokenId: t.id, name: t.name }); set({ label: b.label === "New" ? t.name : b.label, icon: "" }); } })),
  };
  const options = (entry?.picker ? pickers[entry.picker] ?? [] : []).filter((o) => !pickQ || o.label.toLowerCase().includes(pickQ.toLowerCase()));

  return (
    <Drawer open={open} onClose={onClose} title={edit.button._new ? "New button" : "Edit button"}>
      <div class="flex flex-col gap-4">
        <Field label="Label"><input class="inp" value={b.label} onInput={(e) => set({ label: e.currentTarget.value })} /></Field>
        <Field label="Icon (emoji or image URL / Foundry path)"><input class="inp" value={b.icon} onInput={(e) => set({ icon: e.currentTarget.value })} /></Field>
        <Field label="Color">
          <div class="flex flex-wrap gap-2">
            {colorNames.map((c) => (
              <button type="button" key={c} onClick={() => set({ color: c })}
                class={`press w-10 h-10 rounded-lg border-2 ${COLORS[c]} ${b.color === c ? "ring-2 ring-white" : ""}`} aria-label={c} />
            ))}
          </div>
        </Field>
        <Field label="Action">
          <select class="inp" value={b.action} onChange={(e) => {
            const c = catalogFor(e.currentTarget.value);
            set({ action: e.currentTarget.value });
            if (c) setParams(c.params);
          }}>
            {CATALOG.map((c) => <option key={c.action} value={c.action}>{c.label}</option>)}
            {!entry && <option value={b.action}>{b.action} (custom)</option>}
          </select>
        </Field>
        {entry?.picker && (
          <Field label={`Pick ${entry.picker}`}>
            <input class="inp mb-2" type="search" placeholder={`Search ${entry.picker}s`} value={pickQ} onInput={(e) => setPickQ(e.currentTarget.value)} />
            <div class="flex flex-wrap gap-2 max-h-48 scroll-y">
              {options.map((o, i) => <Btn size="sm" key={i} onClick={o.apply}>{o.label}</Btn>)}
            </div>
          </Field>
        )}
        <Field label="Parameters (JSON)">
          <textarea class="inp font-mono text-sm min-h-32" value={paramsText} onInput={(e) => { setParamsText(e.currentTarget.value); setErr(null); }} />
        </Field>
        {err && <div class="text-red-400 text-sm">{err}</div>}
        <div class="flex flex-wrap gap-2">
          <Btn tone="amber" onClick={() => {
            const params = parsed();
            if (!params) return setErr("Parameters must be valid JSON");
            onSave({ ...b, params });
          }}>Save</Btn>
          <Btn onClick={() => act(b.action, parsed() ?? {}, { success: "Test sent" })}>Test</Btn>
          {!edit.button._new && <>
            <Btn onClick={() => onMove(b, -1)}>◀ Move</Btn>
            <Btn onClick={() => onMove(b, 1)}>Move ▶</Btn>
            <HoldButton class="min-h-12" onConfirm={() => onDelete(b)}>Hold: delete</HoldButton>
          </>}
        </div>
      </div>
    </Drawer>
  );
}

function Field({ label, children }) {
  return <label class="flex flex-col gap-1.5"><span class="text-sm text-slate-400">{label}</span>{children}</label>;
}
