// Party = the GM screen: every PC at a glance, secret group rolls, roll tables, pause.
import { useEffect, useMemo, useState } from "preact/hooks";
import { state, act, rollPrefs, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Empty, Section, Segmented, Img } from "../components/ui.jsx";
import { Statblock } from "./TokenView.jsx";
import { actNow } from "../lib/optimistic.js";
import { toastWithUndo } from "../lib/damage.js";
import { Pause, Play, Coffee, Star, LocateFixed, ScrollText, ArrowLeft, Dices, Award, Users, Minus, Plus, CircleDot, Clock, Moon, Tent, MapPinned, Megaphone } from "lucide-preact";
import { HoldButton } from "../components/DeckButton.jsx";
import { TableDisplay } from "../components/Extras.jsx";
import { partyRoll, sortRows, stillWaiting } from "../lib/rollRequest.js";

const CHECKS = {
  dnd5e: [
    ["Perception", "skill", "prc"], ["Insight", "skill", "ins"], ["Investigation", "skill", "inv"], ["Stealth", "skill", "ste"],
    ["Survival", "skill", "sur"], ["Arcana", "skill", "arc"], ["History", "skill", "his"], ["Religion", "skill", "rel"],
    ["Nature", "skill", "nat"], ["Athletics", "skill", "ath"], ["Acrobatics", "skill", "acr"], ["Deception", "skill", "dec"],
    ["Medicine", "skill", "med"], ["Sleight of Hand", "skill", "slt"], ["Animal Handling", "skill", "ani"], ["Intimidation", "skill", "itm"],
    ["Performance", "skill", "prf"], ["Persuasion", "skill", "per"],
    ["STR check", "ability", "str"], ["DEX check", "ability", "dex"], ["CON check", "ability", "con"], ["INT check", "ability", "int"], ["WIS check", "ability", "wis"], ["CHA check", "ability", "cha"],
    ["STR save", "save", "str"], ["DEX save", "save", "dex"], ["CON save", "save", "con"], ["INT save", "save", "int"], ["WIS save", "save", "wis"], ["CHA save", "save", "cha"],
    ["Initiative", "initiative", "init"],
  ],
  pf2e: [
    ["Perception", "perception", "perception"], ["Stealth", "skill", "stealth"], ["Survival", "skill", "survival"], ["Arcana", "skill", "arcana"],
    ["Religion", "skill", "religion"], ["Nature", "skill", "nature"], ["Occultism", "skill", "occultism"], ["Society", "skill", "society"],
    ["Athletics", "skill", "athletics"], ["Fortitude", "save", "fortitude"], ["Reflex", "save", "reflex"], ["Will", "save", "will"],
  ],
};

export function PartyView() {
  const s = state.value;
  const [focus, setFocus] = useState(null);
  // Players, not characters: one player with two characters counts once.
  const online = new Set(s.party.filter((p) => p.online).map((p) => p.player ?? p.id)).size;
  return (
    <div class="p-3 max-w-[105rem] mx-auto">
      <Section title="Party" note={s.party.length ? `${s.party.length} character${s.party.length === 1 ? "" : "s"} · ${online} player${online === 1 ? "" : "s"} online` : null} pad={false}>
        {!s.party.length ? (
          <Empty icon={Users} title="No player characters yet">Assign a character to each player in Foundry (Settings → Users → the player → Character) and they appear here.</Empty>
        ) : <Roster party={s.party} onOpen={setFocus} />}
      </Section>

      {/* Session controls sit under the roster: the party is what a GM looks for first. */}
      <div class="flex flex-wrap items-center gap-2 mb-4" aria-label="Session">
        <PauseKey />
        {s.capabilities?.breaktime && <BreakKey />}
        <TimeStrip />
        <RecapKey />
      </div>

      <div class="grid grid-cols-1 gap-3 lg:grid-cols-2 items-start">
        <div>
          <GroupRoll />
          {s.capabilities?.tokenbar && <AwardXp />}
        </div>
        <div>
          <PlayersView />
          <Tables />
        </div>
      </div>

      <PcDrawer p={s.party.find((x) => x.id === focus)} onClose={() => setFocus(null)} />
    </div>
  );
}

/** Session recap: what happened this session as text to paste into Discord or a journal (see module recap.js). */
function RecapKey() {
  const [open, setOpen] = useState(false);
  const [r, setR] = useState(null);
  const load = async () => { setR(null); try { setR(await request("session.recap")); } catch (e) { setR({ error: e.message }); } };
  const show = () => { setOpen(true); load(); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(r.text); toast("Recap copied. Paste it into Discord or a journal.", "ok", 3000); }
    catch { toast("Couldn't copy here. Select the text and copy it by hand.", "info", 4000); }
  };
  const reset = async () => {
    const d = await act("session.reset");
    if (!d) return;
    toast("New session started. The last recap is still in your clipboard if you copied it.", "ok", 4000);
    load();
  };
  return (
    <>
      <Btn size="lg" onClick={show}><ScrollText size={18} aria-hidden="true" />Session recap</Btn>
      <Drawer open={open} onClose={() => setOpen(false)} title="Session recap">
        {!r ? <p class="text-ink-2">Gathering the session…</p> : r.error ? <p class="text-bad" role="alert">{r.error}</p> : (
          <div class="grid gap-3">
            <p class="text-sm text-ink-2">Counted since {new Date(r.startedAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}: fights, damage and healing, natural 20s and 1s, XP, loot and in-game time. Only kept on the GM's computer.</p>
            <pre class="leaf p-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed font-[inherit] select-text">{r.text}</pre>
            <div class="flex flex-wrap gap-2">
              <Btn tone="emerald" onClick={copy}>Copy recap</Btn>
              <Btn onClick={load}>Refresh</Btn>
              <HoldButton tone="slate" class="ml-auto" onConfirm={reset}>Hold: start a new session</HoldButton>
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}

const STEPS = [[6, "+1 round"], [60, "+1 min"], [600, "+10 min"], [3600, "+1 h"], [28800, "+8 h"]];

/** Move the world clock on, with an Undo in the toast: a stray "+8 h" is easy to take back. */
async function advanceTime(n, label) {
  const r = await act("time.advance", { seconds: n });
  if (!r) return; // act already showed the error
  toast(`Time ${label}${r.label ? ` → ${r.label}` : ""}`, "ok", 6000, {
    label: "Undo",
    run: () => act("time.advance", { seconds: -n }, { success: (d) => `Time put back${d?.label ? ` → ${d.label}` : ""}` }),
  });
}

/** World clock (calendar-aware) with time steps and the Rest… button: a strip beside Pause, always in view. */
function TimeStrip() {
  const s = state.value;
  const time = s.gm?.time;
  const [rest, setRest] = useState(null); // "short" | "long" while the rest drawer is open
  if (!time) return null;
  return (
    <div class="leaf flex flex-wrap items-center gap-2 px-3 py-2 min-h-14 flex-1 min-w-[min(18rem,100%)]">
      <Clock size={20} class="text-ink-3 shrink-0" aria-hidden="true" />
      <span class="num text-xl leading-tight mr-1" aria-live="polite" title={time.source !== "core" ? time.source : undefined}>{time.label}</span>
      <div class="flex flex-wrap gap-1.5" role="group" aria-label="Move time on">
        {STEPS.map(([n, label]) => <Btn key={n} size="sm" onClick={() => advanceTime(n, label)}>{label}</Btn>)}
      </div>
      {s.gm?.canRest && (
        <div class="flex flex-wrap gap-1.5 ml-auto">
          <Btn size="sm" onClick={() => setRest("short")}><Tent size={16} aria-hidden="true" />Short rest…</Btn>
          <Btn size="sm" onClick={() => setRest("long")}><Moon size={16} aria-hidden="true" />Long rest…</Btn>
        </div>
      )}
      {rest && <RestDrawer kind={rest} onClose={() => setRest(null)} />}
    </div>
  );
}

/** A rest for the chosen PCs: what each should get back, then what each actually got. */
function RestDrawer({ kind, onClose }) {
  const [prev, setPrev] = useState(null); // party.restPreview answer, or { error }
  const [skip, setSkip] = useState(() => new Set()); // actorIds left out
  const [advance, setAdvance] = useState(() => localStorage.getItem("ftd.restAdvance") !== "off");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { request("party.restPreview", { kind }).then(setPrev).catch((e) => setPrev({ error: e.message })); }, [kind]);
  const long = kind === "long";
  const chosen = (prev?.actors ?? []).filter((a) => !skip.has(a.actorId));
  const go = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const d = await act("party.rest", { kind, advance, actorIds: chosen.map((a) => a.actorId) });
    setBusy(false);
    if (d) setRes(d);
  };
  const toggle = (id) => setSkip((s0) => { const n = new Set(s0); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Drawer open onClose={onClose} title={long ? "Long rest" : "Short rest"}>
      {!prev ? <p class="text-ink-2">Reading the character sheets…</p>
        : prev.error ? <p class="text-bad" role="alert">{prev.error}</p>
        : res ? (
          <section class="leaf" aria-label="Rest results">
            <div class="bar">{long ? "Long" : "Short"} rest done{res.time ? ` · ${res.time.label}` : ""}</div>
            <div class="ruled">
              {res.results.map((r) => (
                <div key={r.actorId} class="px-3 py-2.5">
                  <div class="font-semibold">{r.name}{!r.ok && <span class="text-bad font-normal"> · not rested: {r.error}</span>}</div>
                  {r.ok && <div class="text-sm text-ink-2">{r.changes?.length ? r.changes.join(" · ") : "Nothing changed"}</div>}
                </div>
              ))}
            </div>
            <div class="p-3 border-t border-rule"><Btn tone="red" onClick={onClose}>Done</Btn></div>
          </section>
        ) : (
          <>
            <p class="text-ink-2 mb-3">{long ? "Each character gets back about this. The system works out the exact amounts." : "Short rest resources recharge. Players spend their own hit dice on their sheets."} Untick anyone who isn't resting.</p>
            <div class="leaf ruled mb-4">
              {prev.actors.map((a) => (
                <label key={a.actorId} class="flex items-start gap-3 px-3 py-2.5 cursor-pointer">
                  <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={!skip.has(a.actorId)} onChange={() => toggle(a.actorId)} />
                  <span class="flex-1 min-w-0">
                    <span class="font-semibold block">{a.name}</span>
                    <span class="text-sm text-ink-2 block">{a.gains.length ? a.gains.join(" · ") : "Nothing to get back"}</span>
                  </span>
                </label>
              ))}
              {!prev.actors.length && <p class="px-3 py-3 text-ink-2">No player characters. Assign characters to players in Foundry.</p>}
            </div>
            <label class="inline-flex items-center gap-2 cursor-pointer min-h-11 mb-3">
              <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={advance} onChange={(e) => { const v = e.currentTarget.checked; setAdvance(v); localStorage.setItem("ftd.restAdvance", v ? "on" : "off"); }} />
              <span class="font-semibold">Move time on {long ? "8 hours" : "1 hour"}</span>
            </label>
            <div class="flex flex-wrap gap-2 border-t border-rule pt-3">
              {long
                ? <HoldButton tone="red" class="!min-h-12 !text-base" onConfirm={go}><Moon size={16} aria-hidden="true" />Hold: long rest for {chosen.length}</HoldButton>
                : <Btn tone="red" disabled={busy || !chosen.length} onClick={go}><Tent size={16} aria-hidden="true" />Short rest for {chosen.length}</Btn>}
              <Btn onClick={onClose}>Cancel</Btn>
            </div>
          </>
        )}
    </Drawer>
  );
}

/** Where the players look: bring them to the scene you're viewing, or ping a token for everyone. */
function PlayersView() {
  const s = state.value;
  const elsewhere = s.party.filter((p) => p.online).length;
  return (
    <Section title="Players' view">
      <div class="flex flex-wrap gap-2">
        <HoldButton tone="slate" onConfirm={() => act("view.pull", {}, { success: (d) => (d.pulled.length ? `Brought ${d.pulled.join(", ")} to ${d.scene}` : d.online === 0 ? "No players are connected right now" : `Everyone is already on ${d.scene}`) })}>
          <MapPinned size={16} aria-hidden="true" />Hold: bring players here
        </HoldButton>
        <Btn disabled={!s.selected?.length && !s.targets?.length} onClick={() => act("view.ping", { pull: true }, { success: "Pinged for everyone" })}>
          <Megaphone size={16} aria-hidden="true" />Look here
        </Btn>
        {!s.selected?.length && !s.targets?.length && <span class="self-center text-sm text-ink-2">Select a token in Foundry to use Look here.</span>}
      </div>
      <p class="text-sm text-ink-2 mt-2">
        <b>Bring players here</b> moves every connected player to {s.scene ? `“${s.scene.name}”` : "the scene you're viewing"}{elsewhere ? "" : " (no players online right now)"}. <b>Look here</b> pings the selected token and moves their view to it.
      </p>
      <TableDisplay />
    </Section>
  );
}

function PauseKey() {
  const paused = state.value.gm?.paused;
  return (
    <button type="button" onClick={() => actNow("game.pause", { paused: "toggle" })} aria-pressed={!!paused}
      class={`press inline-flex items-center gap-2 rounded border px-4 min-h-12 cap text-lg ${paused ? "bg-brass text-brass-ink border-brass" : "bg-leaf border-rule-strong"}`}>
      {paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}
      {paused ? "Paused · tap to resume" : "Pause game"}
    </button>
  );
}

function BreakKey() {
  const on = state.value.gm?.onBreak;
  return (
    <button type="button" onClick={() => act(on ? "break.end" : "break.start", {}, { success: on ? "Break over" : "Break called" })} aria-pressed={!!on}
      class={`press inline-flex items-center gap-2 rounded border px-4 min-h-12 cap text-lg ${on ? "bg-brass text-brass-ink border-brass" : "bg-leaf border-rule-strong"}`}>
      <Coffee size={20} aria-hidden="true" />
      {on ? "On break · tap to end" : "Call a break"}
    </button>
  );
}

/** Monk's TokenBar: XP for the party tokens on the scene (it splits the total as its settings say). */
function AwardXp() {
  const [xp, setXp] = useState("");
  const [reason, setReason] = useState("");
  const n = Number(xp) || 0;
  const give = async () => {
    if (n <= 0) return;
    const r = await act("tokenbar.xp", { xp: n, reason: reason.trim() || undefined }, { success: `Awarded ${n} XP` });
    if (r) { setXp(""); setReason(""); }
  };
  return (
    <Section title="Award XP" note="Monk's TokenBar">
      <p class="text-ink-2 mb-2">Goes to the party tokens on the viewed scene; TokenBar splits it as its settings say.</p>
      <div class="flex flex-wrap gap-1.5 mb-2">
        {[50, 100, 200, 450, 700, 1100].map((v) => <Btn key={v} size="sm" class="num !text-lg" active={n === v} onClick={() => setXp(String(v))}>{v}</Btn>)}
      </div>
      <div class="flex flex-wrap gap-2">
        <input class="inp !w-28 text-center num !text-xl" inputMode="numeric" placeholder="XP" aria-label="XP amount" value={xp} onInput={(e) => setXp(e.currentTarget.value.replace(/\D/g, ""))} />
        <input class="inp flex-1 min-w-40" placeholder="Reason (optional)" aria-label="Reason" value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
        <Btn tone="red" disabled={n <= 0} onClick={give}><Award size={18} aria-hidden="true" />Award</Btn>
      </div>
    </Section>
  );
}

const MODE_LABEL = { public: "Public", gm: "GM", blind: "Blind", self: "Self" };
const MODE_OPTIONS = Object.entries(MODE_LABEL).map(([value, label]) => ({ value, label }));

/**
 * Who sees a roll: follows the band's "Who sees rolls" unless changed here. An override is remembered
 * (per control) until "Use band" clears it; picking the band's own mode also clears it.
 */
function useWhoSees(storageKey) {
  const band = rollPrefs.value.rollMode ?? "public";
  const [override, setOverride] = useState(() => localStorage.getItem(storageKey));
  const set = (v) => {
    if (v === band) { setOverride(null); localStorage.removeItem(storageKey); }
    else { setOverride(v); localStorage.setItem(storageKey, v); }
  };
  const reset = () => { setOverride(null); localStorage.removeItem(storageKey); };
  return { mode: override ?? band, band, override: override && override !== band ? override : null, set, reset };
}

function WhoSees({ w, class: cls = "" }) {
  return (
    <div class={`flex flex-wrap items-center gap-2 ${cls}`}>
      <Segmented scroll label="Who sees it" value={w.mode} onChange={w.set} options={MODE_OPTIONS} />
      {w.override
        ? <span class="text-sm text-ink-2 inline-flex items-center gap-2">Overrides band ({MODE_LABEL[w.band] ?? w.band})<Btn size="sm" onClick={w.reset}>Use band</Btn></span>
        : <span class="text-sm text-ink-2">Uses band: {MODE_LABEL[w.band] ?? w.band}</span>}
    </div>
  );
}

export function HpBar({ hp, thick }) {
  if (!hp?.[1]) return null;
  const pct = Math.max(0, Math.min(1, hp[0] / hp[1]));
  return (
    <span class={`block ${thick ? "h-2.5" : "h-1.5"} rounded-[2px] bg-leaf-3 overflow-hidden`}>
      <span class={`block h-full ${pct > 0.5 ? "bg-ok" : pct > 0.25 ? "bg-warn" : "bg-bad"}`} style={{ width: `${pct * 100}%` }} />
    </span>
  );
}

/** The party as a GM-screen reference table: one ruled row per PC; tap a row for HP keys and the sheet. */
function Roster({ party, onOpen }) {
  const passLabels = [...new Set(party.flatMap((p) => (p.passives ?? []).map((x) => x.label)))].slice(0, 3);
  const cols = `minmax(14rem,2fr) minmax(9rem,1.2fr) 4rem ${passLabels.map(() => "4.5rem").join(" ")} 4rem minmax(8rem,1.4fr)`;
  return (<>
    {/* Below the width the table needs (phones, small tablets, a phone on its side): one card per PC,
        every number visible without scrolling sideways. */}
    <div class="ruled lg:hidden">
      {party.map((p) => <RosterCard key={p.id} p={p} passLabels={passLabels} onOpen={() => onOpen(p.id)} />)}
    </div>
    <div class="overflow-x-auto max-lg:hidden">
      <div class="min-w-[52rem]">
        <div class="grid items-center gap-x-3 px-3 py-1.5 border-b border-rule bg-leaf-2 cap text-sm text-ink-2" style={{ gridTemplateColumns: cols }}>
          <span>Character</span><span>Hit points</span><span class="text-center">AC</span>
          {passLabels.map((l) => <span key={l} class="text-center" title={`Passive ${l}`}>{l}</span>)}
          <span class="text-center">DC</span><span>Status</span>
        </div>
        <div class="ruled">
          {party.map((p) => <RosterRow key={p.id} p={p} cols={cols} passLabels={passLabels} onOpen={() => onOpen(p.id)} />)}
        </div>
      </div>
    </div>
  </>);
}

/** Conditions worth a tag (a Down PC isn't also "Bloodied": the HP already says Down). */
function statusTags(p) {
  const down = p.hp && p.hp[0] <= 0;
  return [
    p.concentrating && { k: "conc", label: "Concentrating", c: "border-magic text-magic" },
    p.exhaustion > 0 && { k: "exh", label: `Exhaustion ${p.exhaustion}`, c: "border-warn text-warn" },
    ...p.conditions.filter((c) => !/concentrat/i.test(c) && !(down && /^bloodied$/i.test(c))).map((c) => ({ k: c, label: c, c: "border-ox bg-ox-soft" })),
  ].filter(Boolean);
}

function RosterCard({ p, passLabels, onOpen }) {
  const down = p.hp && p.hp[0] <= 0;
  const status = statusTags(p);
  const cells = [["AC", p.ac], ...passLabels.map((l) => [l, p.passives?.find((x) => x.label === l)?.value]), ["DC", p.dc]];
  return (
    <button type="button" onClick={onOpen} class={`press w-full text-left px-3 py-2.5 ${down ? "bg-bad-soft" : ""}`}>
      <span class="flex items-center gap-3">
        <span class="relative shrink-0">
          <Img src={p.img} size={44} class="w-11 h-11 rounded" name={p.name} />
          <span class={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-leaf ${p.online ? "bg-ok" : "bg-rule-strong"}`} />
        </span>
        <span class="flex-1 min-w-0">
          <span class="flex items-center gap-1.5 font-semibold"><span class="truncate">{p.name}</span>{p.inspiration && <Star size={15} class="text-brass-text shrink-0" fill="currentColor" aria-label="Inspiration" />}</span>
          <span class="block text-sm text-ink-2 truncate">{[p.player, p.subtitle].filter(Boolean).join(" · ")}{p.online ? "" : " · offline"}</span>
        </span>
        {p.hp && <span class="text-right shrink-0"><span class={`num text-2xl leading-none ${down ? "text-bad" : ""}`}>{down ? "Down" : p.hp[0]}</span><span class="text-sm text-ink-2"> / {p.hp[1]}{p.hp[2] ? <span class="text-info"> +{p.hp[2]}</span> : null}</span></span>}
      </span>
      {p.hp && <span class="block mt-1.5"><HpBar hp={p.hp} /></span>}
      <span class="grid mt-2 border border-rule rounded-[3px] divide-x divide-rule" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0,1fr))` }}>
        {cells.map(([l, v]) => (
          <span key={l} class="text-center py-1">
            <span class="block cap text-xs text-ink-2">{l}</span>
            <span class="num text-xl leading-tight">{v ?? "—"}</span>
          </span>
        ))}
      </span>
      {status.length > 0 && <span class="flex flex-wrap gap-1 mt-2">{status.map((x) => <span key={x.k} class={`text-sm font-semibold border rounded-[3px] px-1.5 ${x.c}`}>{x.label}</span>)}</span>}
    </button>
  );
}

function RosterRow({ p, cols, passLabels, onOpen }) {
  const down = p.hp && p.hp[0] <= 0;
  const status = statusTags(p);
  return (
    <button type="button" onClick={onOpen} class={`press w-full grid items-center gap-x-3 px-3 py-2 min-h-16 text-left ${down ? "bg-bad-soft" : ""}`} style={{ gridTemplateColumns: cols }}>
      <span class="flex items-center gap-3 min-w-0">
        <span class="relative shrink-0">
          <Img name={p.name} src={p.img} size={44} class="w-11 h-11 rounded" />
          <span title={p.online ? "Player online" : "Player offline"} class={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-leaf ${p.online ? "bg-ok" : "bg-rule-strong"}`} />
        </span>
        <span class="min-w-0">
          <span class="flex items-center gap-1.5 font-semibold text-lg"><span class="truncate">{p.name}</span>{p.inspiration && <Star size={15} class="text-brass-text shrink-0" fill="currentColor" aria-label="Inspiration" />}</span>
          <span class="block text-sm text-ink-2 truncate">{[p.player, p.subtitle].filter(Boolean).join(" · ")}{p.online ? "" : " · offline"}</span>
        </span>
      </span>
      <span>
        {p.hp ? <>
          <span class="flex items-baseline gap-1"><span class={`num text-2xl leading-none ${down ? "text-bad" : ""}`}>{down ? "Down" : p.hp[0]}</span><span class="text-sm text-ink-2">/ {p.hp[1]}{p.hp[2] ? <span class="text-info"> +{p.hp[2]}</span> : null}</span></span>
          <span class="block mt-1"><HpBar hp={p.hp} /></span>
        </> : <span class="text-ink-3">—</span>}
      </span>
      <span class="num text-2xl text-center">{p.ac ?? "—"}</span>
      {passLabels.map((l) => <span key={l} class="num text-xl text-center">{p.passives?.find((x) => x.label === l)?.value ?? "—"}</span>)}
      <span class="num text-xl text-center">{p.dc ?? "—"}</span>
      <span class="flex flex-wrap gap-1">
        {status.length ? status.map((x) => <span key={x.k} class={`text-sm font-semibold border rounded-[3px] px-1.5 ${x.c}`}>{x.label}</span>) : <span class="text-ink-3 text-sm">—</span>}
      </span>
    </button>
  );
}

function PcDrawer({ p, onClose }) {
  const [amount, setAmount] = useState("");
  const [sb, setSb] = useState(null);
  if (!p) return null;
  const target = p.tokenId ? { tokenId: p.tokenId } : { actorId: p.id };
  const hp = (sign, n = Number(amount)) => {
    if (!n) return;
    act("actor.hp", { ...target, delta: sign * Math.abs(n) }).then((d) => {
      if (d) toastWithUndo(`${p.name} ${sign < 0 ? "−" : "+"}${Math.abs(n)} HP${d.value != null && d.max != null ? ` → ${d.value}/${d.max}` : ""}`, "actor.hp", d);
    });
  };
  const typed = Number(amount) || 0; // kept after applying, so Damage then Heal of the same amount works
  const loadSb = async () => {
    setSb({ loading: true });
    try { setSb(await request("actor.statblock", target)); } catch (e) { toast(e.message, "error"); setSb(null); }
  };
  return (
    <Drawer open onClose={() => { setSb(null); onClose(); }} title={p.name} wide={!!sb}>
      {sb ? (sb.loading ? <Empty>Loading…</Empty> : <><Btn size="sm" class="mb-3" onClick={() => setSb(null)}><ArrowLeft size={16} aria-hidden="true" />Back</Btn><Statblock sb={sb} tokenId={p.tokenId} /></>) : (
        <div class="flex flex-col gap-4">
          <div class="flex items-center gap-3">
            <Img name={p.name} src={p.img} size={80} class="w-20 h-20 rounded" />
            <div class="flex-1 min-w-0">
              <div class="text-ink-2">{p.subtitle}</div>
              {p.hp && <div class="num text-4xl leading-tight">{p.hp[0]} <span class="text-ink-2 text-2xl">/ {p.hp[1]}</span>{p.hp[2] ? <span class="text-info text-2xl"> +{p.hp[2]}</span> : null}</div>}
              <HpBar hp={p.hp} thick />
            </div>
          </div>
          {p.hp && (
            <div class="flex flex-col gap-2">
              <div class="flex items-center gap-2">
                <Btn tone="red" size="lg" class="flex-1" disabled={!typed} aria-label={`Damage ${p.name}`} onClick={() => hp(-1)}><Minus size={20} aria-hidden="true" />Damage</Btn>
                <input class="inp !w-24 text-center num !text-2xl !min-h-14" inputMode="numeric" placeholder="0" aria-label="HP amount" value={amount}
                  onInput={(e) => setAmount(e.currentTarget.value.replace(/[^\d]/g, ""))} />
                <Btn tone="emerald" size="lg" class="flex-1" disabled={!typed} aria-label={`Heal ${p.name}`} onClick={() => hp(1)}><Plus size={20} aria-hidden="true" />Heal</Btn>
              </div>
              <div class="grid grid-cols-6 gap-2">
                {[1, 5, 10].map((n) => <Btn key={`d${n}`} class="num !text-lg" onClick={() => hp(-1, n)}>−{n}</Btn>)}
                {[1, 5, 10].map((n) => <Btn key={`h${n}`} class="num !text-lg" onClick={() => hp(1, n)}>+{n}</Btn>)}
              </div>
            </div>
          )}
          <div class="flex flex-wrap gap-2">
            {p.tokenId && <Btn onClick={() => act("token.control", { tokenId: p.tokenId, pan: true }, { success: `Selected ${p.name}` })}><LocateFixed size={18} aria-hidden="true" />Select & pan</Btn>}
            <Btn onClick={loadSb}><ScrollText size={18} aria-hidden="true" />Character sheet</Btn>
          </div>
          {!p.tokenId && <div class="text-sm text-ink-2">Not on the scene you're viewing. HP changes still apply to the character.</div>}
        </div>
      )}
    </Drawer>
  );
}

const WHO_ROLLS = [{ value: "gm", label: "I roll" }, { value: "players", label: "Players roll" }];

function GroupRoll() {
  const s = state.value;
  const list = CHECKS[s.system?.id] ?? CHECKS.dnd5e;
  const who = useWhoSees("ftd.partyRollMode");
  const mode = who.mode;
  // Who rolls: the GM for everyone (secret rolls possible), or each player with their own dice. Per device.
  const [rollers, setRollersState] = useState(() => (localStorage.getItem("ftd.partyRollWho") === "players" ? "players" : "gm"));
  const setRollers = (v) => { setRollersState(v); localStorage.setItem("ftd.partyRollWho", v); };
  const [dc, setDc] = useState("");
  const [busy, setBusy] = useState(false);
  const res = partyRoll.value;
  const roll = async ([label, kind, key]) => {
    if (busy) return;
    setBusy(true);
    try {
      if (rollers === "players") {
        const data = await act("party.request", { kind, key, label });
        if (!data) return;
        // The "party.rollStarted" event may already have shown it (and answers may have come in): keep those.
        if (partyRoll.value?.requestId !== data.requestId) partyRoll.value = { label, kind, key, requestId: data.requestId, results: sortRows(data.results), at: new Date() };
        const asked = data.results.filter((r) => r.waiting).length;
        toast(asked ? `Asked ${asked} ${asked === 1 ? "player" : "players"} to roll ${label}` : "No players are online to ask", asked ? "ok" : "info", 2600);
      } else {
        const data = await act("party.roll", { kind, key, label, rollMode: mode, mode: rollPrefs.value.mode });
        if (data) partyRoll.value = { label, kind, key, results: data.results, at: new Date() };
      }
    } finally { setBusy(false); }
  };
  // A character with no player online: the GM rolls for them (secretly, as Blind).
  const rollFor = async (row) => {
    // Still waiting on the player: take the roll back from them first (their prompt closes).
    if (row.waiting && res.requestId) request("party.requestCancel", { requestId: res.requestId, actorId: row.actorId }).catch(() => { /* the roll below still happens */ });
    const data = await act("party.roll", { actorIds: [row.actorId], kind: res.kind, key: res.key, rollMode: "blind", mode: rollPrefs.value.mode });
    const r = data?.results?.[0];
    if (!r || partyRoll.value !== res) return;
    partyRoll.value = { ...res, results: sortRows(res.results.map((x) => (x.actorId === row.actorId ? { actorId: x.actorId, name: x.name, total: r.total, error: r.error ?? null, byGm: true } : x))) };
  };
  const dcN = Number(dc) || null;
  const waiting = stillWaiting(res);
  return (
    <Section title="Party roll">
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <Segmented label="Who rolls" value={rollers} onChange={setRollers} options={WHO_ROLLS} />
      </div>
      {rollers === "gm" && <WhoSees w={who} class="mb-2" />}
      <p class="text-ink-2 mb-3">{rollers === "players"
        ? "Each player gets a prompt in Foundry and rolls their own dice. Results show up here as they come in."
        : "Rolls for every PC at once and lists the results here. Pick Blind for a secret roll: players see nothing. Uses Adv./Disadv. from the band."}</p>
      {res && (
        <div class="leaf mb-3 overflow-hidden" role="status" aria-live="polite">
          <div class="bar !bg-ox !text-ox-ink">
            <span class="flex-1">{res.label}{res.requestId ? <span class="normal-case tracking-normal font-sans text-sm font-semibold opacity-90"> · {waiting ? `waiting for ${waiting}` : "players asked"}</span> : null}</span>
            <label class="flex items-center gap-2 normal-case tracking-normal font-sans text-sm font-semibold">vs DC
              <input class="inp !w-16 !py-0 text-center num !text-lg" inputMode="numeric" placeholder="—" aria-label="DC" value={dc} onInput={(e) => setDc(e.currentTarget.value.replace(/\D/g, ""))} />
            </label>
          </div>
          <div class="ruled">
            {res.results.map((r) => {
              const pass = dcN && r.total != null ? r.total >= dcN : null;
              return (
                <div key={r.actorId} class="flex items-center gap-3 px-3 min-h-[3.25rem]">
                  <span class="flex-1 min-w-0 truncate font-semibold">{r.name}{r.byGm ? <span class="font-normal text-sm text-ink-2"> · you rolled</span> : null}</span>
                  {r.total != null ? <>
                    {pass != null && <span class={`cap text-sm rounded-[3px] px-1.5 ${pass ? "bg-ok-fill text-white" : "bg-leaf-3 text-ink-2"}`}>{pass ? "Pass" : "Fail"}</span>}
                    <span class="num text-2xl w-10 text-right">{r.total}</span>
                  </> : r.down ? <span class="text-sm text-ink-2">Down: can't roll</span>
                    : r.waiting ? <span class="flex items-center gap-2 shrink-0"><span class="text-sm text-ink-2"><span class="sm:hidden">Waiting…</span><span class="max-sm:hidden truncate inline-block max-w-48 align-bottom">Waiting for {r.player ?? "the player"}…</span></span><Btn size="sm" class="whitespace-nowrap" onClick={() => rollFor(r)}>Roll for them</Btn></span>
                    : r.offline ? <span class="flex items-center gap-2 shrink-0"><span class="text-sm text-ink-2"><span class="sm:hidden">Offline</span><span class="max-sm:hidden">No player online</span></span><Btn size="sm" class="whitespace-nowrap" onClick={() => rollFor(r)}>Roll for them</Btn></span>
                    : r.declined ? <span class="flex items-center gap-2 shrink-0"><span class="text-sm text-ink-2">Not rolled</span><Btn size="sm" class="whitespace-nowrap" onClick={() => rollFor(r)}>Roll for them</Btn></span>
                    : <span class="text-sm text-bad truncate max-w-48">{r.error ?? "?"}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div class="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
        {list.map((c) => (
          <button type="button" key={c[2] + c[1]} disabled={busy || !s.party.length} onClick={() => roll(c)}
            class="press rounded border border-rule-strong bg-leaf-2 min-h-12 px-2 [overflow-wrap:anywhere] font-semibold disabled:opacity-40">{c[0]}</button>
        ))}
      </div>
    </Section>
  );
}

function Tables() {
  const tables = state.value.gm?.tables ?? [];
  const [q, setQ] = useState("");
  const [last, setLast] = useState(null);
  const who = useWhoSees("ftd.tableRollMode");
  const mode = who.mode;
  const shown = useMemo(() => tables.filter((t) => !q || `${t.name} ${t.folder ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40), [tables, q]);
  const roll = async (t) => {
    const data = await act("table.roll", { tableId: t.id, rollMode: mode });
    if (data) setLast(data);
  };
  return (
    <Section title="Roll tables" note={tables.length ? `${tables.length}` : null} pad={false}>
      <WhoSees w={who} class="p-3 border-b border-rule bg-leaf-2" />
      {last && (
        <div class="m-3 rounded border border-brass bg-brass-soft p-3" role="status">
          <div class="cap text-sm text-brass-text">{last.table}{last.total != null ? ` · rolled ${last.total}` : ""}</div>
          {last.results.map((r, i) => <div key={i} class="font-semibold text-[17px]">{r}</div>)}
        </div>
      )}
      {!tables.length ? <Empty icon={Dices}>This world has no roll tables yet.</Empty> : (
        <>
          <div class="p-3 border-b border-rule"><input class="inp" type="search" placeholder="Search tables" aria-label="Search tables" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></div>
          <div class="ruled max-h-96 overflow-y-auto">
            {shown.map((t) => (
              <button type="button" key={t.id} onClick={() => roll(t)}
                class="press w-full flex items-center gap-3 px-3 min-h-12 text-left">
                <Img name={t.name} src={t.img} size={28} class="w-7 h-7 rounded shrink-0" />
                <span class="flex-1 truncate font-semibold">{t.name}</span>
                {t.folder && <span class="text-sm text-ink-3 truncate max-w-32">{t.folder}</span>}
                <Dices size={18} class="text-ink-3" aria-hidden="true" />
              </button>
            ))}
            {!shown.length && <Empty>No table matches “{q}”.</Empty>}
          </div>
        </>
      )}
    </Section>
  );
}
