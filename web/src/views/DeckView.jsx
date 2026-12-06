// Deck: pages of keys you lay out yourself. Edit mode adds drag-to-reorder, a form-based key editor,
// undo, and layout export/import.
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Pencil, Check, Plus, Sparkles, Download, Upload, Undo2, RefreshCw, GripVertical, Zap, Search, Copy, Play,
  ChevronLeft, ChevronRight, FileJson, X, LayoutGrid, ArrowLeftRight, MapPin, WandSparkles, Link2, Settings2, ChevronUp, ChevronDown,
} from "lucide-preact";
import { deck, state, act, toast, deckPage, setDeckPage, deckEditing, follow, setFollow, profile, setProfile, bridge } from "../store.js";
import { layoutsFor } from "../lib/layouts.js";
import { DeckButton, HoldButton, runButton } from "../components/DeckButton.jsx";
import { Btn, Menu, Drawer, Empty, Segmented, IconGrid, ColorRow, thumb, useEdgeFade, useRevealSelected, appWidth } from "../components/ui.jsx";
import { ActionForm } from "../components/ActionForm.jsx";
import { SequenceEditor } from "../components/SequenceEditor.jsx";
import { catalogFor } from "../lib/catalog.js";
import { applyHint } from "../lib/pickers.js";
import { sceneButtons, hotbarButtons, isStarterLayout } from "../lib/pageBuilders.js";
import { currentSceneId, sceneName, visiblePages, isLinked } from "../lib/sceneFollow.js";
import { SetupWizard } from "../components/SetupWizard.jsx";
import { ICON_NAMES } from "../lib/icons.js";
import { needsHold } from "../lib/live.js";
import { uid, history, mutate, undo, moveItem, save, toastUndo } from "../lib/deckEdit.js";
import { plural } from "../lib/plural.js";

// Keys grow to fill big screens but stop at a comfortable size (and never shrink below a touch target).
const KEY_MAX_PX = 240;

export function DeckView() {
  const doc = deck.value;
  const pageId = deckPage.value;
  const editing = deckEditing.value;
  const setEditing = (v) => { deckEditing.value = v; };
  useEffect(() => () => { deckEditing.value = false; }, []); // leaving the tab ends editing, so following resumes
  const [wizard, setWizard] = useState(false);
  const pagesFade = useEdgeFade();
  useRevealSelected(pagesFade, pageId);
  const [wizardFirstRun, setWizardFirstRun] = useState(false);
  const openWizard = (firstRun) => { setWizardFirstRun(!!firstRun); setWizard(true); };
  const [library, setLibrary] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false); // phones: the "This device / This page" rows of the edit bar
  const fold = moreOpen ? "" : "max-sm:hidden";
  const [linksOpen, setLinksOpen] = useState(false); // Follow scene + this page's scene links, folded away by default
  const [linkOfferOff, setLinkOfferOff] = useState(() => localStorage.getItem("ftd.linkOffer") === "off");
  const [edit, setEdit] = useState(null); // { where: "page"|"hotbar", button }
  const [naming, setNaming] = useState(null); // null | "new" | "rename"
  const [importing, setImporting] = useState(null); // parsed layout awaiting a choice
  const fileRef = useRef();
  if (!doc) return <Empty>Loading deck…</Empty>;
  const macrosPage = pageId === "__macros";
  const s = state.value;
  // Brand-new deck: open the wizard by itself once per session, as soon as Foundry is there.
  useEffect(() => {
    if (!bridge.value.online || !isStarterLayout(doc) || doc.setup?.done || sessionStorage.getItem("ftd.autoWizard")) return;
    sessionStorage.setItem("ftd.autoWizard", "1");
    openWizard(true);
  }, [bridge.value.online, doc.rev]);
  const mode = follow.value;
  // Hiding uses the followed scene (the viewed one when following is off); editing shows every page.
  const pageSceneId = currentSceneId(s, mode === "off" ? "viewed" : mode);
  const profiles = doc.profiles ?? [];
  const pages = visiblePages(doc.pages, pageSceneId, { editing, name: sceneName(s, pageSceneId), profile: profiles.some((pr) => pr.id === profile.value) ? profile.value : null });
  const page = macrosPage ? null : pages.find((p) => p.id === pageId) ?? pages[0];
  const selectPage = setDeckPage;
  const pageOf = (d) => d.pages.find((p) => p.id === page.id);

  const generatePage = () => {
    const s = state.value;
    if (!s.scene) return toast("No scene is being viewed in Foundry", "error");
    const buttons = sceneButtons(s);
    const id = uid();
    mutate((d) => d.pages.push({ id, name: s.scene.name.slice(0, 24), columns: 6, buttons, source: { kind: "scene", sceneId: s.scene.id }, scenes: [s.scene.id], sceneNames: [s.scene.name] }))
      .then((ok) => { if (!ok) return; selectPage(id); toastUndo(`Made a page with ${plural(buttons.length, "live key")}. It opens when you view ${s.scene.name}.`); });
  };
  const refreshPage = () => {
    const s = state.value;
    if (!s.scene) return toast("No scene is being viewed in Foundry", "error");
    // Only the keys change: the page keeps its name, columns and scene links.
    mutate((d) => { const p = pageOf(d); p.buttons = sceneButtons(s); p.source = { kind: "scene", sceneId: s.scene.id }; })
      .then((ok) => ok && toastUndo(`Rebuilt from ${s.scene.name}`));
  };
  const importHotbar = () => {
    const macros = state.value.hotbar ?? [];
    if (!macros.length) return toast("Your Foundry hotbar is empty", "error");
    const buttons = hotbarButtons(macros);
    const id = uid();
    mutate((d) => d.pages.push({ id, name: "Foundry hotbar", columns: 5, buttons }))
      .then((ok) => { if (!ok) return; selectPage(id); toastUndo(`Copied ${plural(buttons.length, "macro")}`); });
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
    // Moods travel with the layout; mood keys point at them by id, so ids are kept.
    const moods = Array.isArray(data.moods) ? data.moods.filter((m) => m && typeof m.id === "string" && typeof m.name === "string") : [];
    mutate((d) => {
      if (mode === "replace") {
        d.pages = fresh;
        if (Array.isArray(data.hotbar)) d.hotbar = data.hotbar.map((b) => ({ ...b, id: uid() }));
        d.moods = moods;
      } else {
        d.pages.push(...fresh);
        const have = new Set((d.moods ?? []).map((m) => m.id));
        d.moods = [...(d.moods ?? []), ...moods.filter((m) => !have.has(m.id))];
      }
    }).then((ok) => {
      // Only a save that worked gets a success note (and an Undo that undoes this, not an older edit).
      if (!ok) return;
      selectPage(fresh[0]?.id);
      toastUndo(mode === "replace" ? "Layout replaced" : `Added ${plural(fresh.length, "page")}`);
    });
  };
  const saveName = (name) => {
    const n = name.trim().slice(0, 40);
    if (!n) return setNaming(null);
    if (naming === "profile") {
      const id = uid();
      mutate((d) => { d.profiles = [...(d.profiles ?? []), { id, name: n }]; }).then((ok) => { if (ok) { setProfile(id); toast(`This device now uses “${n}”. Choose which pages it shows under This page.`, "ok", 3500); } });
      return setNaming(null);
    }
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
    }).then((ok) => { if (ok) toastUndo(`${moveIt ? "Moved" : "Copied"} to ${target}`); });
    if (moveIt) setEdit(null);
  };
  const cols = page ? colsFor(page.columns) : 5;

  // ---- Scene links (pages for a scene) ----
  /** Link the open page to a scene; scenes[i] and sceneNames[i] stay paired. */
  const linkScene = (id, name) => mutate((d) => {
    const p = pageOf(d);
    if (p.scenes?.includes(id)) return;
    const names = p.sceneNames ?? [];
    p.sceneNames = [...(p.scenes ?? []).map((_, i) => names[i] ?? ""), name ?? ""];
    p.scenes = [...(p.scenes ?? []), id];
  }).then((ok) => { if (ok) toast(`This page now opens when you view ${name ?? "that scene"}.`, "ok", 2400); });
  const unlinkScene = (i) => mutate((d) => {
    const p = pageOf(d);
    p.scenes = (p.scenes ?? []).filter((_, j) => j !== i);
    p.sceneNames = (p.sceneNames ?? []).filter((_, j) => j !== i);
    if (!p.scenes.length) { delete p.scenes; delete p.sceneNames; delete p.hideOffScene; }
  });
  const linkName = (p, i) => sceneName(s, p.scenes[i]) || p.sceneNames?.[i] || "a scene not in the scene list";
  // Pages made from a scene before pages could follow scenes: offer to link them once.
  const oldScenePages = doc.pages.filter((p) => p.source?.kind === "scene" && p.source.sceneId && !isLinked(p));
  const linkOld = () => mutate((d) => {
    for (const p of d.pages) {
      if (p.source?.kind !== "scene" || !p.source.sceneId || isLinked(p)) continue;
      p.scenes = [p.source.sceneId];
      p.sceneNames = [sceneName(s, p.source.sceneId) ?? p.name];
    }
  }).then((ok) => { if (ok) toastUndo("Linked. Each page opens when you view its scene."); });
  const hideLinkOffer = () => { localStorage.setItem("ftd.linkOffer", "off"); setLinkOfferOff(true); };
  const showSetupBanner = !editing && isStarterLayout(doc) && !doc.setup?.done;
  // A world this deck hasn't been set up for (the deck remembers worlds it ran the wizard in, or was told "not now").
  const worldId = state.value.world?.id;
  const newWorld = !editing && !showSetupBanner && bridge.value.online && !!worldId && !(doc.setup?.worlds ?? []).includes(worldId);
  const notNow = () => mutate((d) => { d.setup = { ...(d.setup ?? {}), done: d.setup?.done ?? true, worlds: [...new Set([...(d.setup?.worlds ?? []), worldId])].slice(-50) }; });
  const dismissSetup = () => save({ ...structuredClone(doc), setup: { ...(doc.setup ?? {}), done: true, at: Date.now(), dismissed: true } });

  return (
    <div class="p-3 max-w-[105rem] mx-auto">
      <div class="flex items-center gap-2 mb-3">
        <div ref={pagesFade} class="flex items-center gap-0.5 p-0.5 rounded border border-rule-strong bg-leaf-2 overflow-x-auto no-scrollbar edge-fade flex-1 min-w-0" role="tablist" aria-label="Deck pages">
          {pages.map((p) => (
            <button type="button" role="tab" aria-selected={page?.id === p.id} key={p.id} onClick={() => selectPage(p.id)}
              class={`press relative shrink-0 rounded-[3px] px-3.5 min-h-11 font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${page?.id === p.id ? "bg-ink text-leaf" : "text-ink-2 hover:bg-leaf-3"}`}>
              {isLinked(p) && <MapPin size={15} aria-hidden="true" />}{p.name}{isLinked(p) && <span class="sr-only">, opens with its scene</span>}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={macrosPage} onClick={() => selectPage("__macros")}
            class={`press shrink-0 rounded-[3px] px-3.5 min-h-11 font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${macrosPage ? "bg-ink text-leaf" : "text-ink-2 hover:bg-leaf-3"}`}>
            <Zap size={16} aria-hidden="true" />All macros
          </button>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          {!editing && profile.value && profiles.some((pr) => pr.id === profile.value) && <span class="text-sm text-ink-2 hidden sm:inline">Profile: {profiles.find((pr) => pr.id === profile.value).name}</span>}
          {editing && history.value.length > 0 && <Btn size="sm" onClick={undo}><Undo2 size={16} aria-hidden="true" />Undo</Btn>}
          <Btn size="sm" class="min-w-11" tone={editing ? "red" : "slate"} aria-label={editing ? "Done editing" : "Edit deck"} onClick={() => { setEditing(!editing); setNaming(null); }}>
            {editing ? <><Check size={16} aria-hidden="true" />Done</> : <><Pencil size={16} aria-hidden="true" /><span class="max-sm:sr-only">Edit deck</span></>}
          </Btn>
        </div>
      </div>

      {editing && (
        <div class="leaf mb-3">
          <div class="bar max-sm:flex-wrap">Edit deck<span class="bar-note max-sm:basis-full max-sm:!ml-0">Drag a key by its grip to move it. Tap a key to change it.</span></div>
          <div class="p-2.5 flex flex-wrap items-center gap-2">
            {naming ? <NameInput initial={naming === "rename" ? page?.name : ""} label={naming === "new" ? "New page name" : naming === "profile" ? "Profile name (e.g. iPad, Laptop, Curse of Strahd)" : "Page name"} onDone={saveName} onCancel={() => setNaming(null)} /> : <>
              <Btn size="sm" onClick={() => setNaming("new")}><Plus size={16} aria-hidden="true" />New page</Btn>
              <Menu label="Add pages" icon={WandSparkles} items={[
                { label: "Page from this scene", icon: Sparkles, note: "Keys for its doors, lights, sounds and tokens", run: generatePage },
                { label: "Copy Foundry hotbar", icon: Zap, note: "Your macro bar as a page", run: importHotbar },
                { label: "Suggested pages", icon: WandSparkles, note: "From what's in this world", run: () => setWizard(true) },
                { label: "Ready-made layouts", icon: LayoutGrid, note: "Combat basics, table tools, system checks", run: () => setLibrary(true) },
              ]} />
              <Menu label="Layout file" icon={FileJson} items={[
                { label: "Export layout", icon: Download, note: "Save every page and mood to a file", run: exportLayout },
                { label: "Import layout", icon: Upload, note: "Add pages from a file, or replace the deck", run: () => fileRef.current?.click() },
              ]} />
              {/* Phones: the device and page rows fold away so the keys stay on screen while editing. */}
              <Btn size="sm" class="sm:hidden" active={moreOpen} aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
                <Settings2 size={16} aria-hidden="true" />Page settings{moreOpen ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
              </Btn>
              <input ref={fileRef} type="file" accept="application/json,.json" class="hidden" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) readImport(f); }} />
            </>}
          </div>
          {!naming && (
            <div class={`px-2.5 py-2 border-t border-rule flex flex-wrap items-center gap-2 ${fold}`}>
              <span class="cap text-ink-2 mr-1">This device</span>
              {profiles.length ? (
                <Segmented scroll label="Profile for this device" value={profile.value ?? ""} onChange={(v) => setProfile(v)}
                  options={[{ value: "", label: "Every page" }, ...profiles.map((pr) => ({ value: pr.id, label: pr.name }))]} />
              ) : <span class="text-sm text-ink-2">Shows every page.</span>}
              <Btn size="sm" onClick={() => setNaming("profile")}><Plus size={15} aria-hidden="true" />New profile</Btn>
              {profile.value && profiles.some((pr) => pr.id === profile.value) && (
                <HoldButton tone="slate" onConfirm={() => { const id = profile.value; mutate((d) => { d.profiles = (d.profiles ?? []).filter((pr) => pr.id !== id); for (const pg of d.pages) if (pg.profiles) { pg.profiles = pg.profiles.filter((x) => x !== id); if (!pg.profiles.length) delete pg.profiles; } }); setProfile(null); }}>
                  Hold: delete profile
                </HoldButton>
              )}
            </div>
          )}
          {importing && (
            <div class="px-3 py-2.5 border-t border-rule bg-brass-soft flex flex-wrap items-center gap-2" role="alert">
              <FileJson size={18} aria-hidden="true" />
              <span class="flex-1 min-w-48">This layout has {importing.pages.length} page{importing.pages.length === 1 ? "" : "s"}{importing.moods?.length ? ` and ${importing.moods.length} mood${importing.moods.length === 1 ? "" : "s"}` : ""}. Add them, or replace your whole deck?</span>
              <Btn size="sm" tone="red" onClick={() => applyImport("add")}>Add pages</Btn>
              <HoldButton tone="slate" onConfirm={() => applyImport("replace")}>Hold: replace deck</HoldButton>
              <Btn size="sm" onClick={() => setImporting(null)}><X size={16} aria-hidden="true" />Cancel</Btn>
            </div>
          )}
          {page && !naming && (
            <div class={`px-2.5 py-2 border-t border-rule flex flex-wrap items-center gap-2 ${fold}`}>
              <span class="cap text-ink-2 mr-1">This page</span>
              <Btn size="sm" onClick={() => setNaming("rename")}><Pencil size={15} aria-hidden="true" />Rename</Btn>
              <Btn size="sm" active={linksOpen} aria-expanded={linksOpen} aria-controls="ftd-scene-links" onClick={() => setLinksOpen(!linksOpen)}>
                <MapPin size={15} aria-hidden="true" />Scene links{isLinked(page) ? ` · ${page.scenes.length}` : ""}{mode !== "viewed" ? ` · follow ${mode}` : ""}
              </Btn>
              {doc.pages.length > 1 && (
                <span class="inline-flex gap-1" role="group" aria-label="Page order">
                  <Btn size="sm" disabled={pageIndex <= 0} onClick={() => movePage(-1)} aria-label="Move page left"><ChevronLeft size={16} aria-hidden="true" />Move left</Btn>
                  <Btn size="sm" disabled={pageIndex >= doc.pages.length - 1} onClick={() => movePage(1)} aria-label="Move page right">Move right<ChevronRight size={16} aria-hidden="true" /></Btn>
                </span>
              )}
              <Segmented scroll label="Columns" value={page.columns} onChange={(n) => mutate((d) => { pageOf(d).columns = n; })}
                options={[3, 4, 5, 6, 8].map((n) => ({ value: n, label: `${n} across` }))} />
              {page.source?.kind === "scene" && <Btn size="sm" onClick={refreshPage}><RefreshCw size={15} aria-hidden="true" />Rebuild from this scene</Btn>}
              {doc.pages.length > 1 && <HoldButton onConfirm={() => { mutate((d) => { d.pages = d.pages.filter((p) => p.id !== page.id); }).then((ok) => ok && toastUndo("Page deleted", "info")); }}>Hold: delete page</HoldButton>}
            </div>
          )}
          {page && !naming && profiles.length > 0 && (
            <div class={`px-2.5 py-2 border-t border-rule flex flex-wrap items-center gap-2 ${fold}`} role="group" aria-label="Profiles that show this page">
              <span class="cap text-ink-2 mr-1">Show on</span>
              {profiles.map((pr) => {
                const on = !page.profiles?.length || page.profiles.includes(pr.id);
                return (
                  <label key={pr.id} class="inline-flex items-center gap-2 cursor-pointer min-h-11 mr-2">
                    <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={on} onChange={(e) => {
                      const want = e.currentTarget.checked;
                      mutate((d) => {
                        const pg = pageOf(d);
                        const cur = pg.profiles?.length ? pg.profiles : profiles.map((x) => x.id);
                        const next = want ? [...new Set([...cur, pr.id])] : cur.filter((x) => x !== pr.id);
                        if (next.length === profiles.length) delete pg.profiles; else pg.profiles = next;
                      });
                    }} />
                    <span class="text-sm font-semibold">{pr.name}</span>
                  </label>
                );
              })}
              {page.profiles?.length === 0 && <span class="text-sm text-bad">Shown on no profile</span>}
            </div>
          )}
          {linksOpen && <div id="ftd-scene-links" class="bg-leaf-2/40">
          {!naming && (
            <div class="px-2.5 py-2 border-t border-rule flex flex-wrap items-center gap-2">
              <span class="cap text-ink-2 mr-1">Follow scene</span>
              <Segmented label="Linked pages follow" value={mode} onChange={setFollow}
                options={[{ value: "viewed", label: "Viewed" }, { value: "active", label: "Active" }, { value: "off", label: "Off" }]} />
              <span class="text-sm text-ink-2">{mode === "viewed" ? "Opens a page linked to the scene you view in Foundry." : mode === "active" ? "Opens a page linked to the scene your players are on." : "Pages never switch by themselves."} This iPad only.</span>
            </div>
          )}
          {page && !naming && (
            <div class="px-2.5 py-2 border-t border-rule flex flex-wrap items-center gap-2">
              <span class="cap text-ink-2 mr-1">Scenes</span>
              {isLinked(page) ? page.scenes.map((id, i) => (
                <span key={id} class="inline-flex items-center gap-1 rounded border border-rule-strong bg-leaf-2 pl-2.5 min-h-11 text-sm font-semibold">
                  <MapPin size={15} aria-hidden="true" />Linked to {linkName(page, i)}
                  <button type="button" class="press min-h-11 px-2 text-ink-2 hover:text-ink" aria-label={`Unlink ${linkName(page, i)}`} onClick={() => unlinkScene(i)}><X size={15} aria-hidden="true" /></button>
                </span>
              )) : <span class="text-sm text-ink-2">Not linked: this page never opens by itself.</span>}
              {s.scene && !page.scenes?.includes(s.scene.id) && <Btn size="sm" title={`Link to ${s.scene.name}`} onClick={() => linkScene(s.scene.id, s.scene.name)}><Link2 size={15} aria-hidden="true" />Link to this scene</Btn>}
              <ScenePicker scenes={(s.scenes ?? []).filter((x) => !page.scenes?.includes(x.id))} onPick={(x) => linkScene(x.id, x.name)} />
              {isLinked(page) && (
                <label class="inline-flex items-center gap-2 cursor-pointer min-h-11">
                  <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={!!page.hideOffScene}
                    onChange={(e) => { const on = e.currentTarget.checked; mutate((d) => { const p = pageOf(d); if (on) p.hideOffScene = true; else delete p.hideOffScene; }); }} />
                  <span class="text-sm font-semibold">Hide on other scenes</span>
                </label>
              )}
            </div>
          )}
          </div>}
        </div>
      )}

      {showSetupBanner && (
        <div class="leaf mb-3" role="region" aria-label="Set up your deck">
          <div class="bar">Set up your deck</div>
          <div class="p-3 flex flex-wrap items-center gap-3">
            <p class="flex-1 min-w-60">The deck can look at your world and suggest pages: combat, music, macros, this scene, party checks and more. You pick which ones, and nothing you have is replaced.</p>
            <Btn tone="red" onClick={() => openWizard(true)}><WandSparkles size={16} aria-hidden="true" />Set up the deck</Btn>
            <Btn onClick={dismissSetup}><X size={16} aria-hidden="true" />Dismiss</Btn>
          </div>
        </div>
      )}
      {newWorld && (
        <div class="leaf mb-3" role="region" aria-label="New world">
          <div class="bar">New world: {state.value.world?.title ?? "this world"}</div>
          <div class="p-3 flex flex-wrap items-center gap-3">
            <p class="flex-1 min-w-60">This deck hasn't been set up for this world yet. The wizard checks its modules, lets you choose the party, and suggests pages for it. Your pages stay as they are.</p>
            <Btn tone="red" onClick={() => openWizard(true)}><WandSparkles size={16} aria-hidden="true" />Set up for this world</Btn>
            <Btn onClick={notNow}><X size={16} aria-hidden="true" />Not now</Btn>
          </div>
        </div>
      )}
      {!showSetupBanner && !newWorld && !linkOfferOff && oldScenePages.length > 0 && (
        <div class="leaf mb-3 px-3 py-2.5 flex flex-wrap items-center gap-2 bg-brass-soft" role="region" aria-label="Link scene pages">
          <MapPin size={18} aria-hidden="true" />
          <span class="flex-1 min-w-48">{oldScenePages.length === 1 ? `“${oldScenePages[0].name}” was` : `${oldScenePages.length} pages were`} made from a scene. Link {oldScenePages.length === 1 ? "it" : "them"} so {oldScenePages.length === 1 ? "it opens" : "each opens"} when you view that scene?</span>
          <Btn size="sm" tone="red" onClick={linkOld}><Link2 size={15} aria-hidden="true" />Link {oldScenePages.length === 1 ? "it" : "them"}</Btn>
          <Btn size="sm" onClick={hideLinkOffer}>Not now</Btn>
        </div>
      )}

      {macrosPage ? <MacroGrid /> : page ? (
        <section class="leaf" aria-label={page.name}>
        <div class="bar">{page.name}<span class="bar-note">{page.buttons.length} key{page.buttons.length === 1 ? "" : "s"}{isLinked(page) ? " · opens with its scene" : ""}</span></div>
        <div class="p-3">
        <SortableGrid
          editing={editing}
          items={page.buttons}
          onMove={(from, to) => reorder("page", from, to)}
          class="grid gap-3 mx-auto"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: `calc(${cols * KEY_MAX_PX}px + ${(cols - 1) * 0.75}rem)` }}
          render={(b) => <DeckButton button={b} editing={editing} onEdit={(button) => setEdit({ where: "page", button })} />}
          tail={editing && (
            <button type="button" onClick={() => setEdit({ where: "page", button: { id: uid(), label: "New key", icon: "lucide:sparkles", color: "slate", action: "macro.execute", params: { name: "" }, _new: true } })}
              class="press aspect-square rounded border-2 border-rule-strong bg-leaf text-ink-2 flex flex-col items-center justify-center gap-1 font-semibold">
              <Plus size={32} aria-hidden="true" />Add key
            </button>
          )}
          empty={!editing && <Empty icon={LayoutGrid} title="An empty page">Tap “Edit deck”, then “Add key”.</Empty>}
        />
        </div>
        </section>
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

      <SetupWizard open={wizard} firstRun={wizardFirstRun} onClose={() => setWizard(false)} />
      {library && <LayoutLibrary onPick={(l) => { setLibrary(false); setImporting(structuredClone(l.layout)); }} onClose={() => setLibrary(false)} />}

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
          }).then((ok) => ok && toastUndo("Key deleted", "info"));
          setEdit(null);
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
      <Btn size="sm" tone="red" type="submit" disabled={!v.trim()}><Check size={16} aria-hidden="true" />Save</Btn>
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
                class={`grid place-items-center text-leaf bg-ink/80 cursor-grab active:cursor-grabbing ${inline ? "w-11 rounded-l -mr-px" : "absolute top-0 left-0 w-11 h-11 rounded-br"}`}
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
  const w = appWidth();
  if (w < 500) return Math.min(n, 3);
  if (w < 800) return Math.min(n, 4);
  return n;
}

function ButtonEditor({ edit, onClose, onSave, onDuplicate, onDelete, onMove, onSendTo, pages = [], where, currentPageId }) {
  const [b, setB] = useState(null);
  const [paramsText, setParamsText] = useState("");
  const [err, setErr] = useState(null);
  const [badField, setBadField] = useState(false); // the action form is what the error is about
  const formRef = useRef(null);
  // Show where the problem is: outline the action fields, scroll to them and focus the first one.
  const pointAt = () => {
    setBadField(true);
    const el = formRef.current;
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    // With an action chosen, the problem is in its fields: skip the action select itself.
    const controls = [...(el?.querySelectorAll?.("input, select, textarea, button") ?? [])];
    (b?.action && controls.length > 1 ? controls[1] : controls[0])?.focus?.({ preventScroll: true });
  };
  const [iconQ, setIconQ] = useState("");
  const open = !!edit;
  if (open && (!b || b.id !== edit.button.id)) {
    setB(edit.button);
    setParamsText(JSON.stringify(edit.button.params ?? {}, null, 2));
    setErr(null); setBadField(false);
  }
  if (!open || !b) return null;
  const set = (patch) => setB({ ...b, ...patch });
  const params = params0(paramsText);
  const setParams = (p) => { setParamsText(JSON.stringify(p, null, 2)); setErr(null); };
  const entry = catalogFor(b.action, params);
  const hold = needsHold({ ...b, params: params ?? b.params });
  const icons = ICON_NAMES.filter((n) => !iconQ || n.includes(iconQ.toLowerCase()));
  const customIcon = b.icon && !b.icon.startsWith("lucide:") ? b.icon : "";

  return (
    <Drawer open={open} onClose={onClose} title={edit.button._new ? "New key" : `Edit “${edit.button.label}”`} wide>
      <div class="grid gap-5 md:grid-cols-[180px_minmax(0,1fr)]">
        <div class="md:sticky md:top-0 self-start">
          <div class="cap text-ink-2 mb-1.5">Preview</div>
          <div class="w-40" style={{ containerType: "inline-size" }}><DeckButton button={{ ...b, params: params ?? b.params }} onEdit={() => {}} editing={false} /></div>
          <Btn size="sm" class="w-40 mt-2" onClick={() => runButton({ ...b, params: params ?? {} })}><Play size={15} aria-hidden="true" />Try it</Btn>
        </div>
        <div class="flex flex-col gap-5 min-w-0">
          <Field label="Label"><input class="inp" value={b.label} maxLength={40} onInput={(e) => set({ label: e.currentTarget.value })} /></Field>

          <div ref={formRef} aria-invalid={badField || undefined} class={badField ? "rounded outline-2 outline-offset-4 outline-[var(--bad)]" : ""}>
            <ActionForm action={b.action} params={params ?? {}}
              onChange={(action, p, hint) => { setB(applyHint({ ...b, action }, hint)); setParams(p); setBadField(false); }} />
          </div>
          {entry?.editor === "sequence" && <SequenceEditor label={b.label} params={params ?? {}} onChange={setParams} />}

          <fieldset>
            <legend class="cap text-ink-2 mb-1.5">Icon</legend>
            <input class="inp mb-2" type="search" aria-label="Search icons" placeholder="Search icons: fire, door, music…" value={iconQ} onInput={(e) => setIconQ(e.currentTarget.value)} />
            <IconGrid icons={icons} value={b.icon} onChange={(icon) => set({ icon })} />
            <label class="flex flex-col gap-1.5 mt-2">
              <span class="text-sm text-ink-2">Or an image path, URL or emoji</span>
              <input class="inp" placeholder="icons/svg/dice-target.svg" value={customIcon} onInput={(e) => set({ icon: e.currentTarget.value })} />
            </label>
          </fieldset>

          <fieldset>
            <legend class="cap text-ink-2 mb-1.5">Colour</legend>
            <ColorRow value={b.color} onChange={(color) => set({ color })} />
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
            <Btn tone="red" size="lg" onClick={() => { if (!params) return setErr("Fix the raw parameters first: they aren't valid JSON."); const why = unconfigured(b, entry, params); if (why) { setErr(why); return pointAt(); } onSave({ ...b, params }); }}><Check size={18} aria-hidden="true" />Save key</Btn>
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

/** Why a key can't be saved yet (no action, or a picked thing still missing), or null. */
function unconfigured(b, entry, params) {
  if (!b.action) return "Choose what the key does first.";
  if (!entry || entry.local || entry.editor) return null;
  // The thing the key works on (table, playlist, journal, door tag…), picked or typed: at least one must be set.
  const keys = Object.keys(entry.params ?? {}).filter((k) => entry.params[k] === "" && /(^id$|Id$|^name$|^group$|^text$|^tag$)/.test(k));
  if (!keys.length || keys.some((k) => params[k] != null && params[k] !== "") || (params.id != null && params.id !== "")) return null;
  if (!entry.picker) return `Fill in ${keys.includes("tag") ? "the tag" : "the name"} first, so the key knows what to work on.`;
  return `Pick a ${entry.picker === "lightTag" ? "light group" : entry.picker} first, so the key knows what to work on.`;
}

/** Ready-made layouts: this world's system first. Picking one goes through the usual Add pages / Replace deck choice. */
function LayoutLibrary({ onPick, onClose }) {
  const list = layoutsFor(state.value.system?.id ?? null);
  return (
    <Drawer open onClose={onClose} title="Layouts">
      <p class="text-ink-2 mb-3">Ready-made pages to start from. Next you choose to add them after your own pages or replace your deck, and Undo takes them back.</p>
      <div class="leaf ruled">
        {list.map((l) => (
          <div key={l.id} class={`px-3 py-3 ${l.other ? "opacity-70" : ""}`}>
            <div class="flex items-start gap-2">
              <span class="flex-1 min-w-0">
                <span class="font-semibold block">{l.name}{l.other && <span class="text-sm text-ink-3 font-normal"> · for {l.system === "pf2e" ? "PF2e" : "D&D 5e"} worlds</span>}</span>
                <span class="text-sm text-ink-2 block">{l.about}</span>
                <span class="text-sm text-ink-3 block mt-0.5">{l.pages.join(", ")} · {l.keys} keys</span>
              </span>
              <Btn size="sm" tone={l.other ? "slate" : "amber"} onClick={() => onPick(l)}>Use…</Btn>
            </div>
          </div>
        ))}
      </div>
    </Drawer>
  );
}

/** "Scenes…": link the page to any scene in Foundry's navigation list. */
function ScenePicker({ scenes, onPick }) {
  if (!scenes.length) return null;
  return (
    <label class="inline-flex items-center gap-1.5">
      <MapPin size={16} class="text-ink-3" aria-hidden="true" />
      <select class="inp !w-auto !min-h-11" aria-label="Link to a scene" value="" onChange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ""; const x = scenes.find((y) => y.id === v); if (x) onPick(x); }}>
        <option value="">Scenes…</option>
        {scenes.map((x) => <option key={x.id} value={x.id}>{x.name}{x.active ? " (players are here)" : ""}</option>)}
      </select>
    </label>
  );
}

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

function Field({ label, children }) {
  return <label class="flex flex-col gap-1.5"><span class="cap text-ink-2">{label}</span>{children}</label>;
}
