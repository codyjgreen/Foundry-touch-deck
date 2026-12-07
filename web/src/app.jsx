import { useState, useEffect } from "preact/hooks";
import { signal } from "@preact/signals";
import { QUIET_CODES } from "./lib/activity.js";
import { conn, bridge, state, tab, setTab, loginError, rollPrefs, setRollPrefs, deck, pairs, act, partyResults, queued, activity, activityTick, deckEditing } from "./store.js";
import { login, connect } from "./net/socket.js";
import { IdentifyOverlay } from "./premium/ScreensSection.jsx";
import { identifying } from "./premium/screens.js";
import { statusRequest } from "./lib/shortcuts.js";
import { keyProblems } from "./lib/status.js";
import { liveStatus } from "./lib/live.js";
import { Toasts, Segmented, Btn, Img, Drawer, useEdgeFade, useRevealSelected } from "./components/ui.jsx";
import { LayoutGrid, Swords, Users, Dices, Map as MapIcon, BookOpen, Lock, RotateCcw, ChevronUp, ChevronDown, Zap, Link2, Share, Delete, ArrowRight, Palette, CircleQuestionMark } from "lucide-preact";
import { themePref } from "./lib/theme.js";
import { DeckButton } from "./components/DeckButton.jsx";
import { DeckView } from "./views/DeckView.jsx";
import { TokenView } from "./views/TokenView.jsx";
import { SceneView } from "./views/SceneView.jsx";
import { JournalView } from "./views/JournalView.jsx";
import { PartyView } from "./views/PartyView.jsx";
import { RollsView } from "./views/RollsView.jsx";
import { GroupDamage } from "./components/GroupDamage.jsx";
import { ConcentrationChecks } from "./components/Concentration.jsx";
import { TrapPrompts } from "./components/TrapPrompts.jsx";
import { StatusPanel } from "./components/StatusPanel.jsx";
import { Appearance } from "./components/Appearance.jsx";
import { ImageViewerHost } from "./components/ImageViewer.jsx";

// Short screens (a phone on its side, a laptop zoomed in) fold the hotbar away so the page keeps
// its room; a switch in the tab strip brings it back. Tall screens always show it.
const hotbarOnShort = signal(localStorage.getItem("ftd.hotbarShort") === "1");
const toggleHotbarOnShort = () => { hotbarOnShort.value = !hotbarOnShort.value; localStorage.setItem("ftd.hotbarShort", hotbarOnShort.value ? "1" : "0"); };
const hasHotbar = () => !deckEditing.value && ((deck.value?.hotbar ?? []).length > 0 || (state.value.hotbar ?? []).length > 0);

const TABS = [
  { id: "deck", label: "Deck", icon: LayoutGrid },
  { id: "token", label: "Token", icon: Swords },
  { id: "party", label: "Party", icon: Users },
  { id: "rolls", label: "Rolls", icon: Dices },
  { id: "scene", label: "Scene", icon: MapIcon },
  { id: "journal", label: "Journals", icon: BookOpen },
];

export function App() {
  if (conn.value === "login") return <Login />;
  const View = { deck: DeckView, token: TokenView, party: PartyView, rolls: RollsView, scene: SceneView, journal: JournalView }[tab.value] ?? DeckView;
  return (
    <div class="h-full flex flex-col bg-ground">
      <Toasts />
      <IdentifyOverlay name={identifying.value} />
      <Header />
      <TabStrip />
      <PairBanner />
      <InstallHint />
      <main class="flex-1 min-h-0 scroll-y safe-x" role="tabpanel" id="ftd-panel" aria-labelledby={`ftd-tab-${tab.value}`}>
        <View />
      </main>
      {!deckEditing.value && <Hotbar />}
      <PartyResults />
      <GroupDamage />
      {/* Questions from Foundry that need the GM: trap sightings and damage, concentration checks. */}
      <div class="fixed right-3 bottom-24 z-30 w-[min(26rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-8rem)] overflow-y-auto flex flex-col gap-2" role="region" aria-label="Waiting for you">
        <TrapPrompts />
        <ConcentrationChecks />
      </div>
      <ImageViewerHost />
    </div>
  );
}

/** Totals from a "Secret party roll" deck key, highest first, with an optional DC to mark pass/fail. */
function PartyResults() {
  const r = partyResults.value;
  const [dc, setDc] = useState("");
  if (!r) return null;
  const dcN = Number(dc) || null;
  return (
    <Drawer open onClose={() => { partyResults.value = null; setDc(""); }} title={r.label}>
      <label class="flex items-center gap-2 mb-3 font-semibold">vs DC
        <input class="inp !w-20 text-center num !text-xl" inputMode="numeric" placeholder="—" aria-label="DC" value={dc} onInput={(e) => setDc(e.currentTarget.value.replace(/\D/g, ""))} />
      </label>
      {r.results.length ? (
        <div class="leaf ruled" role="status">
          {r.results.map((x) => {
            const pass = dcN && x.total != null ? x.total >= dcN : null;
            return (
              <div key={x.actorId} class="flex items-center gap-3 px-3 min-h-12">
                <span class="flex-1 truncate font-semibold">{x.name}</span>
                {x.error ? <span class="text-sm text-bad truncate max-w-48">{x.error}</span> : <>
                  {pass != null && <span class={`cap text-sm rounded-[3px] px-1.5 ${pass ? "bg-ok-fill text-white" : "bg-leaf-3 text-ink-2"}`}>{pass ? "Pass" : "Fail"}</span>}
                  <span class="num text-3xl w-12 text-right">{x.total ?? "?"}</span>
                </>}
              </div>
            );
          })}
        </div>
      ) : <p class="text-ink-2">No player characters rolled. Assign characters to players in Foundry.</p>}
    </Drawer>
  );
}

/** The leaf tabs of the screen, with the latest roll pinned at the right end. */
function TabStrip() {
  const unread = unreadRolls();
  const fade = useEdgeFade();
  useRevealSelected(fade, tab.value);
  return (
    <nav class="flex items-end gap-1 safe-px-2 pt-1.5 short:pt-1 bg-ground border-b-2 border-ink" aria-label="Main">
      {/* Phones: six equal tabs, icon over label, so all of them fit. Wider: a scrolling strip. */}
      <div ref={fade} class="max-sm:grid max-sm:grid-cols-6 max-sm:flex-1 sm:flex items-end gap-1 overflow-x-auto no-scrollbar edge-fade" role="tablist" aria-label="Sections"
        onKeyDown={(e) => {
          // Arrow keys move between tabs, as the tab pattern expects.
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const i = TABS.findIndex((t) => t.id === tab.value);
          const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
          setTab(next.id);
          document.getElementById(`ftd-tab-${next.id}`)?.focus();
        }}>
        {TABS.map((t) => {
          const on = tab.value === t.id;
          const Icon = t.icon;
          return (
            <button
              type="button" key={t.id} onClick={() => setTab(t.id)} role="tab" id={`ftd-tab-${t.id}`} aria-selected={on}
              aria-controls="ftd-panel" tabIndex={on ? 0 : -1}
              aria-label={t.id === "rolls" && unread > 0 && !on ? `${t.label}, ${unread} new` : t.label}
              class={`press relative flex items-center max-sm:flex-col max-sm:justify-center gap-2 max-sm:gap-0.5 max-sm:px-0.5 sm:px-4 min-h-12 short:min-h-11 rounded-t cap text-[17px] whitespace-nowrap ${on ? "bg-ink text-leaf" : "text-ink-2 hover:text-ink hover:bg-leaf-2"}`}
            >
              <Icon size={20} strokeWidth={2} aria-hidden="true" />
              <span class="max-sm:text-[13px] max-sm:leading-none max-sm:tracking-normal">{t.label}</span>
              {t.id === "rolls" && unread > 0 && !on && (
                <span class="num text-sm leading-none rounded-[3px] bg-brass text-brass-ink px-1.5 py-0.5 max-sm:absolute max-sm:top-0.5 max-sm:right-0.5" aria-label={`${unread} new`}>{Math.min(9, unread)}{unread > 9 ? "+" : ""}</span>
              )}
            </button>
          );
        })}
      </div>
      {/* Short and wide (a phone on its side): the hotbar switch sits here. Short and narrow: in the header. */}
      {hasHotbar() && (
        <button type="button" onClick={toggleHotbarOnShort} aria-expanded={hotbarOnShort.value} aria-controls="ftd-hotbar"
          title={hotbarOnShort.value ? "Hide the hotbar" : "Show the hotbar"}
          class={`press hidden short:sm:inline-flex ml-auto mb-1 shrink-0 items-center gap-1.5 min-h-11 px-3 rounded border cap text-[15px] ${hotbarOnShort.value ? "bg-ink text-leaf border-ink" : "border-rule-strong bg-leaf text-ink-2"}`}>
          <Zap size={16} aria-hidden="true" />Hotbar
          {hotbarOnShort.value ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronUp size={15} aria-hidden="true" />}
        </button>
      )}
      <LastRoll afterToggle={hasHotbar()} />
    </nav>
  );
}

// Which roll the GM last saw on the Rolls tab, so new rolls can show an unread badge.
const seenRoll = { id: localStorage.getItem("ftd.seenRoll") };
const rollsOnly = () => (state.value.chat ?? []).filter((m) => m.rolls?.length);
function unreadRolls() {
  const list = rollsOnly();
  const i = list.findIndex((m) => m.id === seenRoll.id);
  return i < 0 ? (seenRoll.id ? list.length : 0) : i;
}
function markRollsSeen() {
  const top = rollsOnly()[0];
  if (top && seenRoll.id !== top.id) { seenRoll.id = top.id; localStorage.setItem("ftd.seenRoll", top.id); }
}

/** The latest roll in Foundry, pinned at the end of the tab strip. Tap opens the Rolls tab. */
function LastRoll({ afterToggle }) {
  const m = rollsOnly()[0];
  if (tab.value === "rolls") { markRollsSeen(); return null; }
  if (!seenRoll.id && m) markRollsSeen(); // first run: don't flag the whole history as unread
  if (!m) return null;
  const unread = unreadRolls() > 0;
  // A table draw: show what came up ("Dancer"), not just the die.
  const drawn = m.drawn?.length ? m.drawn.map((d) => d.text ?? d.name ?? d).filter((x) => typeof x === "string").join(", ") : null;
  const total = drawn ? drawn.slice(0, 24) : m.rolls.map((r) => r.total).join(" + ");
  const crit = m.rolls[0]?.crit, fumble = m.rolls[0]?.fumble;
  return (
    <button type="button" onClick={() => setTab("rolls")} title="Latest roll · open Rolls"
      aria-label={`Latest roll: ${m.alias || m.author}${m.flavor ? `, ${m.flavor}` : ""}: ${total}. Open Rolls`}
      class={`press ${afterToggle ? "ml-auto short:ml-0" : "ml-auto"} mb-1 hidden md:flex items-center gap-2.5 min-w-0 max-w-[14rem] xl:max-w-[26rem] min-h-11 pl-3 pr-1 rounded border border-rule bg-leaf text-left`}>
      <Dices size={16} class={unread ? "text-brass-text" : "text-ink-3"} aria-hidden="true" />
      <span class="truncate text-sm max-lg:hidden"><b class="font-semibold">{m.alias || m.author}</b>{m.flavor ? <span class="text-ink-2"> · {m.flavor}</span> : null}</span>
      <span class={`num text-xl leading-none px-2 py-1 rounded-[3px] ${crit ? "bg-brass text-brass-ink" : fumble ? "bg-bad-fill text-white" : "bg-leaf-2"}`}>{total}</span>
    </button>
  );
}

const THEME_LABEL = { auto: "Theme: follows device", dark: "Theme: dark", light: "Theme: light" };

const MODE_LABEL = { dis: "Disadv.", normal: "Normal", adv: "Adv." };
const WHO_LABEL = { public: "Public", gm: "GM", blind: "Blind", self: "Self" };

function Header() {
  const b = bridge.value;
  const s = state.value;
  const status = conn.value !== "online" ? ["bg-bad", conn.value === "connecting" ? "Connecting to the relay…" : "Relay offline"]
    : !b.online ? ["bg-warn", "Waiting for Foundry: log in as GM with the module on"] : ["bg-ok", s.world?.title ?? b.world ?? "Connected"];
  const p = rollPrefs.value;
  const [statusOpen, setStatusOpen] = useState(false);
  // "?" (or another part of the app) asks for Status: open it, at the help section if asked.
  useEffect(() => { if (statusRequest.value) setStatusOpen(statusRequest.value); }, [statusRequest.value]);
  activityTick.value;
  // A small marker on the dot: taps waiting, or something went wrong in the last 10 minutes.
  const failed = activity.entries.filter((x) => (x.kind === "error" || x.kind === "app") && Date.now() - x.at < 10 * 60_000 && !QUIET_CODES.has(x.code)).length;
  const missing = b.online ? keyProblems(deck.value, s, liveStatus).length : 0;
  // One short word beside the dot says what needs a look; the dot alone was easy to miss.
  const attentionWord = queued.value > 0 ? `${queued.value} waiting` : failed ? `${failed} failed` : missing ? `${missing} key${missing === 1 ? "" : "s"} missing` : "";
  const attention = !!attentionWord;
  const [bandOpen, setBandOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  return (
    <>
    {/* Outside the header so it doesn't inherit the header's light text colour. */}
    {statusOpen && <StatusPanel focus={statusOpen} onClose={() => { setStatusOpen(false); statusRequest.value = null; }} />}
    {lookOpen && <Appearance onClose={() => setLookOpen(false)} />}
    <header class="safe-top bg-ox text-ox-ink">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 safe-px-3 py-1.5 min-h-14 short:py-0.5 short:min-h-12">
        {/* The whole status block opens the status page (connection, versions, activity log, debug report). */}
        <button type="button" onClick={() => setStatusOpen(true)} title="Status, activity and debug report"
          aria-label={`${status[1]}. Open the status page${attention ? `. Needs attention: ${attentionWord}` : ""}`}
          class="press flex items-center gap-2.5 min-w-0 flex-1 basis-full sm:basis-0 short:basis-40 text-left -mx-1.5 px-1.5 -my-1 py-1 rounded hover:bg-black/15">
          <span class="relative shrink-0 grid place-items-center w-5 h-5" aria-hidden="true">
            <span class={`block w-2.5 h-2.5 rounded-full ring-2 ring-ox-ink/40 ${status[0]}`} />
            {attention && <span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-warn ring-2 ring-ox" />}
          </span>
          <span class="min-w-0">
            <span class="flex items-center gap-2 min-w-0">
              <span class="cap text-lg leading-tight truncate">{status[1]}</span>
              {attention && <span class={`shrink-0 rounded-[3px] text-sm font-semibold leading-none px-1.5 py-1 ${failed ? "bg-bad-fill text-white" : "bg-brass text-brass-ink"}`}>{attentionWord}</span>}
            </span>
            <span class="block text-sm text-ox-ink/80 truncate short:leading-tight">{s.scene ? s.scene.name : b.system ?? ""}{s.combat?.started ? ` · Round ${s.combat.round}` : ""}</span>
          </span>
        </button>
        {/* Phones and iPad portrait: the roll settings fold behind one summary button so the status keeps its room. */}
        <button type="button" class={`band:hidden press inline-flex items-center gap-1.5 rounded min-h-11 px-3 text-sm font-semibold border ${p.mode !== "normal" ? "bg-brass text-brass-ink border-brass" : "border-ox-ink/35"}`}
          aria-expanded={bandOpen} aria-controls="ftd-roll-settings" onClick={() => setBandOpen(!bandOpen)}>
          {MODE_LABEL[p.mode]} · {WHO_LABEL[p.rollMode]}{p.sticky ? " · Stays" : ""}
          {bandOpen ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
        </button>
        <div id="ftd-roll-settings" class={`${bandOpen ? "flex" : "hidden"} band:contents flex-wrap items-center gap-x-3 gap-y-1.5 basis-full band:basis-auto`}>
        <Segmented
          variant="band" label="Roll mode"
          value={p.mode}
          onChange={(mode) => setRollPrefs({ mode })}
          options={[
            { value: "dis", label: "Disadv." },
            { value: "normal", label: "Normal" },
            { value: "adv", label: "Adv." },
          ]}
        />
        <button type="button" onClick={() => setRollPrefs({ sticky: !p.sticky })} aria-pressed={p.sticky}
          class={`press inline-flex items-center gap-1.5 rounded min-h-11 px-2.5 text-sm font-semibold border ${p.sticky ? "bg-ox-ink text-ox border-ox-ink" : "border-ox-ink/35 text-ox-ink/85"}`}
          title={p.sticky ? "Adv./Disadv. stays on after each roll" : "Adv./Disadv. goes back to Normal after each roll"}>
          {p.sticky ? <Lock size={15} aria-hidden="true" /> : <RotateCcw size={15} aria-hidden="true" />}{p.sticky ? "Adv. stays" : "Adv. resets"}
        </button>
        <Segmented
          variant="band" label="Who sees rolls"
          value={p.rollMode}
          onChange={(rollMode) => setRollPrefs({ rollMode })}
          options={[
            { value: "public", label: "Public" },
            { value: "gm", label: "GM" },
            { value: "blind", label: "Blind" },
            { value: "self", label: "Self" },
          ]}
        />
        </div>
        {/* Always visible, even while the roll settings are folded: help and the look of this screen. */}
        <span class="inline-flex gap-1.5">
          {hasHotbar() && (
            <button type="button" onClick={toggleHotbarOnShort} aria-expanded={hotbarOnShort.value} aria-controls="ftd-hotbar"
              title={hotbarOnShort.value ? "Hide the hotbar" : "Show the hotbar"} aria-label="Hotbar"
              class={`press hidden short:max-sm:inline-flex items-center justify-center rounded min-h-11 w-11 border ${hotbarOnShort.value ? "bg-ox-ink text-ox border-ox-ink" : "border-ox-ink/35 text-ox-ink/90"}`}>
              <Zap size={18} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={() => { statusRequest.value = "help"; }} title="How the deck works" aria-label="Help: how the deck works"
            class="press inline-flex items-center justify-center rounded min-h-11 w-11 border border-ox-ink/35 text-ox-ink/90">
            <CircleQuestionMark size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setLookOpen(true)} title="Appearance: theme, light or dark, accent, text size" aria-label={`Appearance (${THEME_LABEL[themePref.value]})`}
            class="press inline-flex items-center justify-center rounded min-h-11 w-11 border border-ox-ink/35 text-ox-ink/90">
            <Palette size={18} aria-hidden="true" />
          </button>
        </span>
      </div>
    </header>
    </>
  );
}

/** iPad/iPhone Safari only: explain Add to Home Screen once (hides the URL bar, full screen). */
function InstallHint() {
  const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || window.matchMedia?.("(display-mode: standalone)").matches;
  const [hidden, setHidden] = useState(localStorage.getItem("ftd.installHint") === "hidden");
  if (!isApple || standalone || hidden) return null;
  const hide = () => { localStorage.setItem("ftd.installHint", "hidden"); setHidden(true); };
  return (
    <div class="bg-leaf border-b border-rule safe-px-3 py-2 flex items-center gap-3">
      <Share size={22} class="text-info shrink-0" aria-hidden="true" />
      <div class="flex-1 text-sm">
        <b>Use it full screen:</b> tap <b>Share</b>{" "}
        <span class="text-ink-2">{/CriOS/.test(navigator.userAgent) ? "(the ⬆︎ icon at the right of the address bar)" : /EdgiOS|FxiOS/.test(navigator.userAgent) ? "(in the browser menu)" : "(or ••• → Share)"}</span>,
        then <b>Add to Home Screen</b>, and open <b>Touch Deck</b> from your Home Screen.
      </div>
      <Btn size="sm" onClick={hide}>Got it</Btn>
    </div>
  );
}

/** Foundry asks to connect without a secret; any signed-in deck can approve it. */
function PairBanner() {
  if (!pairs.value.length) return null;
  return (
    <div class="bg-brass-soft border-b border-brass safe-px-3 py-2 flex flex-col gap-2">
      {pairs.value.map((p) => (
        <div key={p.pairId} class="flex flex-wrap items-center gap-3">
          <Link2 size={24} class="text-brass-text shrink-0" aria-hidden="true" />
          <div class="flex-1 min-w-48">
            <div class="font-semibold">Foundry wants to connect</div>
            <div class="text-sm">From <b class="font-mono text-brass-text break-all">{p.origin ?? "a program on the GM computer (not a browser)"}</b></div>
            <div class="text-sm text-ink-2">Says it's {p.user ?? "?"} · {p.world ?? "?"}{p.system ? ` (${p.system})` : ""}. Only allow it if that address is your Foundry.</div>
          </div>
          <Btn size="sm" onClick={() => act("relay.pairAnswer", { pairId: p.pairId, allow: false })}>Deny</Btn>
          <Btn size="sm" tone="red" onClick={() => act("relay.pairAnswer", { pairId: p.pairId, allow: true }, { success: "Foundry paired" })}>Allow</Btn>
        </div>
      ))}
    </div>
  );
}

/**
 * Bottom strip: the deck's own pinned buttons, or Foundry's macro hotbar (the GM's 5 pages of 10
 * slots, mirrored live). A switch at the end flips between them; the choice is remembered.
 */
function Hotbar() {
  const items = deck.value?.hotbar ?? [];
  const macros = state.value.hotbar ?? [];
  const [pick, setPick] = useState(localStorage.getItem("ftd.hotbarMode"));
  const [page, setPage] = useState(Number(localStorage.getItem("ftd.hotbarPage")) || 1);
  const mode = pick ?? (items.length ? "deck" : "foundry");
  if (!items.length && !macros.length) return null;
  const choose = (m) => { setPick(m); localStorage.setItem("ftd.hotbarMode", m); };
  const turn = (d) => { const p = ((page - 1 + d + 5) % 5) + 1; setPage(p); localStorage.setItem("ftd.hotbarPage", String(p)); };
  const showFoundry = mode === "foundry" && macros.length > 0;
  const fade = useEdgeFade();
  return (
    <div id="ftd-hotbar" class={`flex gap-2 safe-px-3 pt-2 pb-2 short:pt-1.5 short:pb-1.5 border-t-2 border-ink bg-leaf items-center safe-bottom ${hotbarOnShort.value ? "" : "short:hidden"}`}>
      <div ref={fade} class="flex gap-2 overflow-x-auto no-scrollbar edge-fade flex-1 min-w-0">
        {showFoundry || !items.length ? <FoundryHotbar macros={macros} page={page} turn={turn} /> : items.map((b) => <DeckButton key={b.id} button={b} compact />)}
      </div>
      {items.length > 0 && macros.length > 0 && (
        <button type="button" onClick={() => choose(showFoundry ? "deck" : "foundry")} title={showFoundry ? "Show deck hotbar" : "Show Foundry macro hotbar"}
          class="press shrink-0 rounded border border-rule-strong bg-leaf-2 w-16 h-14 flex flex-col items-center justify-center gap-0.5 cap text-[13px] text-ink-2">
          {showFoundry ? <LayoutGrid size={18} aria-hidden="true" /> : <Zap size={18} aria-hidden="true" />}{showFoundry ? "Deck" : "Macros"}
        </button>
      )}
    </div>
  );
}

function FoundryHotbar({ macros, page, turn }) {
  const bySlot = new Map(macros.map((m) => [m.slot, m]));
  const slots = Array.from({ length: 10 }, (_, i) => (page - 1) * 10 + i + 1);
  return (
    <>
      <button type="button" class="press shrink-0 w-11 min-h-14 rounded border border-rule flex flex-col items-center justify-center text-ink-2" onClick={() => turn(1)}
        aria-label={`Macro page ${page} of 5. Tap for the next page`} title="Next macro page">
        <span class="text-xs leading-none">Page</span>
        <span class="num text-xl leading-none text-ink">{page}</span>
      </button>
      {slots.map((slot) => {
        const m = bySlot.get(slot);
        const key = slot % 10;
        if (!m) return <div key={slot} class="shrink-0 w-7 h-14 rounded bg-leaf-2 max-sm:hidden" aria-hidden="true" />;
        return (
          <button type="button" key={slot} title={m.name} onClick={() => act("macro.execute", { id: m.id }, { success: m.name })}
            class="press relative shrink-0 w-20 h-14 rounded border border-rule-strong bg-leaf-2 overflow-hidden flex flex-col items-center justify-end">
            <Img blank src={m.img} size={56} class="absolute inset-0 w-full h-full object-cover opacity-35" />
            <span class="absolute top-0.5 left-1 num text-xs text-ink-2">{key}</span>
            <span class="relative text-[13px] leading-tight font-semibold px-1 pb-1 line-clamp-2 text-center">{m.name}</span>
          </button>
        );
      })}
    </>
  );
}

function Login() {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(loginError.value === "BAD_SESSION" ? "Session expired — enter the PIN again" : null);
  const submit = async (value) => {
    setBusy(true); setErr(null);
    try { await login(value); connect(); } catch (e) { setErr(e.message); setPin(""); }
    setBusy(false);
  };
  const press = (d) => {
    if (busy) return;
    const next = (pin + d).slice(0, 12);
    setPin(next);
  };
  return (
    // Scrolls if the card is ever taller than the screen. Short screens (a phone on its side) put
    // the PIN beside the keypad so the whole card fits without scrolling.
    <div class="h-full overflow-y-auto safe-top safe-bottom safe-x bg-ground">
    <div class="min-h-full flex items-center justify-center p-6 short:p-3">
      <div class="leaf w-full max-w-sm short:max-w-2xl overflow-hidden">
        <div class="bg-ox text-ox-ink px-5 py-4 short:py-2">
          <div class="cap text-2xl short:text-xl leading-tight">Foundry Touch Deck</div>
          <div class="text-ox-ink/85">Enter the PIN shown in the relay window</div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (pin) submit(pin); }} class="flex flex-col items-center gap-4 p-5 short:flex-row short:items-stretch short:gap-3 short:p-3">
          <div class="flex flex-col items-center justify-center gap-4 w-full short:flex-1 short:min-w-0">
          <input
            type="password" inputMode="numeric" autoComplete="one-time-code" value={pin}
            onInput={(e) => setPin(e.currentTarget.value.replace(/\D/g, "").slice(0, 12))}
            class="inp num text-center !text-3xl tracking-[0.4em] !h-16"
            aria-label="PIN"
          />
          {err && <div class="text-bad font-semibold text-center" role="alert">{err}</div>}
          </div>
          <div class="grid grid-cols-3 gap-2.5 short:gap-1.5 w-full short:flex-1 short:min-w-0">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "go"].map((k) => (
              <button
                type={k === "go" ? "submit" : "button"} key={k} disabled={busy}
                aria-label={k === "del" ? "Delete" : k === "go" ? "Sign in" : k}
                onClick={k === "go" ? undefined : () => (k === "del" ? setPin(pin.slice(0, -1)) : press(k))}
                class={`press h-16 short:h-11 rounded border num text-3xl short:text-2xl grid place-items-center ${k === "go" ? "bg-ox text-ox-ink border-ox" : "bg-leaf-2 border-rule-strong"}`}
              >
                {k === "del" ? <Delete size={26} /> : k === "go" ? <ArrowRight size={28} /> : k}
              </button>
            ))}
          </div>
        </form>
      </div>
    </div>
    </div>
  );
}
