import { useState } from "preact/hooks";
import { state, act, consumeRollPrefs, journalTarget, setTab, toast } from "../store.js";
import { Btn, Drawer, Empty, Section, Img, FoundryHtml } from "../components/ui.jsx";
import { request } from "../net/socket.js";

const fmt = (n) => (n == null ? "—" : n >= 0 ? `+${n}` : `${n}`);

export function TokenView() {
  const s = state.value;
  const [focusId, setFocusId] = useState(null);
  const t = s.selected.find((x) => x.tokenId === focusId) ?? s.selected[0];
  return (
    <div class="p-3 grid gap-4 lg:grid-cols-[1fr_320px]">
      <div class="min-w-0">
        {s.selected.length > 1 && (
          <div class="flex gap-2 mb-3 overflow-x-auto">
            {s.selected.map((x) => (
              <button type="button" key={x.tokenId} onClick={() => setFocusId(x.tokenId)}
                class={`press flex items-center gap-2 shrink-0 rounded-xl pr-3 border ${x.tokenId === t?.tokenId ? "border-amber-400 bg-slate-800" : "border-slate-700"}`}>
                <Img src={x.img} class="w-10 h-10 rounded-l-xl" /> <span class="text-sm">{x.name}</span>
              </button>
            ))}
          </div>
        )}
        {t ? <TokenPanel t={t} /> : <Empty>Select a token in Foundry (as GM) and it shows up here.</Empty>}
      </div>
      <CombatPanel />
    </div>
  );
}

function TokenPanel({ t }) {
  const [statblock, setStatblock] = useState(null);
  const [skillFilter, setSkillFilter] = useState("");
  const roll = (kind, key, label) => act("roll.check", { tokenId: t.tokenId, kind, key, ...consumeRollPrefs() }, { success: `${t.name}: ${label}` });
  const attack = (a, part) => act("roll.attack", { tokenId: t.tokenId, attackId: a.id, part, ...consumeRollPrefs() }, { success: `${a.label} — ${part}` });
  const hpPct = t.hp?.max ? Math.max(0, Math.min(100, (t.hp.value / t.hp.max) * 100)) : 0;
  const hpTone = hpPct > 50 ? "bg-emerald-500" : hpPct > 25 ? "bg-amber-500" : "bg-red-500";

  async function openStatblock() {
    setStatblock({ loading: true, name: t.name });
    try { setStatblock(await request("actor.statblock", { tokenId: t.tokenId })); }
    catch (e) { toast(e.message, "error"); setStatblock(null); }
  }

  const skills = (t.checks?.skills ?? []).filter((k) => !skillFilter || k.label.toLowerCase().includes(skillFilter.toLowerCase()));

  return (
    <div>
      <div class="flex gap-4 items-start mb-4">
        <Img src={t.img} class="w-28 h-28 rounded-2xl border-2 border-slate-600 shrink-0" />
        <div class="flex-1 min-w-0">
          <div class="flex items-baseline gap-2 flex-wrap">
            <h2 class="text-2xl font-bold truncate">{t.name}</h2>
            {t.subtitle && <span class="text-slate-400 text-sm">{t.subtitle}</span>}
            {t.hidden && <span class="text-xs bg-violet-800 rounded px-1.5">hidden</span>}
          </div>
          {t.hp && (
            <div class="mt-2">
              <div class="flex justify-between text-sm mb-1">
                <span>HP <b class="text-lg">{t.hp.value}</b> / {t.hp.max}{t.hp.temp ? <span class="text-sky-300"> (+{t.hp.temp} temp)</span> : null}</span>
              </div>
              <div class="h-3 rounded-full bg-slate-800 overflow-hidden"><div class={`h-full ${hpTone}`} style={{ width: `${hpPct}%` }} /></div>
            </div>
          )}
          <div class="flex flex-wrap gap-2 mt-3">
            {t.ac != null && <Stat label="AC" value={t.ac} />}
            {(t.defenses ?? []).map((d) => <Stat key={d.label} label={d.label} value={d.value} />)}
            {(t.resources ?? []).map((r) => <Stat key={r.label} label={r.label} value={r.max ? `${r.value}/${r.max}` : r.value} />)}
          </div>
        </div>
      </div>

      {t.conditions?.length > 0 && (
        <div class="flex flex-wrap gap-2 mb-4">
          {t.conditions.map((c) => <span key={c.id ?? c.label} class="text-xs bg-red-900/60 border border-red-700 rounded-full px-2 py-1">{c.label}</span>)}
        </div>
      )}

      <div class="flex flex-wrap gap-2 mb-5">
        <Btn tone="amber" onClick={openStatblock}>📜 Statblock</Btn>
        <Btn onClick={() => act("token.pan", { tokenId: t.tokenId })}>🎯 Pan to</Btn>
        <HpAdjust t={t} />
      </div>

      {t.checks?.saves?.length > 0 && (
        <Section title="Saving throws">
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {t.checks.saves.map((c) => <RollBtn key={c.key} c={c} onClick={() => roll("save", c.key, `${c.label} save`)} />)}
          </div>
        </Section>
      )}
      {t.checks?.abilities?.length > 0 && (
        <Section title="Ability checks">
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {t.checks.abilities.map((c) => <RollBtn key={c.key} c={c} onClick={() => roll("ability", c.key, `${c.label} check`)} />)}
          </div>
        </Section>
      )}
      {t.checks?.other?.length > 0 && (
        <Section title="Other">
          <div class="flex flex-wrap gap-2">
            {t.checks.other.map((c) => <RollBtn key={c.kind + c.key} c={c} wide onClick={() => roll(c.kind, c.key, c.label)} />)}
          </div>
        </Section>
      )}
      {t.attacks?.length > 0 && (
        <Section title="Attacks & actions">
          <div class="grid sm:grid-cols-2 gap-2">
            {t.attacks.map((a) => (
              <div key={a.id} class="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2">
                <Img src={a.img} class="w-11 h-11 rounded-lg shrink-0" />
                <div class="flex-1 min-w-0">
                  <div class="font-semibold truncate">{a.label}</div>
                  {a.detail && <div class="text-xs text-slate-400 truncate">{a.detail}</div>}
                </div>
                {(a.parts ?? ["attack", "damage"]).map((p) => (
                  <Btn key={p} size="sm" tone={p.startsWith("attack") ? "red" : p === "use" ? "indigo" : "stone"} onClick={() => attack(a, p)}>
                    {a.partLabels?.[p] ?? { attack: "Hit", damage: "Dmg", crit: "Crit", use: "Use" }[p] ?? p}
                  </Btn>
                ))}
              </div>
            ))}
          </div>
        </Section>
      )}
      {t.checks?.skills?.length > 0 && (
        <Section title="Skills" right={<input class="inp !min-h-9 !py-1 !w-40 text-sm" placeholder="Filter" value={skillFilter} onInput={(e) => setSkillFilter(e.currentTarget.value)} />}>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {skills.map((c) => <RollBtn key={c.key} c={c} wide onClick={() => roll("skill", c.key, c.label)} />)}
          </div>
        </Section>
      )}

      <Drawer open={!!statblock} onClose={() => setStatblock(null)} title={statblock?.name} wide>
        {statblock?.loading ? <Empty>Loading…</Empty> : statblock && <Statblock sb={statblock} tokenId={t.tokenId} />}
      </Drawer>
    </div>
  );
}

function Statblock({ sb, tokenId }) {
  const onRoll = (formula, flavor) => act("roll.formula", { formula, flavor, tokenId, ...consumeRollPrefs() }, { success: formula });
  const onLink = (uuid) => {
    if (/JournalEntry/.test(uuid)) { journalTarget.value = { uuid }; setTab("journal"); }
    else act("document.open", { uuid });
  };
  return (
    <div>
      <div class="flex gap-4 mb-4 items-center">
        <Img src={sb.img} class="w-24 h-24 rounded-xl" />
        <div>
          <div class="text-xl font-bold text-amber-300">{sb.name}</div>
          {sb.subtitle && <div class="text-slate-400 italic">{sb.subtitle}</div>}
        </div>
      </div>
      {sb.stats?.length > 0 && (
        <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-4">
          {sb.stats.map((x) => (
            <div key={x.label} class="rounded-lg bg-slate-900 border border-slate-700 text-center py-1.5">
              <div class="text-[11px] uppercase text-slate-400">{x.label}</div>
              <div class="font-bold">{x.value}</div>
            </div>
          ))}
        </div>
      )}
      {(sb.sections ?? []).map((sec) => (
        <details key={sec.title} open={sec.open !== false} class="mb-3 rounded-xl border border-slate-800 bg-slate-900/50">
          <summary class="px-3 py-2.5 font-semibold text-amber-200 cursor-pointer">{sec.title}</summary>
          <div class="px-3 pb-3">
            {sec.entries
              ? sec.entries.map((e, i) => (
                  <div key={i} class="mb-3">
                    <div class="font-bold text-white font-serif">{e.name}{e.meta && <span class="font-normal text-slate-400 text-sm"> · {e.meta}</span>}</div>
                    <FoundryHtml html={e.html} onRoll={onRoll} onLink={onLink} />
                  </div>
                ))
              : <FoundryHtml html={sec.html} onRoll={onRoll} onLink={onLink} />}
          </div>
        </details>
      ))}
    </div>
  );
}

function HpAdjust({ t }) {
  const [amount, setAmount] = useState("");
  const apply = (sign) => {
    const n = Number(amount);
    if (!n) return;
    act("actor.hp", { tokenId: t.tokenId, delta: sign * Math.abs(n) }, { success: `${sign < 0 ? "−" : "+"}${Math.abs(n)} HP` });
    setAmount("");
  };
  return (
    <div class="flex items-center gap-1">
      <Btn tone="red" onClick={() => apply(-1)}>− Dmg</Btn>
      <input class="inp !w-20 text-center" inputMode="numeric" placeholder="0" value={amount} onInput={(e) => setAmount(e.currentTarget.value.replace(/[^\d]/g, ""))} />
      <Btn tone="emerald" onClick={() => apply(1)}>+ Heal</Btn>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div class="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-center min-w-14">
      <div class="text-[10px] uppercase tracking-wide text-slate-400">{label}</div>
      <div class="font-bold">{value}</div>
    </div>
  );
}

function RollBtn({ c, onClick, wide }) {
  return (
    <button type="button" onClick={onClick}
      class={`press rounded-xl border border-slate-600 bg-slate-800 min-h-14 px-3 flex ${wide ? "justify-between items-center" : "flex-col justify-center items-center"} gap-1`}>
      <span class={`${wide ? "text-sm" : "text-xs uppercase text-slate-400"} truncate`}>{c.label}</span>
      <span class="font-bold text-lg tabular-nums">{c.modLabel ?? fmt(c.mod)}</span>
    </button>
  );
}

function CombatPanel() {
  const c = state.value.combat;
  return (
    <aside class="rounded-2xl border border-slate-800 bg-[#0f131a] p-3 h-fit lg:sticky lg:top-0">
      <div class="flex items-center gap-2 mb-2">
        <h3 class="font-semibold flex-1">{c ? (c.started ? `Combat · Round ${c.round}` : "Combat (not started)") : "No combat"}</h3>
      </div>
      <div class="flex gap-2 mb-3">
        {!c?.started && <Btn size="sm" tone="red" onClick={() => act("combat.start", {})}>{c ? "Begin" : "Start"}</Btn>}
        {c?.started && <>
          <Btn size="sm" onClick={() => act("combat.prev")}>⏮</Btn>
          <Btn size="sm" tone="indigo" class="flex-1" onClick={() => act("combat.next")}>Next turn ⏭</Btn>
        </>}
        {c && <Btn size="sm" onClick={() => act("combat.rollNPC")} title="Roll NPC initiative">🎲 NPC</Btn>}
        {c && <Btn size="sm" tone="slate" onClick={() => confirm("End combat?") && act("combat.end")}>End</Btn>}
      </div>
      {c?.combatants?.length ? (
        <ol class="flex flex-col gap-1.5">
          {c.combatants.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => x.tokenId && act("token.control", { tokenId: x.tokenId, pan: true })}
                class={`press w-full flex items-center gap-2 rounded-xl p-1.5 border text-left ${x.id === c.current ? "border-amber-400 bg-amber-500/10" : "border-slate-800"} ${x.defeated ? "opacity-40 line-through" : ""}`}>
                <Img src={x.img} class="w-9 h-9 rounded-lg shrink-0" />
                <span class="flex-1 truncate text-sm">{x.name}{x.hidden ? " 👁‍🗨" : ""}</span>
                <span class="tabular-nums font-bold w-8 text-right">{x.initiative ?? "—"}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : <div class="text-sm text-slate-500">{c ? "No combatants yet." : "Start combat to add the selected tokens."}</div>}
    </aside>
  );
}
