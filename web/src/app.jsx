import { useState } from "preact/hooks";
import { conn, bridge, state, tab, setTab, loginError, rollPrefs, setRollPrefs, deck, pairs, act } from "./store.js";
import { login, connect } from "./net/socket.js";
import { Toasts, Segmented, Btn } from "./components/ui.jsx";
import { DeckButton } from "./components/DeckButton.jsx";
import { DeckView } from "./views/DeckView.jsx";
import { TokenView } from "./views/TokenView.jsx";
import { SceneView } from "./views/SceneView.jsx";
import { JournalView } from "./views/JournalView.jsx";
import { PartyView } from "./views/PartyView.jsx";

const TABS = [
  { id: "deck", label: "Deck", icon: "▦" },
  { id: "token", label: "Token", icon: "♟" },
  { id: "party", label: "Party", icon: "🛡" },
  { id: "scene", label: "Scene", icon: "🗺" },
  { id: "journal", label: "Journals", icon: "📖" },
];

export function App() {
  if (conn.value === "login") return <Login />;
  const View = { deck: DeckView, token: TokenView, party: PartyView, scene: SceneView, journal: JournalView }[tab.value] ?? DeckView;
  return (
    <div class="h-full flex flex-col">
      <Toasts />
      <Header />
      <PairBanner />
      <InstallHint />
      <main class="flex-1 min-h-0 scroll-y">
        <View />
      </main>
      <Hotbar />
      <nav class="flex border-t border-slate-800 bg-[#0e1117] safe-bottom">
        {TABS.map((t) => (
          <button
            type="button" key={t.id} onClick={() => setTab(t.id)}
            class={`press flex-1 flex flex-col items-center gap-0.5 pt-2 pb-1 text-xs font-semibold ${tab.value === t.id ? "text-amber-400" : "text-slate-400"}`}
          >
            <span class="text-xl leading-none">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Header() {
  const b = bridge.value;
  const s = state.value;
  const status = conn.value !== "online" ? ["bg-red-500", conn.value === "connecting" ? "Connecting…" : "Relay offline"]
    : !b.online ? ["bg-amber-500", "Waiting for Foundry — log in as GM with the module enabled"] : ["bg-emerald-500", s.world?.title ?? b.world ?? "Connected"];
  const p = rollPrefs.value;
  return (
    <header class="safe-top border-b border-slate-800 bg-[#0e1117]">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <span class={`w-2.5 h-2.5 rounded-full shrink-0 ${status[0]}`} />
          <div class="min-w-0">
            <div class="text-sm font-semibold truncate">{status[1]}</div>
            <div class="text-xs text-slate-400 truncate">{s.scene ? `Scene: ${s.scene.name}` : b.system ?? ""}{s.combat?.started ? ` · Round ${s.combat.round}` : ""}</div>
          </div>
        </div>
        <Segmented
          value={p.mode}
          onChange={(mode) => setRollPrefs({ mode })}
          options={[
            { value: "dis", label: "Dis", activeClass: "bg-red-600 text-white" },
            { value: "normal", label: "Normal" },
            { value: "adv", label: "Adv", activeClass: "bg-emerald-600 text-white" },
          ]}
        />
        <Segmented
          value={p.rollMode}
          onChange={(rollMode) => setRollPrefs({ rollMode })}
          options={[
            { value: "public", label: "Public" },
            { value: "gm", label: "GM" },
            { value: "blind", label: "Blind", activeClass: "bg-violet-600 text-white" },
            { value: "self", label: "Self" },
          ]}
        />
        <button type="button" onClick={() => setRollPrefs({ sticky: !p.sticky })}
          class={`press text-xs rounded-lg px-2 min-h-10 border ${p.sticky ? "border-amber-400 text-amber-300" : "border-slate-700 text-slate-400"}`}
          title="Keep Adv/Dis selected after rolling">
          {p.sticky ? "🔒 Keep" : "↺ Reset"}
        </button>
      </div>
    </header>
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
    <div class="bg-sky-500/10 border-b border-sky-500/40 px-3 py-2 flex items-center gap-3">
      <span class="text-2xl">📲</span>
      <div class="flex-1 text-sm">
        <b>Use it full screen:</b> tap <b>Share</b>{" "}
        <span class="text-slate-400">{/CriOS/.test(navigator.userAgent) ? "(the ⬆︎ icon at the right of the address bar)" : /EdgiOS|FxiOS/.test(navigator.userAgent) ? "(in the browser menu)" : "(or ••• → Share)"}</span>,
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
    <div class="bg-amber-500/15 border-b border-amber-500/40 px-3 py-2 flex flex-col gap-2">
      {pairs.value.map((p) => (
        <div key={p.pairId} class="flex flex-wrap items-center gap-3">
          <span class="text-2xl">🔗</span>
          <div class="flex-1 min-w-48">
            <div class="font-semibold">Foundry wants to connect</div>
            <div class="text-sm">From <b class="font-mono text-amber-200 break-all">{p.origin ?? "a program on the GM computer (not a browser)"}</b></div>
            <div class="text-xs text-slate-400">Says it's {p.user ?? "?"} · {p.world ?? "?"}{p.system ? ` (${p.system})` : ""}. Only allow it if that address is your Foundry.</div>
          </div>
          <Btn size="sm" onClick={() => act("relay.pairAnswer", { pairId: p.pairId, allow: false })}>Deny</Btn>
          <Btn size="sm" tone="emerald" onClick={() => act("relay.pairAnswer", { pairId: p.pairId, allow: true }, { success: "Foundry paired" })}>Allow</Btn>
        </div>
      ))}
    </div>
  );
}

function Hotbar() {
  const items = deck.value?.hotbar ?? [];
  if (!items.length) return null;
  return (
    <div class="flex gap-2 px-3 py-2 border-t border-slate-800 bg-[#0e1117] overflow-x-auto">
      {items.map((b) => <DeckButton key={b.id} button={b} compact />)}
    </div>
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
    <div class="h-full flex flex-col items-center justify-center gap-6 p-6 safe-top safe-bottom">
      <div class="text-center">
        <div class="text-3xl font-bold text-amber-400">Foundry Touch Deck</div>
        <div class="text-slate-400 mt-1">Enter the PIN shown in the relay window</div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (pin) submit(pin); }} class="flex flex-col items-center gap-4">
        <input
          type="password" inputMode="numeric" autoComplete="one-time-code" value={pin}
          onInput={(e) => setPin(e.currentTarget.value.replace(/\D/g, "").slice(0, 12))}
          class="bg-slate-900 border border-slate-700 rounded-xl text-center text-3xl tracking-[0.5em] w-72 h-16"
          aria-label="PIN"
        />
        {err && <div class="text-red-400 text-sm">{err}</div>}
        <div class="grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "→"].map((k) => (
            <button
              type={k === "→" ? "submit" : "button"} key={k} disabled={busy}
              onClick={k === "→" ? undefined : () => (k === "⌫" ? setPin(pin.slice(0, -1)) : press(k))}
              class={`press w-20 h-20 rounded-2xl text-2xl font-semibold border ${k === "→" ? "bg-amber-500 text-black border-amber-300" : "bg-slate-800 border-slate-600"}`}
            >
              {k}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
