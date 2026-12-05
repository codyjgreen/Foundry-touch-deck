import { useState } from "preact/hooks";
import { state, act, consumeRollPrefs, journalTarget, setTab, toast } from "../store.js";
import { Btn, Drawer, Empty, Section, Img, FoundryHtml, useTapHold } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { request } from "../net/socket.js";
import { actNow, conditionKey } from "../lib/optimistic.js";
import { applyDamage } from "../lib/damage.js";

const fmt = (n) => (n == null ? "—" : n >= 0 ? `+${n}` : `${n}`);

export function TokenView() {
  const s = state.value;
  const [focusId, setFocusId] = useState(null);
  const t = s.selected.find((x) => x.tokenId === focusId) ?? s.selected[0];
  return (
    <div class="p-3 grid gap-4 lg:grid-cols-[1fr_320px]">
      <div class="min-w-0">
        <TargetsStrip />
        {s.selected.length > 1 && (
          <div class="flex gap-2 mb-3 overflow-x-auto">
            {s.selected.map((x) => (
              <button type="button" key={x.tokenId} onClick={() => setFocusId(x.tokenId)}
                class={`press flex items-center gap-2 shrink-0 rounded-xl pr-3 border ${x.tokenId === t?.tokenId ? "border-amber-400 bg-slate-800" : "border-slate-700"}`}>
                <Img src={x.img} size={40} class="w-10 h-10 rounded-l-xl" /> <span class="text-sm">{x.name}</span>
              </button>
            ))}
          </div>
        )}
        {t ? <TokenPanel t={t} /> : <TokenPicker />}
      </div>
      <CombatPanel />
    </div>
  );
}

const DISPO = { 1: "Friendly", 0: "Neutral", "-1": "Hostile", "-2": "Secret" };

/** Choose a token from the viewed scene when nothing is selected in Foundry. */
function TokenPicker() {
  const [q, setQ] = useState("");
  const toks = state.value.tokens ?? [];
  if (!toks.length) return <Empty>No tokens on the viewed scene.</Empty>;
  // Number duplicate names ("Skum #3") so identical minions are distinguishable.
  const seen = {};
  const total = toks.reduce((m, x) => ((m[x.name] = (m[x.name] ?? 0) + 1), m), {});
  const named = toks.map((x) => ({ ...x, label: total[x.name] > 1 ? `${x.name} #${(seen[x.name] = (seen[x.name] ?? 0) + 1)}` : x.name }));
  const filtered = named.filter((x) => !q || x.label.toLowerCase().includes(q.toLowerCase()));
  const groups = [
    ["Player characters", filtered.filter((x) => x.pc)],
    ["Hostile", filtered.filter((x) => !x.pc && x.disposition === -1)],
    ["Others", filtered.filter((x) => !x.pc && x.disposition !== -1)],
  ].filter(([, list]) => list.length);
  return (
    <div>
      <div class="flex items-center gap-3 mb-3">
        <h2 class="text-lg font-semibold flex-1">Pick a token</h2>
        <input class="inp !w-56" type="search" placeholder="Search tokens" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      <p class="text-sm text-slate-400 mb-4">Tap to select (or select on the Foundry canvas). <b>Press and hold</b> to target.</p>
      {groups.map(([title, list]) => (
        <Section key={title} title={`${title} (${list.length})`}>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {list.map((x) => (
              <PickerRow key={x.id} x={x} />
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
}

/** Tap = select the token in Foundry; press and hold = target / untarget it. */
function PickerRow({ x }) {
  const targeted = state.value.targets.some((t) => t.id === x.id);
  const { holding, handlers } = useTapHold({
    onTap: () => act("token.control", { tokenId: x.id, pan: true }),
    onHold: () => actNow("token.target", { tokenId: x.id, on: !targeted }),
  });
  return (
    <div class={`flex items-stretch rounded-xl border min-h-14 overflow-hidden ${targeted ? "border-red-500 bg-red-950/40" : "border-slate-700 bg-slate-900"}`}>
      <button type="button" {...handlers} class={`press flex-1 min-w-0 flex items-center gap-2 p-1.5 text-left select-none ${holding ? "bg-red-900/30" : ""}`}>
        <Img src={x.img} size={44} class="w-11 h-11 rounded-lg shrink-0" />
        <span class="min-w-0">
          <span class="block text-sm font-semibold truncate">{targeted ? "🎯 " : ""}{x.label}</span>
          <span class="block text-xs text-slate-500">{x.hidden ? "Hidden · " : ""}{DISPO[x.disposition] ?? ""}{x.hp ? ` · ${x.hp[0]}/${x.hp[1]}` : ""}</span>
          <HpBar hp={x.hp} />
        </span>
      </button>
      <TargetToggle tokenId={x.id} class="border-l border-slate-700" />
    </div>
  );
}

/**
 * "Who is this token attacking?" Every other token on the scene (PCs first) as a chip; tap to
 * target or untarget. Attack rolls then report hit/miss against these, and damage applies to them.
 */
function TargetPicker({ selfId }) {
  const toks = (state.value.tokens ?? []).filter((x) => x.id !== selfId);
  if (!toks.length) return null;
  const order = (x) => (x.pc ? 0 : x.disposition === -1 ? 1 : 2);
  const sorted = [...toks].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
  const targets = new Set(state.value.targets.map((x) => x.id));
  return (
    <div class="mb-4">
      <div class="text-xs uppercase tracking-wide text-slate-400 mb-1.5">🎯 Tap to target</div>
      <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {sorted.map((x) => {
          const on = targets.has(x.id);
          return (
            <button type="button" key={x.id} onClick={() => actNow("token.target", { tokenId: x.id, on: !on })}
              class={`press shrink-0 w-24 rounded-xl border p-1.5 flex flex-col items-center gap-1 ${on ? "border-red-500 bg-red-900/50 ring-2 ring-red-400" : x.pc ? "border-sky-700 bg-slate-900" : "border-slate-700 bg-slate-900"}`}>
              <span class="relative">
                <Img src={x.img} size={48} class="w-12 h-12 rounded-lg" />
                {on && <span class="absolute -top-1 -right-2 text-base">🎯</span>}
              </span>
              <span class="text-xs leading-tight truncate w-full text-center">{x.name}</span>
              <span class="w-full"><HpBar hp={x.hp} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * What the last attack/damage button produced, pinned at the bottom of the token panel:
 * attack → total and hit/miss per target, with a shortcut to roll damage; damage → apply to targets.
 */
function RollResult({ r, onDamage, onClose }) {
  const targets = state.value.targets ?? [];
  const typeText = (r.parts ?? []).map((p) => p.type).filter(Boolean).join(", ");
  const apply = (multiplier, heal = false) => applyDamage({ parts: r.parts, total: r.total, multiplier, heal });
  return (
    <div class="sticky bottom-2 z-10 mt-4 rounded-2xl border border-amber-500/60 bg-[#151a23] shadow-2xl p-3">
      <div class="flex items-start gap-3">
        <div class="flex-1 min-w-0">
          <div class="text-xs text-slate-400 truncate">{r.label} · {r.kind === "attack" ? "attack" : r.crit ? "critical damage" : "damage"}{r.formula ? ` · ${r.formula}` : ""}</div>
          <div class="flex items-baseline gap-2 flex-wrap">
            <span class={`text-3xl font-bold tabular-nums ${r.crit ? "text-amber-300" : r.fumble ? "text-slate-500" : ""}`}>{r.total}</span>
            {r.crit && <span class="text-amber-300 font-semibold">{r.kind === "attack" ? "CRIT!" : "crit"}</span>}
            {r.fumble && <span class="text-slate-400 font-semibold">Natural 1</span>}
            {typeText && <span class="text-sm text-slate-300">{typeText}</span>}
          </div>
        </div>
        <button type="button" class="press text-slate-400 w-8 h-8" onClick={onClose} title="Dismiss">✕</button>
      </div>
      {r.kind === "attack" && (
        <>
          {r.vs?.length ? (
            <div class="flex flex-wrap gap-2 mt-2">
              {r.vs.map((v) => (
                <span key={v.tokenId} class={`text-sm rounded-full px-2.5 py-1 border ${v.hit === true ? "border-emerald-500 bg-emerald-900/40" : v.hit === false ? "border-slate-600 bg-slate-800 text-slate-400" : "border-slate-600"}`}>
                  {v.name}{v.ac != null ? ` · AC ${v.ac}` : ""} · <b>{v.hit === true ? "HIT" : v.hit === false ? "MISS" : "?"}</b>
                </span>
              ))}
            </div>
          ) : <div class="text-sm text-slate-400 mt-1">No target — tap a token above to see hit or miss.</div>}
          <div class="flex gap-2 mt-3">
            <Btn tone="stone" class="flex-1" onClick={() => onDamage(r.crit ? "crit" : "damage")}>{r.crit ? "Roll crit damage" : "Roll damage"}</Btn>
            {!r.crit && <Btn size="sm" onClick={() => onDamage("crit")}>Crit</Btn>}
          </div>
        </>
      )}
      {r.kind === "damage" && (
        targets.length ? (
          <div class="mt-2">
            <div class="text-xs text-slate-400 mb-1.5">Apply to {targets.map((x) => x.name).join(", ")}</div>
            <div class="grid grid-cols-4 gap-2">
              <Btn tone="red" onClick={() => apply(1)}>−{r.total}</Btn>
              <Btn onClick={() => apply(0.5)}>½ −{Math.floor(r.total / 2)}</Btn>
              <Btn onClick={() => apply(2)}>×2 −{r.total * 2}</Btn>
              <Btn tone="emerald" onClick={() => apply(1, true)}>+{r.total} heal</Btn>
            </div>
          </div>
        ) : <div class="text-sm text-slate-400 mt-1">Target a token above to apply this damage.</div>
      )}
    </div>
  );
}

function TokenPanel({ t }) {
  const [statblock, setStatblock] = useState(null);
  const [conditionsOpen, setConditionsOpen] = useState(false);
  const targeted = state.value.targets.some((x) => x.id === t.tokenId);
  const [skillFilter, setSkillFilter] = useState("");
  const roll = (kind, key, label) => act("roll.check", { tokenId: t.tokenId, kind, key, ...consumeRollPrefs() }, { success: `${t.name}: ${label}` });
  const [info, setInfo] = useState(null); // description popup: { loading } | item.describe result
  async function openInfo(a) {
    setInfo({ loading: true, name: a.label, attack: a });
    try { setInfo({ ...(await request("item.describe", { tokenId: t.tokenId, itemId: a.id })), attack: a }); }
    catch (e) { toast(e.message, "error"); setInfo(null); }
  }
  const [last, setLast] = useState(null); // result of the last attack/damage button, shown in RollResult
  const attack = async (a, part) => {
    const r = await act("roll.attack", { tokenId: t.tokenId, attackId: a.id, part, ...consumeRollPrefs() }, { success: `${a.label} — ${part}` });
    if (r?.kind) setLast({ ...r, label: a.label, attack: a, tokenId: t.tokenId });
  };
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
        <Img src={t.img} size={112} class="w-28 h-28 rounded-2xl border-2 border-slate-600 shrink-0" />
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
        <Btn tone={targeted ? "red" : "slate"} active={targeted} onClick={() => actNow("token.target", { tokenId: t.tokenId, on: "toggle" })}>🎯 {targeted ? "Targeted" : "Target"}</Btn>
        <Btn tone={t.hidden ? "violet" : "slate"} active={t.hidden} onClick={() => actNow("token.hide", { tokenId: t.tokenId, hidden: "toggle" })}>{t.hidden ? "👁 Show" : "🙈 Hide"}</Btn>
        <Btn onClick={() => setConditionsOpen(true)}>🩸 Conditions</Btn>
        <Btn onClick={() => act("token.pan", { tokenId: t.tokenId })}>📍 Pan to</Btn>
        <Btn onClick={() => act("token.release", {})} title="Deselect in Foundry">✕ Release</Btn>
        <HpAdjust t={t} />
      </div>

      <LootControls t={t} />

      <TargetPicker selfId={t.tokenId} />

      {t.attacks?.length > 0 && (
        <Section title="Attacks & actions">
          <div class="grid sm:grid-cols-2 gap-2">
            {t.attacks.map((a) => (
              <div key={a.id} class="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2">
                <button type="button" onClick={() => openInfo(a)} title="What does this do?" class="press flex-1 min-w-0 flex items-center gap-2 text-left">
                  <Img src={a.img} size={44} class="w-11 h-11 rounded-lg shrink-0" />
                  <span class="flex-1 min-w-0">
                    <span class="block font-semibold leading-tight line-clamp-2">{a.label} <span class="text-slate-500 text-xs font-normal">ⓘ</span></span>
                    {a.detail && <span class="block text-xs text-slate-400 leading-snug line-clamp-2">{a.detail}</span>}
                  </span>
                </button>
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

      {(t.checks?.abilities?.length > 0 || t.checks?.saves?.length > 0) && (
        <Section title={t.checks?.abilities?.length ? "Abilities · tap Check or Save" : "Saving throws"}>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {(t.checks.abilities?.length ? t.checks.abilities : t.checks.saves).map((c) => {
              const save = t.checks.saves?.find((x) => x.key === c.key);
              const hasCheck = !!t.checks.abilities?.length;
              return (
                <div key={c.key} class="rounded-xl border border-slate-600 bg-slate-800 overflow-hidden flex flex-col">
                  <div class="text-[11px] uppercase tracking-wide text-slate-400 text-center pt-1">{c.label}</div>
                  {hasCheck && (
                    <button type="button" onClick={() => roll("ability", c.key, `${c.label} check`)} class="press flex items-center justify-between px-2.5 min-h-11">
                      <span class="text-xs text-slate-400">Check</span><span class="font-bold text-lg tabular-nums">{fmt(c.mod)}</span>
                    </button>
                  )}
                  {save && (
                    <button type="button" onClick={() => roll("save", save.key, `${save.label} save`)} class={`press flex items-center justify-between px-2.5 min-h-11 ${hasCheck ? "border-t border-slate-700 bg-slate-900/40" : ""}`}>
                      <span class="text-xs text-slate-400">Save</span><span class="font-bold text-lg tabular-nums">{fmt(save.mod)}</span>
                    </button>
                  )}
                </div>
              );
            })}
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
      {t.checks?.skills?.length > 0 && (
        <Section title="Skills" right={<input class="inp !min-h-9 !py-1 !w-40 text-sm" placeholder="Filter" value={skillFilter} onInput={(e) => setSkillFilter(e.currentTarget.value)} />}>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {skills.map((c) => <RollBtn key={c.key} c={c} wide onClick={() => roll("skill", c.key, c.label)} />)}
          </div>
        </Section>
      )}

      {last && last.tokenId === t.tokenId && <RollResult r={last} onDamage={(part) => attack(last.attack, part)} onClose={() => setLast(null)} />}

      <Drawer open={!!info} onClose={() => setInfo(null)} title={info?.name}>
        {info?.loading ? <Empty>Loading…</Empty> : info && (
          <ItemInfo info={info} tokenId={t.tokenId} onPart={(part) => { attack(info.attack, part); setInfo(null); }} />
        )}
      </Drawer>
      <Drawer open={conditionsOpen} onClose={() => setConditionsOpen(false)} title={`Conditions · ${state.value.selected.length > 1 ? `${state.value.selected.length} selected tokens` : t.name}`} wide>
        <ConditionsPicker focus={t} />
      </Drawer>
      <Drawer open={!!statblock} onClose={() => setStatblock(null)} title={statblock?.name} wide>
        {statblock?.loading ? <Empty>Loading…</Empty> : statblock && <Statblock sb={statblock} tokenId={t.tokenId} />}
      </Drawer>
    </div>
  );
}

/** Item Piles / TokenBar loot controls. A pile gets open/lock/show; anything else can become one. */
function LootControls({ t }) {
  const caps = state.value.capabilities ?? {};
  if (!caps.itempiles && !caps.tokenbar) return null;
  const p = t.pile;
  const op = (o, success) => act("pile.op", { tokenId: t.tokenId, op: o }, { success });
  if (p) {
    return (
      <Section title="📦 Loot pile">
        <div class="flex flex-wrap gap-2">
          <Btn tone={p.closed ? "slate" : "emerald"} onClick={() => op("close", p.closed ? "Opened" : "Closed")}>{p.closed ? "🔒 Closed · tap to open" : "📭 Open · tap to close"}</Btn>
          <Btn tone={p.locked ? "red" : "slate"} active={p.locked} onClick={() => op("lock", p.locked ? "Unlocked" : "Locked")}>{p.locked ? "🔐 Locked" : "🔓 Unlocked"}</Btn>
          <Btn onClick={() => op("show", "Shown to players")}>👀 Show to players</Btn>
          <Btn onClick={() => op("hide", "Closed for players")}>🙈 Close for players</Btn>
          {p.locked && <Btn onClick={() => op("rattle", "Rattled")}>🫨 Rattle</Btn>}
          <HoldButton onConfirm={() => op("revert", "No longer a pile")}>↩ Hold: revert</HoldButton>
        </div>
      </Section>
    );
  }
  return (
    <Section title="📦 Loot">
      <div class="flex flex-wrap gap-2">
        {caps.itempiles && <Btn onClick={() => act("pile.create", { tokenIds: [t.tokenId] }, { success: `${t.name} is now a loot pile` })}>📦 Make loot pile</Btn>}
        {caps.tokenbar && <HoldButton onConfirm={() => act("tokenbar.lootable", { tokenIds: [t.tokenId] }, { success: `${t.name} is lootable` })}>💰 Hold: make lootable (TokenBar)</HoldButton>}
      </div>
    </Section>
  );
}

/** "What does this do?": quick facts, the description (inline rolls tappable), and the same roll buttons. */
function ItemInfo({ info, tokenId, onPart }) {
  const onRoll = (formula, flavor) => act("roll.formula", { formula, flavor: flavor || info.name, tokenId, ...consumeRollPrefs() }, { success: formula });
  const onLink = (uuid) => {
    if (/JournalEntry/.test(uuid)) { journalTarget.value = { uuid }; setTab("journal"); }
    else act("document.open", { uuid });
  };
  const a = info.attack;
  return (
    <div>
      <div class="flex gap-3 items-center mb-3">
        <Img src={info.img} size={64} class="w-16 h-16 rounded-xl shrink-0" />
        <div class="text-xl font-bold text-amber-300">{info.name}</div>
      </div>
      {info.facts?.length > 0 && (
        <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm mb-3">
          {info.facts.map((f) => [<dt key={`${f.label}-k`} class="text-slate-400">{f.label}</dt>, <dd key={`${f.label}-v`}>{f.value}</dd>])}
        </dl>
      )}
      {info.html ? <FoundryHtml html={info.html} onRoll={onRoll} onLink={onLink} /> : <Empty>No description.</Empty>}
      {a?.parts?.length > 0 && (
        <div class="flex gap-2 mt-4">
          {a.parts.map((p) => (
            <Btn key={p} class="flex-1" tone={p.startsWith("attack") ? "red" : p === "use" ? "indigo" : "stone"} onClick={() => onPart(p)}>
              {a.partLabels?.[p] ?? { attack: "Hit", damage: "Dmg", crit: "Crit", use: "Use" }[p] ?? p}
            </Btn>
          ))}
        </div>
      )}
    </div>
  );
}

export function Statblock({ sb, tokenId }) {
  const onRoll = (formula, flavor) => act("roll.formula", { formula, flavor, tokenId, ...consumeRollPrefs() }, { success: formula });
  const onLink = (uuid) => {
    if (/JournalEntry/.test(uuid)) { journalTarget.value = { uuid }; setTab("journal"); }
    else act("document.open", { uuid });
  };
  return (
    <div>
      <div class="flex gap-4 mb-4 items-center">
        <Img src={sb.img} size={96} class="w-24 h-24 rounded-xl" />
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

/** Tokens the GM is targeting: chips with ✕, plus Clear. Hidden when nothing is targeted. */
function TargetsStrip() {
  const targets = state.value.targets ?? [];
  if (!targets.length) return null;
  return (
    <div class="flex items-center gap-2 mb-3 overflow-x-auto no-scrollbar">
      <span class="text-xs uppercase tracking-wide text-red-300 shrink-0">🎯 Targets</span>
      {targets.map((x) => (
        <button type="button" key={x.id} onClick={() => actNow("token.target", { tokenId: x.id, on: false })} title="Untarget"
          class="press shrink-0 flex items-center gap-1.5 rounded-full border border-red-700 bg-red-900/40 pr-2.5">
          <Img src={x.img} size={28} class="w-7 h-7 rounded-full" /><span class="text-sm">{x.name}</span><span class="text-red-300">✕</span>
        </button>
      ))}
      <Btn size="sm" onClick={() => actNow("token.untargetAll", {})}>Clear</Btn>
      <TargetHp />
    </div>
  );
}

/** Type a number, hit − or + : damage or heal every target (saves, area spells, falling…). */
function TargetHp() {
  const [n, setN] = useState("");
  const go = (heal) => {
    const v = Number(n);
    if (!v) return;
    act("targets.damage", { amount: v, heal }, { success: (d) => `${heal ? "+" : "−"}${d.total} → ${d.applied.map((a) => a.name).join(", ")}` });
    setN("");
  };
  return (
    <span class="flex items-center gap-1 shrink-0 ml-auto">
      <Btn size="sm" tone="red" onClick={() => go(false)}>−</Btn>
      <input class="inp !w-16 !min-h-9 !py-1 text-center" inputMode="numeric" placeholder="HP" value={n} onInput={(e) => setN(e.currentTarget.value.replace(/[^\d]/g, ""))} />
      <Btn size="sm" tone="emerald" onClick={() => go(true)}>+</Btn>
    </span>
  );
}

/** Small 🎯 toggle used on picker rows and combatants. */
function TargetToggle({ tokenId, class: cls = "" }) {
  if (!tokenId) return null;
  const on = state.value.targets.some((x) => x.id === tokenId);
  return (
    <button type="button" title={on ? "Untarget" : "Target"} onClick={(e) => { e.stopPropagation(); actNow("token.target", { tokenId, on: !on }); }}
      class={`press shrink-0 w-11 flex items-center justify-center text-lg ${on ? "bg-red-700/60" : "opacity-50"} ${cls}`}>🎯</button>
  );
}

/**
 * Searchable grid of every condition (system statuses + DFReds effects). Lit when on for the focused
 * token; a tap sets the same on/off state on every selected token.
 */
function ConditionsPicker({ focus }) {
  const [q, setQ] = useState("");
  const s = state.value;
  const all = s.statuses ?? [];
  const appliedOn = (tok, st) => (tok.applied ?? []).includes(conditionKey(st.id));
  const needle = q.trim().toLowerCase();
  const list = all.filter((st) => !needle || st.name.toLowerCase().includes(needle));
  // Active ones first, so the GM sees what's on before scrolling the library.
  const sorted = [...list.filter((st) => appliedOn(focus, st)), ...list.filter((st) => !appliedOn(focus, st))];
  const set = (st) => {
    const on = !appliedOn(focus, st);
    const tokens = s.selected.length ? s.selected : [focus];
    for (const tok of tokens) if (appliedOn(tok, st) !== on) actNow("actor.condition", { tokenId: tok.tokenId, statusId: st.id, on });
  };
  if (!all.length) return <Empty>No conditions available from this system.</Empty>;
  return (
    <div>
      <input class="inp mb-3" type="search" placeholder={s.capabilities?.dfreds ? "Search conditions and Convenient Effects" : "Search conditions"} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {sorted.map((st) => {
          const on = appliedOn(focus, st);
          return (
            <button type="button" key={st.id} onClick={() => set(st)}
              class={`press flex items-center gap-2 rounded-xl border p-1.5 text-left min-h-12 ${on ? "border-amber-400 bg-amber-500/15" : "border-slate-700 bg-slate-900"}`}>
              <Img src={st.img} size={32} class="w-8 h-8 shrink-0" />
              <span class="text-sm leading-tight line-clamp-2">{st.name}</span>
            </button>
          );
        })}
      </div>
      {!sorted.length && <Empty>No match.</Empty>}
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

/** Thin green→red HP bar (Material Deck style) from a compact [value, max] pair. */
function HpBar({ hp }) {
  if (!hp?.[1]) return null;
  const pct = Math.max(0, Math.min(1, hp[0] / hp[1]));
  return (
    <span class="block h-1.5 mt-1 rounded-full bg-slate-800 overflow-hidden" title={`${hp[0]} / ${hp[1]} HP`}>
      <span class="block h-full rounded-full" style={{ width: `${pct * 100}%`, background: `hsl(${Math.round(pct * 120)} 75% 45%)` }} />
    </span>
  );
}

function CombatPanel() {
  const c = state.value.combat;
  const [menu, setMenu] = useState(null); // combatant id with its menu open
  const hasSelection = state.value.selected.length > 0;
  const menuFor = c?.combatants.find((x) => x.id === menu);
  return (
    <aside class="order-first lg:order-none rounded-2xl border border-slate-800 bg-[#0f131a] p-3 h-fit lg:sticky lg:top-0 min-w-0">
      <div class="flex items-center gap-2 mb-2">
        <h3 class="font-semibold flex-1">{c ? (c.started ? `Combat · Round ${c.round}` : "Combat (not started)") : "No combat"}</h3>
        {c?.started && c.combatants.length > 1 && (() => {
          const i = c.combatants.findIndex((x) => x.id === c.current);
          const nx = c.combatants[(i + 1) % c.combatants.length];
          return <span class="text-xs text-slate-400 truncate">Next: <b class="text-slate-200">{nx?.name}</b></span>;
        })()}
      </div>
      <div class="flex gap-2 mb-3">
        {!c?.started && <Btn size="sm" tone="red" onClick={() => act("combat.start", {})}>{c ? "Begin" : "Start"}</Btn>}
        {c?.started && <>
          <Btn size="sm" onClick={() => act("combat.prev")}>⏮</Btn>
          <Btn size="sm" tone="indigo" class="flex-1" onClick={() => act("combat.next")}>Next turn ⏭</Btn>
        </>}
        {c && <Btn size="sm" onClick={() => act("combat.rollNPC")} title="Roll NPC initiative">🎲 NPC</Btn>}
        {c && <HoldButton tone="slate" onConfirm={() => act("combat.end", {}, { success: "Combat ended" })}>Hold: end</HoldButton>}
      </div>
      {(c || hasSelection) && (
        <div class="flex flex-wrap gap-2 mb-3">
          {hasSelection && <Btn size="sm" onClick={() => act("combat.add", {}, { success: (d) => (d?.added ? `Added ${d.added}` : "Already in combat") })}>+ Add selected</Btn>}
          {c && <Btn size="sm" onClick={() => act("combat.rollAll", {}, { success: (d) => `Rolled ${d?.rolled ?? 0}` })} title="Roll initiative for everyone who hasn't rolled">🎲 All</Btn>}
          {c && <HoldButton tone="slate" onConfirm={() => act("combat.reset", {}, { success: "Initiative cleared" })}>Hold: reset init</HoldButton>}
        </div>
      )}
      {c?.combatants?.length ? (
        <ol class="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar lg:overflow-visible">
          {c.combatants.map((x) => (
            <li key={x.id} class={`shrink-0 w-56 lg:w-auto flex items-stretch rounded-xl border overflow-hidden ${x.id === c.current ? "border-amber-400 bg-amber-500/10" : "border-slate-800"}`}>
              <CombatantButton x={x} />
              <TargetToggle tokenId={state.value.tokens.some((t) => t.id === x.tokenId) ? x.tokenId : null} />
              <button type="button" title="More" onClick={() => setMenu(x.id)} class="press shrink-0 w-9 text-slate-400">⋯</button>
            </li>
          ))}
        </ol>
      ) : <div class="text-sm text-slate-500">{c ? "No combatants yet." : "Start combat to add the selected tokens."}</div>}
      <Drawer open={!!menuFor} onClose={() => setMenu(null)} title={menuFor?.name}>
        {menuFor && <CombatantMenu x={menuFor} close={() => setMenu(null)} />}
      </Drawer>
    </aside>
  );
}

/** Tap = select and pan to the combatant; press and hold = target / untarget it. */
function CombatantButton({ x }) {
  const onScene = state.value.tokens.some((t) => t.id === x.tokenId);
  const targeted = state.value.targets.some((t) => t.id === x.tokenId);
  const { holding, handlers } = useTapHold({
    onTap: () => x.tokenId && act("token.control", { tokenId: x.tokenId, pan: true }),
    onHold: () => onScene && actNow("token.target", { tokenId: x.tokenId, on: !targeted }),
  });
  return (
    <button type="button" {...handlers}
      class={`press flex-1 min-w-0 flex items-center gap-2 p-1.5 text-left select-none ${x.defeated ? "opacity-40 line-through" : ""} ${holding ? "bg-red-900/30" : ""}`}>
      <Img src={x.img} size={36} class="w-9 h-9 rounded-lg shrink-0" />
      <span class="flex-1 min-w-0">
        <span class="block truncate text-sm">{targeted ? "🎯 " : ""}{x.name}{x.hidden ? " 👁‍🗨" : ""}</span>
        <HpBar hp={state.value.tokens.find((t) => t.id === x.tokenId)?.hp} />
      </span>
      <span class="tabular-nums font-bold w-8 text-right">{x.initiative ?? "—"}</span>
    </button>
  );
}

function CombatantMenu({ x, close }) {
  const [init, setInit] = useState(x.initiative ?? "");
  const id = x.id;
  return (
    <div class="grid gap-3">
      <div class="flex gap-2">
        <Btn tone="indigo" class="flex-1" onClick={() => { act("combat.roll", { combatantId: id }, { success: `${x.name}: initiative rolled` }); close(); }}>🎲 Roll initiative</Btn>
      </div>
      <div class="flex gap-2 items-center">
        <input class="inp !w-24 text-center" inputMode="numeric" placeholder="—" value={init} onInput={(e) => setInit(e.currentTarget.value.replace(/[^\d.-]/g, ""))} />
        <Btn class="flex-1" onClick={() => { act("combat.setInit", { combatantId: id, value: init === "" ? null : Number(init) }, { success: "Initiative set" }); close(); }}>Set initiative</Btn>
      </div>
      <Btn tone={x.defeated ? "emerald" : "red"} onClick={() => { actNow("combat.defeated", { combatantId: id, defeated: !x.defeated }); close(); }}>
        {x.defeated ? "💚 Not defeated" : "💀 Mark defeated"}
      </Btn>
      <HoldButton tone="slate" onConfirm={() => { act("combat.remove", { combatantId: id }, { success: `${x.name} removed` }); close(); }}>Hold: remove from combat</HoldButton>
    </div>
  );
}
