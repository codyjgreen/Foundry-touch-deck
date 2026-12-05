// Party = the GM screen: every PC at a glance, secret group rolls, roll tables, pause.
import { useMemo, useState } from "preact/hooks";
import { state, act, rollPrefs, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Empty, Section, Segmented, Img } from "../components/ui.jsx";
import { Statblock } from "./TokenView.jsx";
import { actNow } from "../lib/optimistic.js";
import { Pause, Play, Coffee, Star, LocateFixed, ScrollText, ArrowLeft, Dices, Award, Users, Minus, Plus, CircleDot, Clock, Moon, Tent, MapPinned, Megaphone } from "lucide-preact";
import { HoldButton } from "../components/DeckButton.jsx";

const CHECKS = {
  dnd5e: [
    ["Perception", "skill", "prc"], ["Insight", "skill", "ins"], ["Investigation", "skill", "inv"], ["Stealth", "skill", "ste"],
    ["Survival", "skill", "sur"], ["Arcana", "skill", "arc"], ["History", "skill", "his"], ["Religion", "skill", "rel"],
    ["Nature", "skill", "nat"], ["Athletics", "skill", "ath"], ["Acrobatics", "skill", "acr"], ["Deception", "skill", "dec"],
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
  const online = s.party.filter((p) => p.online).length;
  return (
    <div class="p-3">
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <PauseKey />
        {s.capabilities?.breaktime && <BreakKey />}
      </div>

      <Section title="Party" note={s.party.length ? `${s.party.length} character${s.party.length === 1 ? "" : "s"} · ${online} player${online === 1 ? "" : "s"} online` : null} pad={false}>
        {!s.party.length ? (
          <Empty icon={Users} title="No player characters yet">Assign a character to each player in Foundry (Settings → Users → the player → Character) and they appear here.</Empty>
        ) : <Roster party={s.party} onOpen={setFocus} />}
      </Section>

      <div class="grid gap-3 lg:grid-cols-2 items-start">
        <div>
          <GroupRoll />
          <TimeAndRest />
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

const STEPS = [[6, "+1 round"], [60, "+1 min"], [600, "+10 min"], [3600, "+1 h"], [28800, "+8 h"]];

/** World clock (formatted by the calendar module, if any) with time steps, and party short/long rests. */
function TimeAndRest() {
  const s = state.value;
  const time = s.gm?.time;
  const [advance, setAdvance] = useState(() => localStorage.getItem("ftd.restAdvance") !== "off");
  const [res, setRes] = useState(null);
  const step = (n) => act("time.advance", { seconds: n });
  const rest = async (kind) => {
    const d = await act("party.rest", { kind, advance });
    if (!d) return;
    setRes(d);
    const bad = d.results.filter((r) => !r.ok);
    toast(bad.length ? `${kind === "long" ? "Long" : "Short"} rest: ${bad.map((r) => `${r.name} (${r.error})`).join(", ")}` : `${kind === "long" ? "Long" : "Short"} rest done for ${d.results.length} character${d.results.length === 1 ? "" : "s"}`, bad.length ? "error" : "ok", bad.length ? 5000 : 2200);
  };
  if (!time) return null;
  return (
    <Section title="Time and rest" note={time.source !== "core" ? time.source : null}>
      <div class="flex items-center gap-3 mb-3">
        <Clock size={22} class="text-ink-3 shrink-0" aria-hidden="true" />
        <span class="num text-2xl leading-tight" aria-live="polite">{time.label}</span>
      </div>
      <div class="flex flex-wrap gap-2 mb-4" role="group" aria-label="Move time on">
        {STEPS.map(([n, label]) => <Btn key={n} size="sm" onClick={() => step(n)}>{label}</Btn>)}
      </div>
      {s.gm?.canRest ? (
        <>
          <div class="flex flex-wrap items-center gap-2">
            <Btn tone="slate" onClick={() => rest("short")}><Tent size={16} aria-hidden="true" />Short rest</Btn>
            <HoldButton tone="slate" onConfirm={() => rest("long")}><Moon size={16} aria-hidden="true" />Hold: long rest</HoldButton>
            <label class="inline-flex items-center gap-2 cursor-pointer min-h-10 ml-1">
              <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={advance} onChange={(e) => { const v = e.currentTarget.checked; setAdvance(v); localStorage.setItem("ftd.restAdvance", v ? "on" : "off"); }} />
              <span class="text-sm font-semibold">Move time on (1 h / 8 h)</span>
            </label>
          </div>
          <p class="text-sm text-ink-2 mt-2">Every player character rests with no dialog. Hit dice for a short rest are left to the players.</p>
          {res && <p class="text-sm mt-2" role="status">{res.kind === "long" ? "Long" : "Short"} rest: {res.results.map((r) => `${r.name}${r.ok ? (r.hp ? ` ${r.hp[0]}/${r.hp[1]}` : "") : " (not rested)"}`).join(" · ")}</p>}
        </>
      ) : <p class="text-sm text-ink-2">Party rests aren't available for this game system.</p>}
    </Section>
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
    </Section>
  );
}

function PauseKey() {
  const paused = state.value.gm?.paused;
  return (
    <button type="button" onClick={() => actNow("game.pause", { paused: "toggle" })} aria-pressed={!!paused}
      class={`press inline-flex items-center gap-2.5 rounded border px-5 min-h-14 cap text-xl ${paused ? "bg-brass text-brass-ink border-brass" : "bg-leaf border-rule-strong"}`}>
      {paused ? <Play size={22} aria-hidden="true" /> : <Pause size={22} aria-hidden="true" />}
      {paused ? "Paused · tap to resume" : "Pause game"}
    </button>
  );
}

function BreakKey() {
  const on = state.value.gm?.onBreak;
  return (
    <button type="button" onClick={() => act(on ? "break.end" : "break.start", {}, { success: on ? "Break over" : "Break called" })} aria-pressed={!!on}
      class={`press inline-flex items-center gap-2.5 rounded border px-5 min-h-14 cap text-xl ${on ? "bg-brass text-brass-ink border-brass" : "bg-leaf border-rule-strong"}`}>
      <Coffee size={22} aria-hidden="true" />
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
      <Segmented label="Who sees it" value={w.mode} onChange={w.set} options={MODE_OPTIONS} />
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
  return (
    <div class="overflow-x-auto">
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
  );
}

function RosterRow({ p, cols, passLabels, onOpen }) {
  const down = p.hp && p.hp[0] <= 0;
  const status = [
    p.concentrating && { k: "conc", label: "Concentrating", c: "border-magic text-magic" },
    p.exhaustion > 0 && { k: "exh", label: `Exhaustion ${p.exhaustion}`, c: "border-warn text-warn" },
    // A Down PC isn't "Bloodied": the HP column already says Down.
    ...p.conditions.filter((c) => !/concentrat/i.test(c) && !(down && /^bloodied$/i.test(c))).map((c) => ({ k: c, label: c, c: "border-ox/70 bg-ox-soft" })),
  ].filter(Boolean);
  return (
    <button type="button" onClick={onOpen} class={`press w-full grid items-center gap-x-3 px-3 py-2 min-h-16 text-left ${down ? "bg-bad-soft" : ""}`} style={{ gridTemplateColumns: cols }}>
      <span class="flex items-center gap-3 min-w-0">
        <span class="relative shrink-0">
          <Img src={p.img} size={44} class="w-11 h-11 rounded" />
          <span title={p.online ? "Player online" : "Player offline"} class={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-leaf ${p.online ? "bg-ok" : "bg-rule-strong"}`} />
        </span>
        <span class="min-w-0">
          <span class="flex items-center gap-1.5 font-semibold text-[17px]"><span class="truncate">{p.name}</span>{p.inspiration && <Star size={15} class="text-brass-text shrink-0" fill="currentColor" aria-label="Inspiration" />}</span>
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
    act("actor.hp", { ...target, delta: sign * Math.abs(n) }, { success: `${p.name} ${sign < 0 ? "−" : "+"}${Math.abs(n)} HP` });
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
            <Img src={p.img} size={80} class="w-20 h-20 rounded" />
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

function GroupRoll() {
  const s = state.value;
  const list = CHECKS[s.system?.id] ?? CHECKS.dnd5e;
  const who = useWhoSees("ftd.partyRollMode");
  const mode = who.mode;
  const [dc, setDc] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const roll = async ([label, kind, key]) => {
    if (busy) return;
    setBusy(true);
    const data = await act("party.roll", { kind, key, rollMode: mode, mode: rollPrefs.value.mode });
    setBusy(false);
    if (data) setRes({ label, results: data.results, at: new Date() });
  };
  const dcN = Number(dc) || null;
  return (
    <Section title="Party roll">
      <WhoSees w={who} class="mb-2" />
      <p class="text-ink-2 mb-3">Rolls for every PC at once and lists the results here. Pick Blind for a secret roll: players see nothing. Uses Adv./Disadv. from the band.</p>
      {res && (
        <div class="leaf mb-3 overflow-hidden" role="status">
          <div class="bar !bg-ox !text-ox-ink">
            <span class="flex-1">{res.label}</span>
            <label class="flex items-center gap-2 normal-case tracking-normal font-sans text-sm font-semibold">vs DC
              <input class="inp !w-16 !min-h-9 !py-0 text-center num !text-lg" inputMode="numeric" placeholder="—" aria-label="DC" value={dc} onInput={(e) => setDc(e.currentTarget.value.replace(/\D/g, ""))} />
            </label>
          </div>
          <div class="ruled">
            {res.results.map((r) => {
              const pass = dcN && r.total != null ? r.total >= dcN : null;
              return (
                <div key={r.actorId} class="flex items-center gap-3 px-3 min-h-11">
                  <span class="flex-1 truncate font-semibold">{r.name}</span>
                  {r.error ? <span class="text-sm text-bad truncate max-w-48">{r.error}</span> : <>
                    {pass != null && <span class={`cap text-sm rounded-[3px] px-1.5 ${pass ? "bg-ok-fill text-white" : "bg-leaf-3 text-ink-2"}`}>{pass ? "Pass" : "Fail"}</span>}
                    <span class="num text-2xl w-10 text-right">{r.total ?? "?"}</span>
                  </>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div class="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
        {list.map((c) => (
          <button type="button" key={c[2] + c[1]} disabled={busy || !s.party.length} onClick={() => roll(c)}
            class="press rounded border border-rule-strong bg-leaf-2 min-h-12 px-2 font-semibold disabled:opacity-40">{c[0]}</button>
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
                <Img src={t.img} size={28} class="w-7 h-7 rounded shrink-0" />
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
