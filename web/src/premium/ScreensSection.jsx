// Named screens (Premium): every connected screen, what it's showing, and controls for each.
import { useState } from "preact/hooks";
import { Monitor, Tablet, Smartphone, Pencil, Radar, LogOut, Check, X, Crown } from "lucide-preact";
import { deck, toast } from "../store.js";
import { Btn } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { screens, selfId, screenName, renameSelf, renameScreen, setScreenProfile, identifyScreen, signOutScreen, claimGm, tabName } from "./screens.js";
import { FEATURES } from "../lib/features.js";

const KIND_ICON = { iPad: Tablet, Phone: Smartphone };
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function PremiumTag() {
  return <span class="cap text-xs rounded-[3px] px-1.5 py-0.5 border border-current opacity-90" title="A Premium feature">Premium</span>;
}

export function ScreensSection() {
  const list = [...screens.value].sort((a, b) => (a.id === selfId.value ? -1 : b.id === selfId.value ? 1 : a.since - b.since));
  const profiles = deck.value?.profiles ?? [];
  const meGm = !!list.find((c) => c.id === selfId.value)?.gm;
  return (
    <section class="leaf mb-4" aria-label="Screens">
      <div class="bar">Screens<span class="ml-auto inline-flex items-center gap-2"><span class="bar-note !ml-0">{list.length} connected</span><PremiumTag /></span></div>
      <p class="px-3 pt-2.5 pb-1 text-sm text-ink-2">{FEATURES.namedScreens.blurb} Two tabs on one computer share a name but show up as separate rows.</p>
      <GmClaim meGm={meGm} someoneGm={list.some((c) => c.gm)} />
      {list.length ? (
        <div class="ruled">{list.map((c) => <ScreenRow key={c.id} c={c} self={c.id === selfId.value} canManage={c.id === selfId.value || meGm} profiles={profiles} />)}</div>
      ) : <p class="px-3 py-3 text-ink-2">Only this screen is connected.</p>}
    </section>
  );
}

/** Only the GM screen may rename, re-profile or sign out other screens; claiming it takes the PIN again. */
function GmClaim({ meGm, someoneGm }) {
  const [asking, setAsking] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  if (meGm) return <p class="mx-3 mb-2 text-sm inline-flex items-center gap-1.5"><Crown size={15} class="text-ink-2" aria-hidden="true" />This is the GM screen: it can rename, change and sign out the others.</p>;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await claimGm(pin); toast("This is now the GM screen", "ok"); setAsking(false); }
    catch (err) { toast(err.message, "error", 4000); }
    finally { setBusy(false); setPin(""); }
  };
  return (
    <div class="mx-3 mb-2 rounded border border-rule bg-leaf-2 px-3 py-2.5">
      <p class="text-sm text-ink-2">{someoneGm ? "Another screen is the GM screen, so only it can change the others." : "No GM screen yet. Only the GM screen can rename, change or sign out other screens."}</p>
      {asking ? (
        <form class="flex flex-wrap items-center gap-2 mt-2" onSubmit={submit}>
          <input class="inp !w-36 num tracking-[.2em]" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={12}
            aria-label="PIN" placeholder="PIN" value={pin} onInput={(e) => setPin(e.currentTarget.value.replace(/\D/g, ""))} />
          <Btn size="sm" tone="red" type="submit" disabled={busy || !pin}><Check size={15} aria-hidden="true" />Confirm</Btn>
          <Btn size="sm" onClick={() => { setAsking(false); setPin(""); }}>Cancel</Btn>
        </form>
      ) : (
        <Btn size="sm" class="mt-2" onClick={() => setAsking(true)}><Crown size={15} aria-hidden="true" />Make this the GM screen</Btn>
      )}
    </div>
  );
}

function ScreenRow({ c, self, canManage, profiles }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const Icon = KIND_ICON[c.kind] ?? Monitor;
  const v = c.view ?? {};
  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast(ok, "ok"); } catch (e) { toast(e.message, "error"); } finally { setBusy(false); }
  };
  const where = [v.tab && `${tabName(v.tab)} tab`, v.tab === "deck" && v.pageName && `page “${v.pageName}”`, v.look].filter(Boolean).join(" · ");
  return (
    <div class="px-3 py-2.5">
      <div class="flex items-center gap-2.5 min-h-11">
        <Icon size={20} class="text-ink-2 shrink-0" aria-hidden="true" />
        {editing
          ? <RenameForm initial={self ? screenName.value || c.name : c.name} onCancel={() => setEditing(false)}
              onSave={(n) => { setEditing(false); return run(() => (self ? renameSelf(n) : renameScreen(c.id, n)), `Renamed to “${n || c.kind}”`); }} />
          : <>
            <span class="flex-1 min-w-0">
              <span class="font-semibold">{c.name}</span>
              {self && <span class="ml-2 cap text-xs rounded-[3px] px-1.5 py-0.5 bg-ox text-ox-ink">This screen</span>}
              {c.gm && <span class="ml-2 cap text-xs rounded-[3px] px-1.5 py-0.5 border border-rule-strong">GM screen</span>}
              <span class="block text-sm text-ink-2 truncate">{[c.kind !== c.name && c.kind, `since ${time(c.since)}`].filter(Boolean).join(" · ")}</span>
            </span>
            {canManage && <Btn size="sm" disabled={busy} onClick={() => setEditing(true)} aria-label={`Rename ${c.name}`}><Pencil size={15} aria-hidden="true" />Rename</Btn>}
          </>}
      </div>
      {!editing && <>
        <p class="text-sm text-ink-2 mt-1">{where ? `Showing: ${where}` : "Showing: not reported yet"}</p>
        <div class="flex flex-wrap items-center gap-2 mt-2">
          {profiles.length > 0 && canManage && (
            <label class="inline-flex items-center gap-2 text-sm text-ink-2">Profile
              <select class="min-h-11 rounded border border-rule-strong bg-leaf-2 text-ink px-2" disabled={busy} value={v.profile ?? ""}
                onChange={(e) => { const id = e.currentTarget.value; run(() => setScreenProfile(c.id, id), null); }}>
                <option value="">Every page</option>
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {!self && <Btn size="sm" disabled={busy} onClick={() => run(() => identifyScreen(c.id), `“${c.name}” is showing its name`)}><Radar size={15} aria-hidden="true" />Show name on it</Btn>}
          {!self && canManage && <HoldButton tone="slate" onConfirm={() => run(() => signOutScreen(c.id), `Signed out “${c.name}”`)}><LogOut size={15} aria-hidden="true" />Hold: sign out</HoldButton>}
        </div>
      </>}
    </div>
  );
}

function RenameForm({ initial, onSave, onCancel }) {
  const [v, setV] = useState(initial ?? "");
  return (
    <form class="flex-1 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onSave(v.trim()); }}>
      <input class="flex-1 min-w-40 min-h-11 rounded border border-rule-strong bg-leaf-2 px-3" value={v} maxLength={40} autoFocus
        aria-label="Screen name" placeholder="e.g. GM iPad, Laptop, Player TV" onInput={(e) => setV(e.currentTarget.value)} />
      <Btn size="sm" tone="red" type="submit"><Check size={15} aria-hidden="true" />Save</Btn>
      <Btn size="sm" onClick={onCancel} aria-label="Cancel"><X size={15} aria-hidden="true" /></Btn>
    </form>
  );
}

/** Full-screen name card when another screen asks "which one are you?". */
export function IdentifyOverlay({ name }) {
  if (!name) return null;
  return (
    <div class="fixed inset-0 z-[60] grid place-items-center bg-ground/80 pointer-events-none" role="status" aria-live="assertive">
      <div class="leaf px-10 py-8 text-center shadow-[var(--shadow)] border-2 border-ox">
        <p class="cap text-sm text-ink-2 mb-2">This screen is</p>
        <p class="cap text-[clamp(2.5rem,9vw,5rem)] leading-none">{name}</p>
      </div>
    </div>
  );
}
