// Party = the GM screen: every PC at a glance, secret group rolls, roll tables, pause.
import { useMemo, useState } from "preact/hooks";
import { state, act, rollPrefs, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Drawer, Empty, Section, Segmented, Img } from "../components/ui.jsx";
import { Statblock } from "./TokenView.jsx";
import { actNow } from "../lib/optimistic.js";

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
    <div class="p-3 max-w-6xl mx-auto">
      <div class="flex flex-wrap items-center gap-3 mb-4">
        <PauseKey />
        {s.capabilities?.breaktime && <BreakKey />}
        <div class="flex-1 min-w-40">
          <div class="font-semibold">Party · {s.party.length}</div>
          <div class="text-xs text-slate-400">{online} player{online === 1 ? "" : "s"} online</div>
        </div>
      </div>

      {!s.party.length ? <Empty>No player characters found. Assign characters to players in Foundry (User Configuration).</Empty> : (
        <div class="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 mb-6">
          {s.party.map((p) => <PcCard key={p.id} p={p} onOpen={() => setFocus(p.id)} />)}
        </div>
      )}

      <div class="grid gap-6 lg:grid-cols-2">
        <GroupRoll />
        <Tables />
        {s.capabilities?.tokenbar && <AwardXp />}
      </div>

      <PcDrawer p={s.party.find((x) => x.id === focus)} onClose={() => setFocus(null)} />
    </div>
  );
}

function PauseKey() {
  const paused = state.value.gm?.paused;
  return (
    <button type="button" onClick={() => actNow("game.pause", { paused: "toggle" })}
      class={`press rounded-2xl border-2 px-5 min-h-14 font-bold text-lg ${paused ? "bg-amber-500 text-black border-amber-300 shadow-[0_0_18px_rgba(251,191,36,.45)]" : "bg-slate-800 border-slate-600"}`}>
      {paused ? "⏸ Paused, tap to resume" : "⏸ Pause game"}
    </button>
  );
}

function BreakKey() {
  const on = state.value.gm?.onBreak;
  return (
    <button type="button" onClick={() => act(on ? "break.end" : "break.start", {}, { success: on ? "Break over" : "Break called" })}
      class={`press rounded-2xl border-2 px-5 min-h-14 font-bold text-lg ${on ? "bg-teal-500 text-black border-teal-300 shadow-[0_0_18px_rgba(45,212,191,.45)]" : "bg-slate-800 border-slate-600"}`}>
      {on ? "☕ On break, tap to end" : "☕ Call a break"}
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
    <Section title="Award XP (Monk's TokenBar)">
      <div class="text-xs text-slate-500 mb-2">Goes to the party tokens on the viewed scene. TokenBar divides it per its settings.</div>
      <div class="flex flex-wrap gap-2 mb-2">
        {[50, 100, 200, 450, 700, 1100].map((v) => <Btn key={v} size="sm" active={n === v} onClick={() => setXp(String(v))}>{v}</Btn>)}
      </div>
      <div class="flex flex-wrap gap-2">
        <input class="inp !w-28 text-center" inputMode="numeric" placeholder="XP" value={xp} onInput={(e) => setXp(e.currentTarget.value.replace(/\D/g, ""))} />
        <input class="inp flex-1 min-w-40" placeholder="Reason (optional)" value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
        <Btn tone="emerald" disabled={n <= 0} onClick={give}>⭐ Award</Btn>
      </div>
    </Section>
  );
}

export function HpBar({ hp, thick }) {
  if (!hp?.[1]) return null;
  const pct = Math.max(0, Math.min(1, hp[0] / hp[1]));
  return (
    <span class={`block ${thick ? "h-2.5" : "h-1.5"} rounded-full bg-slate-800 overflow-hidden`}>
      <span class="block h-full rounded-full" style={{ width: `${pct * 100}%`, background: `hsl(${Math.round(pct * 120)} 75% 45%)` }} />
    </span>
  );
}

function Chip({ label, value, tone }) {
  return (
    <span class={`inline-flex items-baseline gap-1 rounded-md px-1.5 py-0.5 text-xs border ${tone ?? "border-slate-700 bg-slate-900"}`}>
      <span class="text-slate-400">{label}</span><b class="tabular-nums">{value}</b>
    </span>
  );
}

function PcCard({ p, onOpen }) {
  const down = p.hp && p.hp[0] <= 0;
  return (
    <button type="button" onClick={onOpen}
      class={`press text-left rounded-2xl border bg-[#0f131a] p-3 flex gap-3 ${down ? "border-red-600" : "border-slate-800"}`}>
      <div class="relative shrink-0">
        <Img src={p.img} size={64} class="w-16 h-16 rounded-xl" />
        <span title={p.online ? "Online" : "Offline"} class={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-[#0f131a] ${p.online ? "bg-emerald-500" : "bg-slate-600"}`} />
      </div>
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2">
          <span class="font-semibold truncate flex-1">{p.name}</span>
          {p.inspiration && <span title="Inspiration" class="text-amber-300">★</span>}
          {p.ac != null && <Chip label="AC" value={p.ac} />}
        </div>
        <div class="text-xs text-slate-400 truncate">{[p.player, p.subtitle].filter(Boolean).join(" · ")}</div>
        {p.hp && (
          <div class="mt-1.5">
            <div class="flex justify-between text-xs mb-0.5">
              <span class={down ? "text-red-400 font-bold" : "text-slate-300"}>{down ? "DOWN" : "HP"}</span>
              <span class="tabular-nums">{p.hp[0]}/{p.hp[1]}{p.hp[2] ? ` +${p.hp[2]}` : ""}</span>
            </div>
            <HpBar hp={p.hp} thick />
          </div>
        )}
        <div class="flex flex-wrap gap-1 mt-2">
          {p.passives?.map((x) => <Chip key={x.label} label={x.label} value={x.value} />)}
          {p.dc != null && <Chip label="DC" value={p.dc} />}
          {p.speed != null && <Chip label="Spd" value={p.speed} />}
          {p.concentrating && <Chip label="◎" value="Conc." tone="border-violet-600 bg-violet-950" />}
          {p.exhaustion > 0 && <Chip label="Exh" value={p.exhaustion} tone="border-amber-600 bg-amber-950" />}
          {p.conditions.filter((c) => !/concentrat/i.test(c)).map((c) => <Chip key={c} label="" value={c} tone="border-red-700 bg-red-950" />)}
        </div>
      </div>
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
    setAmount("");
  };
  const loadSb = async () => {
    setSb({ loading: true });
    try { setSb(await request("actor.statblock", target)); } catch (e) { toast(e.message, "error"); setSb(null); }
  };
  return (
    <Drawer open onClose={() => { setSb(null); onClose(); }} title={p.name} wide={!!sb}>
      {sb ? (sb.loading ? <Empty>Loading…</Empty> : <><Btn size="sm" class="mb-3" onClick={() => setSb(null)}>← Back</Btn><Statblock sb={sb} tokenId={p.tokenId} /></>) : (
        <div class="flex flex-col gap-4">
          <div class="flex items-center gap-3">
            <Img src={p.img} size={80} class="w-20 h-20 rounded-xl" />
            <div class="flex-1 min-w-0">
              <div class="text-sm text-slate-400">{p.subtitle}</div>
              {p.hp && <div class="text-2xl font-bold tabular-nums">{p.hp[0]} / {p.hp[1]}{p.hp[2] ? <span class="text-sky-300 text-lg"> +{p.hp[2]}</span> : null}</div>}
              <HpBar hp={p.hp} thick />
            </div>
          </div>
          {p.hp && (
            <div class="flex flex-col gap-2">
              <div class="flex items-center gap-2">
                <Btn tone="red" class="flex-1 min-h-14" onClick={() => hp(-1)}>− Damage</Btn>
                <input class="inp !w-24 text-center text-xl min-h-14" inputMode="numeric" placeholder="0" value={amount}
                  onInput={(e) => setAmount(e.currentTarget.value.replace(/[^\d]/g, ""))} />
                <Btn tone="emerald" class="flex-1 min-h-14" onClick={() => hp(1)}>+ Heal</Btn>
              </div>
              <div class="grid grid-cols-6 gap-2">
                {[1, 5, 10].map((n) => <Btn key={`d${n}`} tone="red" onClick={() => hp(-1, n)}>−{n}</Btn>)}
                {[1, 5, 10].map((n) => <Btn key={`h${n}`} tone="emerald" onClick={() => hp(1, n)}>+{n}</Btn>)}
              </div>
            </div>
          )}
          <div class="flex flex-wrap gap-2">
            {p.tokenId && <Btn tone="sky" onClick={() => act("token.control", { tokenId: p.tokenId, pan: true }, { success: `Selected ${p.name}` })}>⌖ Select & pan</Btn>}
            <Btn onClick={loadSb}>📜 Character sheet</Btn>
          </div>
          {!p.tokenId && <div class="text-xs text-slate-500">Not on the scene you're viewing. HP changes still apply to the character.</div>}
        </div>
      )}
    </Drawer>
  );
}

function GroupRoll() {
  const s = state.value;
  const list = CHECKS[s.system?.id] ?? CHECKS.dnd5e;
  const [mode, setMode] = useState("blind");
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
    <Section title="Secret party roll" right={
      <Segmented value={mode} onChange={setMode} options={[
        { value: "blind", label: "Blind", activeClass: "bg-violet-600 text-white" }, { value: "gm", label: "GM" }, { value: "public", label: "Public" },
      ]} />}>
      <div class="text-xs text-slate-500 mb-2">Rolls for every PC at once. Results show here; with Blind, players see nothing. Uses the Adv/Dis setting in the header.</div>
      <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {list.map((c) => (
          <button type="button" key={c[2] + c[1]} disabled={busy || !s.party.length} onClick={() => roll(c)}
            class="press rounded-xl border border-slate-600 bg-slate-800 min-h-12 px-2 text-sm font-medium disabled:opacity-40">{c[0]}</button>
        ))}
      </div>
      {res && (
        <div class="mt-3 rounded-xl border border-slate-700 bg-[#0f131a] p-3">
          <div class="flex items-center gap-2 mb-2">
            <b class="flex-1">{res.label}</b>
            <span class="text-xs text-slate-400">vs DC</span>
            <input class="inp !w-16 text-center" inputMode="numeric" placeholder="—" value={dc} onInput={(e) => setDc(e.currentTarget.value.replace(/\D/g, ""))} />
          </div>
          {res.results.map((r) => {
            const pass = dcN && r.total != null ? r.total >= dcN : null;
            return (
              <div key={r.actorId} class="flex items-center gap-2 py-1 border-t border-slate-800 first:border-0">
                <span class="flex-1 truncate">{r.name}</span>
                {r.error ? <span class="text-xs text-red-400 truncate max-w-48">{r.error}</span>
                  : <b class={`tabular-nums text-lg ${pass === true ? "text-emerald-400" : pass === false ? "text-red-400" : ""}`}>{r.total ?? "?"}</b>}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function Tables() {
  const tables = state.value.gm?.tables ?? [];
  const [q, setQ] = useState("");
  const [last, setLast] = useState(null);
  const [mode, setMode] = useState("gm");
  const shown = useMemo(() => tables.filter((t) => !q || `${t.name} ${t.folder ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40), [tables, q]);
  const roll = async (t) => {
    const data = await act("table.roll", { tableId: t.id, rollMode: mode });
    if (data) setLast(data);
  };
  return (
    <Section title={`Roll tables · ${tables.length}`} right={
      <Segmented value={mode} onChange={setMode} options={[{ value: "gm", label: "GM" }, { value: "public", label: "Public" }]} />}>
      {last && (
        <div class="mb-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
          <div class="text-xs text-amber-300">{last.table}{last.total != null ? ` · rolled ${last.total}` : ""}</div>
          {last.results.map((r, i) => <div key={i} class="font-semibold">{r}</div>)}
        </div>
      )}
      {!tables.length ? <Empty>No roll tables in this world.</Empty> : (
        <>
          <input class="inp w-full mb-2" placeholder="Search tables…" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
          <div class="flex flex-col gap-1.5">
            {shown.map((t) => (
              <button type="button" key={t.id} onClick={() => roll(t)}
                class="press flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-2 min-h-11 text-left">
                <Img src={t.img} size={28} class="w-7 h-7 rounded shrink-0" />
                <span class="flex-1 truncate text-sm">{t.name}</span>
                {t.folder && <span class="text-[11px] text-slate-500 truncate max-w-32">{t.folder}</span>}
                <span class="text-slate-400">🎲</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Section>
  );
}
