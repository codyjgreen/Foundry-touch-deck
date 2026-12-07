// Token = the fight, laid out like a GM screen: initiative leaf | the selected token | targets & conditions.
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Crosshair, Eye, EyeOff, ScrollText, ShieldAlert, LocateFixed, X, Info, SkipBack, SkipForward, Dices, Plus,
  Ellipsis, Skull, HeartPulse, Package, Lock, LockOpen, Undo2, Coins, Vibrate, DoorOpen, DoorClosed, Minus, ShieldCheck, Sparkles, Brain, Hourglass, Zap, ChevronUp, ChevronDown,
} from "lucide-preact";
import { state, act, consumeRollPrefs, journalTarget, setTab, toast, rollPrefs } from "../store.js";
import { Btn, Drawer, Empty, Section, Img, FoundryHtml, useTapHold, Menu, useEdgeFade } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";
import { PileContents } from "../components/PileContents.jsx";
import { request } from "../net/socket.js";
import { actNow, conditionKey } from "../lib/optimistic.js";
import { QuickEncounterButton, placedBatch } from "../components/QuickEncounter.jsx";
import { applyDamage, applyWithUndo, undoDamage } from "../lib/damage.js";
import { openGroupDamage } from "../components/GroupDamage.jsx";
import { lastDamageUndo } from "../lib/groupDamage.js";
import { UndoLastHp } from "../components/UndoLastHp.jsx";
import { nextUp, duplicateGroups, hpBand } from "../lib/combat.js";
import { tokenLock, setTokenLock, lockedCard } from "../lib/tokenLock.js";

const fmt = (n) => (n == null ? "—" : n >= 0 ? `+${n}` : `${n}`);
const I = { size: 18, "aria-hidden": "true" };
const PART_LABEL = { attack: "Attack", damage: "Damage", crit: "Crit", use: "Use" };
const partTone = (p) => (p.startsWith("attack") || p === "use" ? "red" : "slate");

export function TokenView() {
  const s = state.value;
  const [focusId, setFocusId] = useState(null);
  // Locked (this device): the panel stays on one token whatever is clicked in Foundry.
  const lock = tokenLock.value;
  const locked = lockedCard(s, lock);
  const t = lock ? (locked?.status === "ok" ? locked.card : null) : s.selected.find((x) => x.tokenId === focusId) ?? s.selected[0];
  return (
    <div class="p-3 max-w-[105rem] mx-auto grid gap-3 items-start lg:grid-cols-[minmax(17rem,19rem)_minmax(0,1fr)] lg:max-xl:grid-rows-[auto_1fr] xl:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)_minmax(17rem,20rem)]">
      <CombatPanel />
      {/* Two columns (most iPads in landscape): the token spans both rows on the right, so Targets and
          Conditions sit straight under Initiative instead of below the token panel. */}
      <div class="min-w-0 lg:max-xl:col-start-2 lg:max-xl:row-start-1 lg:max-xl:row-span-2">
        {lock && <LockBar lock={lock} status={locked.status} />}
        {!lock && s.selected.length > 1 && (
          <div class="flex gap-1.5 mb-3 overflow-x-auto no-scrollbar" role="tablist" aria-label="Selected tokens">
            {s.selected.map((x) => {
              const on = x.tokenId === t?.tokenId;
              return (
                <button type="button" key={x.tokenId} role="tab" aria-selected={on} onClick={() => setFocusId(x.tokenId)}
                  class={`press flex items-center gap-2 shrink-0 rounded border pr-3 min-h-11 ${on ? "bg-ink text-leaf border-ink" : "bg-leaf border-rule text-ink-2"}`}>
                  <Img name={x.name} src={x.img} size={40} class="w-10 h-10 rounded-l-[3px]" /> <span class="font-semibold">{x.name}</span>
                </button>
              );
            })}
          </div>
        )}
        {t ? <TokenPanel t={t} /> : lock ? null : <TokenPicker />}
      </div>
      <aside class="min-w-0">
        <TargetsLeaf selfId={t?.tokenId} />
        {t && !t.pile && <ConditionsLeaf t={t} />}
        {t && !t.pile && <LootControls t={t} />}
      </aside>
    </div>
  );
}

/**
 * Shown while this device is locked to a token: whose card this is, what Foundry has selected meanwhile, and
 * Unlock. If the token can't be shown (gone, another scene, still loading) it says so here instead of the card.
 */
function LockBar({ lock, status }) {
  const s = state.value;
  const others = s.selected.filter((x) => x.tokenId !== lock.tokenId).map((x) => x.name);
  const name = lock.name || "this token";
  const message = status === "gone" ? `${name} isn't on this scene any more.`
    : status === "otherScene" ? `${name} is on another scene. The lock comes back when Foundry shows that scene again.`
    : status === "loading" ? `Getting ${name}'s sheet from Foundry…` : null;
  return (
    <div class={`mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-3 pr-2 py-2 rounded border ${message ? "leaf border-warn" : "border-brass bg-brass-soft"}`} role="status">
      <Lock size={18} class={`shrink-0 ${message ? "text-warn" : "text-brass-text"}`} aria-hidden="true" />
      <div class="flex-1 min-w-[min(12rem,100%)]">
        <div class="font-semibold">Locked to {name}</div>
        <div class="text-sm text-ink-2">{message ?? (others.length ? `Clicking tokens in Foundry won't change this. Selected there now: ${others.slice(0, 3).join(", ")}${others.length > 3 ? ` +${others.length - 3}` : ""}.` : "Clicking tokens in Foundry won't change this.")}</div>
      </div>
      <Btn size="sm" onClick={() => setTokenLock(null)}><LockOpen size={16} aria-hidden="true" />Unlock</Btn>
    </div>
  );
}

const DISPO = { 1: "Friendly", 0: "Neutral", "-1": "Hostile", "-2": "Secret" };

/** Choose a token from the viewed scene when nothing is selected in Foundry. */
function TokenPicker() {
  const [q, setQ] = useState("");
  const toks = state.value.tokens ?? [];
  if (!toks.length) return <Section title="Pick a token"><Empty icon={Crosshair} title="No tokens here">The viewed scene has no tokens yet. Drop some on the canvas in Foundry.</Empty></Section>;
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
      <div class="leaf p-3 mb-3 flex flex-wrap items-center gap-3">
        <div class="flex-1 min-w-48">
          <h2 class="cap text-2xl leading-tight">Pick a token</h2>
          <p class="text-ink-2">Tap to select it in Foundry. Press and hold to target it.</p>
        </div>
        <input class="inp !w-60" type="search" placeholder="Search tokens" aria-label="Search tokens" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      {!q && <QuickPick mode="select" />}
      {groups.map(([title, list]) => (
        <Section key={title} title={title} note={`${list.length}`} pad={false}>
          <div class="grid sm:grid-cols-2 2xl:grid-cols-3">
            {list.map((x) => <PickerRow key={x.id} x={x} />)}
          </div>
        </Section>
      ))}
      {!groups.length && <Empty>No token matches “{q}”.</Empty>}
    </div>
  );
}

/**
 * Numbered chips for monsters that share a name ("Goblin" 1–6), so one copy is a tap away.
 * mode "select": tap selects it, hold targets it. mode "target": tap targets / untargets it.
 */
function QuickPick({ mode, bare }) {
  const [expanded, setExpanded] = useState({}); // group name -> show every chip
  const [showHidden, setShowHidden] = useState(false); // groups where every token is hidden
  const [open, setOpen] = useState(false); // Targets panel: show groups with no target yet
  const all = duplicateGroups(state.value.tokens ?? []);
  if (!all.length) return null;
  const targeted = new Set((state.value.targets ?? []).map((t) => t.id));
  const hiddenGroups = all.filter((g) => g.tokens.every((t) => t.hidden));
  let groups = showHidden ? all : all.filter((g) => !hiddenGroups.includes(g));
  const hasTarget = (g) => g.tokens.some((t) => targeted.has(t.id));
  if (mode === "target" && !open) groups = groups.filter(hasTarget);
  const LIMIT = 12;
  const body = (
    <div class={bare ? "px-3 py-2 border-b border-rule bg-leaf-2 flex flex-col gap-2" : "p-3 flex flex-col gap-3"}>
      {mode === "target" && (
        <button type="button" class="press self-start inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 min-h-9" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Crosshair size={15} aria-hidden="true" />{open ? "Hide quick target" : `Quick target · ${all.length - hiddenGroups.length} group${all.length - hiddenGroups.length === 1 ? "" : "s"}`}
        </button>
      )}
      {groups.map((g) => {
        const many = g.tokens.length > LIMIT && !expanded[g.name];
        // Keep targeted chips visible even when the group is folded.
        const shown = many ? [...g.tokens.slice(0, LIMIT), ...g.tokens.slice(LIMIT).filter((t) => targeted.has(t.id))] : g.tokens;
        return (
          <div key={g.name} class="flex flex-wrap items-center gap-1.5" role="group" aria-label={g.name}>
            <span class="text-sm font-semibold text-ink-2 mr-1 min-w-24 truncate">{g.name}</span>
            {shown.map((t) => <QuickChip key={t.id} t={t} name={g.name} mode={mode} />)}
            {many && <button type="button" class="press h-12 px-3 rounded border border-rule text-sm font-semibold text-ink-2" onClick={() => setExpanded({ ...expanded, [g.name]: true })}
              aria-label={`Show all ${g.tokens.length} ${g.name}`}>+{g.tokens.length - shown.length}</button>}
          </div>
        );
      })}
      {hiddenGroups.length > 0 && (mode !== "target" || open) && (
        <button type="button" class="press self-start inline-flex items-center gap-1.5 text-sm text-ink-2 min-h-9" onClick={() => setShowHidden(!showHidden)}>
          <EyeOff size={15} aria-hidden="true" />{showHidden ? "Hide the groups of hidden tokens" : `Show ${hiddenGroups.length} group${hiddenGroups.length === 1 ? "" : "s"} of hidden tokens`}
        </button>
      )}
    </div>
  );
  return bare ? body : <Section title="Quick pick" note={mode === "select" ? "tap to select · hold to target" : null} pad={false}>{body}</Section>;
}

const BAND = { ok: "bg-ok", hurt: "bg-warn", bad: "bg-bad", down: "bg-leaf-3" };
function QuickChip({ t, name, mode }) {
  const targeted = state.value.targets.some((x) => x.id === t.id);
  const selected = state.value.selected.some((x) => x.tokenId === t.id);
  const band = hpBand(t.hp);
  const toggleTarget = () => actNow("token.target", { tokenId: t.id, on: !targeted });
  const { holding, handlers } = useTapHold({
    onTap: () => (mode === "target" ? toggleTarget() : act("token.control", { tokenId: t.id, pan: true })),
    onHold: toggleTarget,
  });
  return (
    <button type="button" {...handlers} aria-pressed={mode === "target" ? targeted : selected}
      aria-label={`${name} ${t.n}${t.hp ? `, ${t.hp[0]} of ${t.hp[1]} HP` : ""}${band === "down" ? ", down" : ""}${targeted ? ", targeted" : ""}${t.hidden ? ", hidden" : ""}`}
      class={`press relative w-12 h-12 rounded border num text-xl select-none overflow-hidden flex items-center justify-center
        ${targeted ? "bg-ox text-ox-ink border-ox" : selected && mode !== "target" ? "bg-ink text-leaf border-ink" : "bg-leaf border-rule-strong"}
        ${band === "down" ? "opacity-50 line-through" : ""} ${t.hidden ? "text-ink-2" : ""} ${holding ? "brightness-90" : ""}`}>
      {t.n}
      {t.hidden && <EyeOff size={11} class="absolute top-0.5 right-0.5 opacity-80" aria-hidden="true" />}
      {band && <span class={`absolute inset-x-0 bottom-0 h-1.5 ${BAND[band]}`} style={{ width: `${Math.max(0, Math.min(1, t.hp[0] / t.hp[1])) * 100}%` }} aria-hidden="true" />}
    </button>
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
    <div class={`flex items-stretch border-b border-r border-rule min-h-16 ${targeted ? "bg-ox-soft" : ""}`}>
      <button type="button" {...handlers} class={`press flex-1 min-w-0 flex items-center gap-3 px-3 py-2 text-left select-none ${holding ? "bg-leaf-3" : ""}`}>
        <Img name={x.name} src={x.img} size={44} class="w-11 h-11 rounded shrink-0" />
        <span class="min-w-0 flex-1">
          <span class="block font-semibold truncate">{x.label}</span>
          <span class="block text-sm text-ink-2">{x.hidden ? "Hidden · " : ""}{DISPO[x.disposition] ?? ""}{x.hp ? ` · ${x.hp[0]}/${x.hp[1]} HP` : ""}</span>
          <HpBar hp={x.hp} />
        </span>
      </button>
      <TargetToggle tokenId={x.id} />
    </div>
  );
}

/**
 * Targets leaf: who the selected token is fighting. Every other token as a ruled row with a target key;
 * current targets on top with a quick HP box that hits them all.
 */
function TargetsLeaf({ selfId }) {
  const toks = (state.value.tokens ?? []).filter((x) => x.id !== selfId);
  const targets = state.value.targets ?? [];
  const ids = new Set(targets.map((x) => x.id));
  if (!toks.length && !targets.length) return null;
  const order = (x) => (ids.has(x.id) ? -1 : x.pc ? 0 : x.disposition === -1 ? 1 : 2);
  const sorted = [...toks].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
  return (
    <Section title="Targets" note={targets.length ? `${targets.length} targeted` : "none"} pad={false}
      right={targets.length ? <Btn size="sm" onClick={() => actNow("token.untargetAll", {})}>Clear</Btn> : null}>
      {targets.length > 0 && <TargetHp />}
      <QuickPick mode="target" bare />
      <div class="ruled max-h-[22rem] overflow-y-auto">
        {sorted.map((x) => {
          const on = ids.has(x.id);
          return (
            <button type="button" key={x.id} onClick={() => actNow("token.target", { tokenId: x.id, on: !on })} aria-pressed={on}
              class={`press w-full flex items-center gap-3 px-3 py-2 min-h-14 text-left ${on ? "bg-ox-soft" : ""}`}>
              <Img name={x.name} src={x.img} size={36} class="w-9 h-9 rounded shrink-0" />
              <span class="flex-1 min-w-0">
                <span class="block font-semibold truncate">{x.name}</span>
                <HpBar hp={x.hp} />
              </span>
              <span class={`inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-sm font-semibold ${on ? "bg-ox text-ox-ink" : "text-ink-3"}`}>
                <Crosshair size={16} aria-hidden="true" />{on ? "Target" : x.pc ? "PC" : DISPO[x.disposition] ?? ""}
              </span>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

/** Type a number, hit − or + : damage or heal every target (saves, area spells, falling…). */
function TargetHp() {
  // The amount stays after applying, so "Dmg 5" then "Heal 5" undoes a slip without retyping.
  const [n, setN] = useState("");
  const v = Number(n) || 0;
  const go = (heal) => {
    if (!v) return;
    applyWithUndo({ amount: v, heal });
  };
  const targets = state.value.targets ?? [];
  const saves = () => openGroupDamage({ total: v, who: { ids: targets.map((x) => x.id), uuids: [], names: targets.map((x) => x.name) }, label: `${v} damage typed in` });
  return (
    <div class="flex items-center gap-2 p-3 border-b border-rule bg-leaf-2">
      <span class="text-sm text-ink-2 flex-1">{v ? "HP to every target" : "Type an amount for every target"}</span>
      <Btn size="sm" tone="damage" disabled={!v} onClick={() => go(false)} title="Damage targets" aria-label="Damage targets"><Minus size={16} aria-hidden="true" />Dmg</Btn>
      <input class="inp !w-16 !min-h-11 !py-1 text-center num !text-lg" inputMode="numeric" placeholder="0" aria-label="HP amount for targets" value={n} onInput={(e) => setN(e.currentTarget.value.replace(/[^\d]/g, ""))} />
      <Btn size="sm" tone="emerald" disabled={!v} onClick={() => go(true)} title="Heal targets" aria-label="Heal targets"><Plus size={16} aria-hidden="true" />Heal</Btn>
      <Btn size="sm" disabled={!v || !targets.length} onClick={saves} title="Roll each target's save, then apply" aria-label="Damage targets with saving throws">Saves…</Btn>
    </div>
  );
}

/**
 * The newest roll made from this tab (attack, damage, check, save, inline roll), in the page flow
 * between the token leaf and its actions, so it never covers the action list:
 * attack → total and hit/miss per target, with a shortcut to roll damage; damage → apply to targets.
 */
function RollResult({ r, onDamage, onClose }) {
  const targets = state.value.targets ?? [];
  const ref = useRef(null);
  // A new result scrolls into view only if it's off screen (block: "nearest" leaves it alone otherwise).
  useEffect(() => { ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [r.seq]);
  const typeText = (r.parts ?? []).map((p) => p.type).filter(Boolean).join(", ");
  const apply = (multiplier, heal = false) => applyDamage({ parts: r.parts, total: r.total, multiplier, heal });
  const kindText = r.kind === "attack" ? "Attack" : r.kind === "damage" ? (r.crit ? "Critical damage" : "Damage") : "Roll";
  return (
    <div ref={ref} class="mb-4 leaf overflow-hidden scroll-mb-3" role="status" aria-label="Latest roll">
      <div class="bar !bg-ox !text-ox-ink">
        <span class="flex-1 truncate">{r.label}{r.kind === "check" ? "" : ` · ${kindText}`}</span>
        <button type="button" class="press inline-flex items-center justify-center min-w-11 min-h-11 rounded-[3px] hover:bg-black/15" onClick={onClose} aria-label="Dismiss"><X size={18} aria-hidden="true" /></button>
      </div>
      <div class="p-3">
        <div class="flex items-baseline gap-3 flex-wrap">
          <span class={`num text-5xl leading-none ${r.crit ? "text-brass-text" : r.fumble ? "text-ink-3" : ""}`}>{r.total ?? "?"}</span>
          {r.crit && <span class="cap text-lg bg-brass text-brass-ink rounded-[3px] px-2">{r.kind === "attack" ? "Critical hit" : r.kind === "check" ? "Natural 20" : "Crit"}</span>}
          {r.fumble && <span class="cap text-lg text-ink-2">Natural 1</span>}
          <span class="text-ink-2">{[typeText, r.formula].filter(Boolean).join(" · ")}</span>
        </div>
        {r.kind === "attack" && (
          <>
            {r.vs?.length ? (
              <div class="mt-3 ruled border border-rule rounded">
                {r.vs.map((v) => (
                  <div key={v.tokenId} class="flex items-center gap-3 px-3 min-h-11">
                    <span class="flex-1 font-semibold truncate">{v.name}</span>
                    {v.ac != null && <span class="text-ink-2">AC {v.ac}</span>}
                    <span class={`cap text-lg w-16 text-center rounded-[3px] ${v.hit === true ? "bg-ok-fill text-white" : v.hit === false ? "bg-leaf-3 text-ink-2" : "text-ink-3"}`}>{v.hit === true ? "Hit" : v.hit === false ? "Miss" : "?"}</span>
                  </div>
                ))}
              </div>
            ) : <p class="text-ink-2 mt-2">No target. Target a token to see hit or miss.</p>}
            <div class="flex gap-2 mt-3">
              <Btn tone="red" class="flex-1" onClick={() => onDamage(r.crit ? "crit" : "damage")}><Dices {...I} />{r.crit ? "Roll crit damage" : "Roll damage"}</Btn>
              {!r.crit && <Btn onClick={() => onDamage("crit")}>Crit</Btn>}
            </div>
          </>
        )}
        {r.kind === "damage" && (
          targets.length ? (
            <div class="mt-3">
              <div class="text-sm text-ink-2 mb-1.5">Apply to {targets.map((x) => x.name).join(", ")}</div>
              <div class="grid grid-cols-4 gap-2">
                <Btn tone="damage" onClick={() => apply(1)}>−{r.total}</Btn>
                <Btn onClick={() => apply(0.5)}>Half −{Math.floor(r.total / 2)}</Btn>
                <Btn onClick={() => apply(2)}>Double −{r.total * 2}</Btn>
                <Btn tone="emerald" onClick={() => apply(1, true)}>Heal +{r.total}</Btn>
              </div>
              <Btn class="w-full mt-2" onClick={() => openGroupDamage({ parts: r.parts, total: r.total, save: r.save ?? null, label: r.label,
                who: { ids: targets.map((x) => x.id), uuids: [], names: targets.map((x) => x.name) } })}>
                <ShieldCheck size={16} aria-hidden="true" />{r.save ? `Saves… (${r.save.abilities[0]?.toUpperCase()}${r.save.dc ? ` DC ${r.save.dc}` : ""})` : "Saves or per-target amounts…"}
              </Btn>
            </div>
          ) : <p class="text-ink-2 mt-2">Target a token to apply this damage.</p>
        )}
      </div>
    </div>
  );
}

/** Token Magic FX presets: tap to turn one on or off on the selected tokens (the first token decides). */
function TokenFx({ name, onClose }) {
  const [list, setList] = useState(null);
  const [q, setQ] = useState("");
  const [on, setOn] = useState({}); // preset -> last known state from this drawer
  useEffect(() => { request("tmfx.presets").then((d) => setList(d.presets)).catch((e) => setList({ error: e.message })); }, []);
  const shown = Array.isArray(list) ? list.filter((p) => !q || p.toLowerCase().includes(q.toLowerCase())) : [];
  const tap = async (p) => { const d = await act("tmfx.apply", { preset: p, on: "toggle" }); if (d) setOn((o) => ({ ...o, [p]: d.on })); };
  return (
    <Drawer open onClose={onClose} title={`Token FX · ${name}`} wide>
      <div class="flex flex-wrap gap-2 mb-3">
        <input class="inp flex-1 min-w-48" type="search" placeholder="Search presets" aria-label="Search Token Magic presets" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <HoldButton tone="slate" onConfirm={async () => { if (await act("tmfx.clear", {}, { success: "Cleared" })) setOn({}); }}>Hold: clear all</HoldButton>
      </div>
      {list == null ? <p class="text-ink-2">Loading presets…</p>
        : list.error ? <p class="text-bad" role="alert">{list.error}</p>
        : (
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {shown.map((p) => (
              <Btn key={p} active={on[p] === true} aria-pressed={on[p] === true} onClick={() => tap(p)} class="justify-start truncate">{p}{on[p] === true && <span class="cap text-xs ml-auto">On</span>}</Btn>
            ))}
            {!shown.length && <p class="text-ink-2 col-span-full">No preset matches.</p>}
          </div>
        )}
      <p class="text-sm text-ink-2 mt-3">Tapping a preset turns it on, or off if the first selected token already has it. Every player sees it.</p>
    </Drawer>
  );
}

function TokenPanel({ t }) {
  const [statblock, setStatblock] = useState(null);
  const [conditionsOpen, setConditionsOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const targeted = state.value.targets.some((x) => x.id === t.tokenId);
  const isLocked = tokenLock.value?.tokenId === t.tokenId;
  const [skillFilter, setSkillFilter] = useState("");
  const [last, setLast] = useState(null); // newest roll made from this tab, shown in RollResult
  const seq = useRef(0);
  const show = (r) => setLast({ ...r, seq: ++seq.current });
  const rolling = useRef(false); // one check/save/skill at a time: a double tap on slow Wi-Fi would roll twice
  const roll = async (kind, key, label) => {
    if (rolling.current) return;
    rolling.current = true;
    try { await rollNow(kind, key, label); } finally { rolling.current = false; }
  };
  const rollNow = async (kind, key, label) => {
    const r = await act("roll.check", { tokenId: t.tokenId, kind, key, ...consumeRollPrefs() }, { success: `${t.name}: ${label}` });
    if (r && r.total != null) show({ kind: "check", total: r.total, formula: r.formula, crit: r.crit, fumble: r.fumble, label, tokenId: t.tokenId });
  };
  const [info, setInfo] = useState(null); // description popup: { loading } | item.describe result
  async function openInfo(a) {
    setInfo({ loading: true, name: a.label, attack: a });
    try { setInfo({ ...(await request("item.describe", { tokenId: t.tokenId, itemId: a.id })), attack: a }); }
    catch (e) { toast(e.message, "error"); setInfo(null); }
  }
  const attack = async (a, part) => {
    const r = await act("roll.attack", { tokenId: t.tokenId, attackId: a.id, part, ...consumeRollPrefs() }, { success: `${a.label}: ${PART_LABEL[part] ?? part}` });
    if (r?.kind) show({ ...r, label: a.label, attack: a, tokenId: t.tokenId });
  };
  async function openStatblock() {
    setStatblock({ loading: true, name: t.name });
    try { setStatblock(await request("actor.statblock", { tokenId: t.tokenId })); }
    catch (e) { toast(e.message, "error"); setStatblock(null); }
  }
  // A loot pile is an object: no HP, defences, rolls or "Use" buttons; its contents show here instead.
  const pile = !!t.pile;
  const skills = (t.checks?.skills ?? []).filter((k) => !skillFilter || k.label.toLowerCase().includes(skillFilter.toLowerCase()));
  const ref = [
    t.ac != null && { label: "Armor class", value: t.ac },
    ...(t.defenses ?? []).map((d) => ({ label: d.label, value: d.value })),
    ...(t.resources ?? []).map((r) => ({ label: r.label, value: r.max ? `${r.value}/${r.max}` : r.value })),
  ].filter(Boolean);

  const armed = { adv: "Adv.", dis: "Disadv." }[rollPrefs.value.mode] ?? null; // shown on Attack while armed
  return (
    <div>
      <Section title="Selected token" note={t.subtitle} pad={false}>
        <div class="flex gap-3 xl:gap-4 items-start p-3 xl:p-4">
          <Img name={t.name} src={t.img} size={104} class="w-16 h-16 xl:w-[6.5rem] xl:h-[6.5rem] rounded border border-rule shrink-0" />
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="cap text-[clamp(1.75rem,6vw,2.5rem)] leading-none [overflow-wrap:anywhere] line-clamp-2">{t.name}</h2>
              {t.hidden && <span class="cap text-sm bg-magic-fill text-white rounded-[3px] px-1.5 py-0.5 inline-flex items-center gap-1"><EyeOff size={14} aria-hidden="true" />Hidden</span>}
            </div>
            {t.hp && !pile && <HpLine hp={t.hp} />}
            {pile && <div class="text-ink-2 mt-1">Loot pile</div>}
            {headerConditions(t).length > 0 && (
              <div class="flex flex-wrap gap-1.5 mt-2">
                {headerConditions(t).map((c) => <span key={c.id ?? c.label} class="text-sm font-semibold bg-ox-soft border border-ox/60 rounded-[3px] px-2 py-0.5">{c.label}</span>)}
              </div>
            )}
          </div>
        </div>
        {ref.length > 0 && !pile && (
          <div class="grid border-t border-rule" style={{ gridTemplateColumns: `repeat(${Math.min(ref.length, 6)}, minmax(0, 1fr))` }}>
            {ref.slice(0, 6).map((r, i) => (
              <div key={r.label} class={`px-3 py-2 ${i ? "border-l border-rule" : ""}`}>
                <div class="cap text-[13px] text-ink-2 truncate">{r.label}</div>
                <div class="num text-[1.75rem] leading-tight">{r.value}</div>
              </div>
            ))}
          </div>
        )}
        {/* iPad and smaller: HP on its own line, the everyday buttons, the rest under More, so Actions stay above the fold. */}
        <div class="flex flex-wrap items-center gap-2 p-3 border-t border-rule bg-leaf-2">
          {!pile && <div class="basis-full xl:basis-auto xl:order-last xl:ml-auto"><HpAdjust t={t} /></div>}
          <Btn tone={targeted ? "red" : "slate"} onClick={() => actNow("token.target", { tokenId: t.tokenId, on: "toggle" })} active={targeted}><Crosshair {...I} />{targeted ? "Targeted" : "Target"}</Btn>
          <Btn active={isLocked} aria-pressed={isLocked} onClick={() => setTokenLock(isLocked ? null : { tokenId: t.tokenId, sceneId: state.value.scene?.id, name: t.name })}
            title={isLocked ? "Follow Foundry's selection again" : "Keep this token here when other tokens are clicked in Foundry"}><Lock {...I} />{isLocked ? "Locked" : "Lock"}</Btn>
          {!pile && <Btn onClick={() => setConditionsOpen(true)}><ShieldAlert {...I} />Conditions</Btn>}
          {!pile && <Btn class="max-xl:hidden" onClick={openStatblock}><ScrollText {...I} />Statblock</Btn>}
          <Btn class="max-xl:hidden" onClick={() => actNow("token.hide", { tokenId: t.tokenId, hidden: "toggle" })} active={t.hidden}>{t.hidden ? <Eye {...I} /> : <EyeOff {...I} />}{t.hidden ? "Show" : "Hide"}</Btn>
          {state.value.capabilities?.tokenmagic && !isLocked && <Btn class="max-xl:hidden" onClick={() => setFxOpen(true)}><Sparkles {...I} />Token FX</Btn>}
          <Btn class="max-xl:hidden" onClick={() => act("token.pan", { tokenId: t.tokenId })}><LocateFixed {...I} />Pan to</Btn>
          <Btn class="max-xl:hidden" onClick={() => act("token.release", {})} title="Deselect in Foundry"><X {...I} />Release</Btn>
          <span class="xl:hidden"><Menu size="md" label="More" icon={Ellipsis} items={[
            !pile && { label: "Statblock", icon: ScrollText, run: openStatblock },
            { label: t.hidden ? "Show token" : "Hide token", icon: t.hidden ? Eye : EyeOff, run: () => actNow("token.hide", { tokenId: t.tokenId, hidden: "toggle" }) },
            state.value.capabilities?.tokenmagic && !isLocked && { label: "Token FX", icon: Sparkles, run: () => setFxOpen(true) },
            { label: "Pan to", icon: LocateFixed, run: () => act("token.pan", { tokenId: t.tokenId }) },
            { label: "Release", note: "Deselect in Foundry", icon: X, run: () => act("token.release", {}) },
          ]} /></span>
        </div>
      </Section>
      {pile && <LootControls t={t} />}

      {last && last.tokenId === t.tokenId && <RollResult r={last} onDamage={(part) => attack(last.attack, part)} onClose={() => setLast(null)} />}

      {!pile && t.attacks?.length > 0 && (
        <Section title="Actions" note="Tap a name for details" pad={false}>
          <div class="ruled">
            {t.attacks.map((a) => (
              <div key={a.id} class="flex flex-wrap items-center gap-2 pl-3 pr-2 py-2 min-h-16">
                <button type="button" onClick={() => openInfo(a)} class="press flex-1 min-w-[10rem] min-h-11 flex items-center gap-3 text-left" aria-label={`${a.label}: what does this do?`}>
                  <Img name={a.name} src={a.img} size={40} class="w-10 h-10 rounded shrink-0" />
                  <span class="flex-1 min-w-0">
                    <span class="flex items-center gap-1.5 font-semibold text-[17px] leading-tight"><span class="truncate">{a.label}</span><Info size={15} class="text-ink-3 shrink-0" aria-hidden="true" /></span>
                    {a.detail && <span class="block text-sm text-ink-2 leading-snug line-clamp-2">{a.detail}</span>}
                  </span>
                </button>
                <div class="flex gap-2 ml-auto">
                  {(a.parts ?? ["attack", "damage"]).map((p) => (
                    <Btn key={p} size="sm" tone={partTone(p)} class={`min-w-16 xl:min-w-20 ${armed && p.startsWith("attack") ? "ring-2 ring-brass ring-offset-1 ring-offset-leaf" : ""}`} onClick={() => attack(a, p)}>
                      {a.partLabels?.[p] ?? PART_LABEL[p] ?? p}{armed && p.startsWith("attack") ? ` · ${armed}` : ""}
                    </Btn>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {!pile && (t.checks?.abilities?.length > 0 || t.checks?.saves?.length > 0) && (
        <Section title={t.checks?.abilities?.length ? "Abilities" : "Saving throws"} note={t.checks?.abilities?.length ? "Check or save" : null} pad={false}>
          {/* As many columns as there are abilities (max 6; 3 on a phone), with hairline rules between cells. */}
          <div class="grid gap-px bg-rule grid-cols-[repeat(min(var(--n),3),minmax(0,1fr))] sm:grid-cols-[repeat(var(--n),minmax(0,1fr))]"
            style={{ "--n": Math.min(6, (t.checks.abilities?.length ? t.checks.abilities : t.checks.saves).length) }}>
            {(t.checks.abilities?.length ? t.checks.abilities : t.checks.saves).map((c) => {
              const save = t.checks.saves?.find((x) => x.key === c.key);
              const hasCheck = !!t.checks.abilities?.length;
              return (
                <div key={c.key} class="flex flex-col bg-leaf">
                  <div class="cap text-sm text-ink-2 text-center pt-1.5">{c.label}</div>
                  {hasCheck && (
                    <button type="button" onClick={() => roll("ability", c.key, `${c.label} check`)} class="press flex items-center justify-between px-3 min-h-12">
                      <span class="text-sm text-ink-2">Check</span><span class="num text-2xl">{fmt(c.mod)}</span>
                    </button>
                  )}
                  {save && (
                    <button type="button" onClick={() => roll("save", save.key, `${save.label} save`)} class={`press flex items-center justify-between px-3 min-h-12 ${hasCheck ? "border-t border-rule bg-leaf-2" : ""}`}>
                      <span class="text-sm text-ink-2">Save</span><span class="num text-2xl">{fmt(save.mod)}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      )}
      {!pile && t.checks?.other?.length > 0 && (
        <Section title="Other rolls">
          <div class="flex flex-wrap gap-2">
            {t.checks.other.map((c) => <RollBtn key={c.kind + c.key} c={c} onClick={() => roll(c.kind, c.key, c.label)} />)}
          </div>
        </Section>
      )}
      {!pile && t.checks?.skills?.length > 0 && (
        <Section title="Skills" pad={false} right={<input class="inp !min-h-11 !py-1 !w-40 !text-sm" placeholder="Filter skills" aria-label="Filter skills" value={skillFilter} onInput={(e) => setSkillFilter(e.currentTarget.value)} />}>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]">
            {skills.map((c) => (
              <button type="button" key={c.key} onClick={() => roll("skill", c.key, c.label)} class="press flex items-center justify-between gap-2 px-3 min-h-12 border-b border-r border-rule text-left">
                <span class="truncate">{c.label}</span><span class="num text-xl">{c.modLabel ?? fmt(c.mod)}</span>
              </button>
            ))}
          </div>
          {!skills.length && <Empty>No skill matches “{skillFilter}”.</Empty>}
        </Section>
      )}

      <Drawer open={!!info} onClose={() => setInfo(null)} title={info?.name}>
        {info?.loading ? <Empty>Loading…</Empty> : info && (
          <ItemInfo info={info} tokenId={t.tokenId} onPart={(part) => { attack(info.attack, part); setInfo(null); }}
            onResult={(r) => show({ kind: "roll", ...r, tokenId: t.tokenId })} />
        )}
      </Drawer>
      {fxOpen && <TokenFx name={state.value.selected.length > 1 ? `${state.value.selected.length} selected tokens` : t.name} onClose={() => setFxOpen(false)} />}
      <Drawer open={conditionsOpen} onClose={() => setConditionsOpen(false)} title={`Conditions · ${!isLocked && state.value.selected.length > 1 ? `${state.value.selected.length} selected tokens` : t.name}`} wide>
        <ConditionsPicker focus={t} />
      </Drawer>
      <Drawer open={!!statblock} onClose={() => setStatblock(null)} title={statblock?.name} wide>
        {statblock?.loading ? <Empty>Loading…</Empty> : statblock && <Statblock sb={statblock} tokenId={t.tokenId} />}
      </Drawer>
    </div>
  );
}

const isBloodied = (c) => c.id === "bloodied" || /^bloodied$/i.test(c.label ?? "");
const isDown = (t) => !!t.hp && t.hp.max > 0 && t.hp.value <= 0;
/** Header chips: the HP line already prints "Bloodied"/"Down" in words, so the status isn't repeated. */
const headerConditions = (t) => (t.conditions ?? []).filter((c) => !isBloodied(c));

function HpLine({ hp }) {
  const pct = hp.max ? Math.max(0, Math.min(100, (hp.value / hp.max) * 100)) : 0;
  const tone = pct > 50 ? "bg-ok" : pct > 25 ? "bg-warn" : "bg-bad";
  const state = hp.value <= 0 ? "Down" : pct <= 50 ? "Bloodied" : null;
  return (
    <div class="mt-3">
      <div class="flex items-baseline gap-2">
        <span class="num text-3xl leading-none">{hp.value}</span>
        <span class="text-ink-2">/ {hp.max} HP</span>
        {hp.temp ? <span class="text-info font-semibold">+{hp.temp} temp</span> : null}
        {state && <span class="cap text-base text-bad ml-auto">{state}</span>}
      </div>
      <div class="h-3 mt-1.5 rounded-[2px] bg-leaf-3 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={hp.max} aria-valuenow={hp.value} aria-label="Hit points">
        <div class={`h-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Active conditions at a glance, one tap to clear; the full library opens in a drawer from the token leaf.
 * Statuses the deck can't toggle (Bloodied, module effects like "Magical") are listed read-only.
 */
function ConditionsLeaf({ t }) {
  const s = state.value;
  const statuses = s.statuses ?? [];
  const down = isDown(t);
  const active = statuses.filter((st) => (t.applied ?? []).includes(conditionKey(st.id)) && !(down && isBloodied({ id: st.id, label: st.name })));
  const activeIds = new Set(active.map((st) => st.id));
  const activeNames = new Set(active.map((st) => String(st.name).toLowerCase()));
  // Bloodied is dropped at 0 HP: the token is Down, not Bloodied.
  const readOnly = (t.conditions ?? []).filter((c) => !activeIds.has(c.id) && !activeNames.has(String(c.label).toLowerCase()) && !(down && isBloodied(c)));
  const common = ["prone", "poisoned", "frightened", "restrained", "grappled", "stunned"]
    .map((id) => statuses.find((st) => st.id === id)).filter((st) => st && !active.includes(st)).slice(0, 4);
  if (!statuses.length && !readOnly.length) return null;
  const count = active.length + readOnly.length + (down ? 1 : 0);
  const toggle = (st, on) => {
    const tokens = tokenLock.value || !s.selected.length ? [t] : s.selected; // locked: only the locked token
    for (const tok of tokens) actNow("actor.condition", { tokenId: tok.tokenId, statusId: st.id, on });
  };
  return (
    <Section title="Conditions" note={count ? `${count} active` : "none"} pad={false}>
      {(down || readOnly.length > 0) && (
        <div class="flex flex-wrap gap-1.5 px-3 py-2.5 border-b border-rule" aria-label="Other active statuses">
          {down && <span class="cap text-sm bg-bad-fill text-white rounded-[3px] px-2 py-0.5">Down · 0 HP</span>}
          {readOnly.map((c) => (
            <span key={c.id ?? c.label} class="text-sm font-semibold bg-ox-soft border border-ox/60 rounded-[3px] px-2 py-0.5" title="Set by the system or a module; change it in Foundry">{c.label}</span>
          ))}
        </div>
      )}
      <div class="grid grid-cols-2">
        {[...active.map((st) => [st, true]), ...common.map((st) => [st, false])].map(([st, on], i) => (
          <button type="button" key={st.id} onClick={() => toggle(st, !on)} aria-pressed={on}
            class={`press flex items-center gap-2 px-3 min-h-12 text-left border-b border-rule ${i % 2 ? "border-l" : ""} ${on ? "bg-brass-soft" : ""}`}>
            <Img name={st.name} src={st.img} size={24} class="w-6 h-6 shrink-0" />
            <span class="flex-1 min-w-0 truncate font-semibold">{st.name}</span>
            {on && <span class="cap text-xs bg-brass text-brass-ink rounded-[3px] px-1.5">On</span>}
          </button>
        ))}
      </div>
    </Section>
  );
}

/** Item Piles / TokenBar loot controls. A pile gets open/lock/show; anything else can become one. */
function LootControls({ t }) {
  const caps = state.value.capabilities ?? {};
  if (!caps.itempiles && !caps.tokenbar) return null;
  const p = t.pile;
  // Player characters aren't loot: no "make pile" keys for them (an existing pile keeps its controls).
  const tok = state.value.tokens.find((x) => x.id === t.tokenId);
  const pc = !!tok?.pc || tok?.type === "character";
  if (!p && pc) return null;
  const op = (o, success) => act("pile.op", { tokenId: t.tokenId, op: o }, { success });
  if (p) {
    return (
      <Section title="Loot pile" note={`${p.closed ? "Closed" : "Open"} · ${p.locked ? "Locked" : "Unlocked"}`}>
        <div class="grid grid-cols-2 gap-2">
          <Btn tone={p.closed ? "slate" : "emerald"} onClick={() => op("close", p.closed ? "Opened" : "Closed")}>{p.closed ? <DoorClosed {...I} /> : <DoorOpen {...I} />}{p.closed ? "Open it" : "Close it"}</Btn>
          <Btn tone={p.locked ? "red" : "slate"} onClick={() => op("lock", p.locked ? "Unlocked" : "Locked")}>{p.locked ? <LockOpen {...I} /> : <Lock {...I} />}{p.locked ? "Unlock" : "Lock"}</Btn>
          <Btn onClick={() => op("show", "Shown to players")}><Eye {...I} />Show players</Btn>
          <Btn onClick={() => op("hide", "Closed for players")}><EyeOff {...I} />Hide from players</Btn>
          {p.locked && <Btn onClick={() => op("rattle", "Rattled")}><Vibrate {...I} />Rattle</Btn>}
          <HoldButton tone="slate" class="min-h-11" onConfirm={() => op("revert", "No longer a pile")}><span class="inline-flex items-center gap-2"><Undo2 {...I} />Hold: revert</span></HoldButton>
        </div>
        {caps.itempiles && <PileContents tokenId={t.tokenId} name={t.name} pile={p} />}
      </Section>
    );
  }
  return (
    <Section title="Loot">
      <div class="flex flex-wrap gap-2">
        {caps.itempiles && <Btn onClick={() => act("pile.create", { tokenIds: [t.tokenId] }, { success: `${t.name} is now a loot pile` })}><Package {...I} />Make loot pile</Btn>}
        {caps.tokenbar && <HoldButton tone="slate" class="min-h-11" onConfirm={() => act("tokenbar.lootable", { tokenIds: [t.tokenId] }, { success: `${t.name} is lootable` })}><span class="inline-flex items-center gap-2"><Coins {...I} />Hold: make lootable</span></HoldButton>}
      </div>
    </Section>
  );
}

/** "What does this do?": quick facts, the description (inline rolls tappable), and the same roll keys. */
function ItemInfo({ info, tokenId, onPart, onResult }) {
  const onRoll = async (formula, flavor) => {
    const r = await act("roll.formula", { formula, flavor: flavor || info.name, tokenId, ...consumeRollPrefs() }, { success: formula });
    if (r && r.total != null) onResult?.({ total: r.total, formula: r.formula, label: flavor || info.name });
  };
  const onLink = (uuid) => {
    if (/JournalEntry/.test(uuid)) { journalTarget.value = { uuid }; setTab("journal"); }
    else act("document.open", { uuid });
  };
  const a = info.attack;
  return (
    <div>
      <div class="flex gap-3 items-center mb-3">
        <Img name={info.name} src={info.img} size={64} class="w-16 h-16 rounded border border-rule shrink-0" />
        <div class="cap text-2xl leading-tight">{info.name}</div>
      </div>
      {info.facts?.length > 0 && (
        <dl class="leaf mb-4 grid grid-cols-[auto_1fr] text-[15px]">
          {info.facts.map((f, i) => [
            <dt key={`${f.label}-k`} class={`cap text-sm text-ink-2 px-3 py-2 ${i ? "border-t border-rule" : ""}`}>{f.label}</dt>,
            <dd key={`${f.label}-v`} class={`px-3 py-2 ${i ? "border-t border-rule" : ""}`}>{f.value}</dd>,
          ])}
        </dl>
      )}
      {info.html ? <FoundryHtml html={info.html} onRoll={onRoll} onLink={onLink} /> : <Empty>This item has no description.</Empty>}
      {a?.parts?.length > 0 && (
        <div class="flex gap-2 mt-4 sticky bottom-0 bg-leaf pt-2">
          {a.parts.map((p) => (
            <Btn key={p} class="flex-1" tone={partTone(p)} onClick={() => onPart(p)}>
              {a.partLabels?.[p] ?? PART_LABEL[p] ?? p}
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
        <Img name={sb.name} src={sb.img} size={96} class="w-24 h-24 rounded border border-rule" />
        <div>
          <div class="cap text-3xl leading-none">{sb.name}</div>
          {sb.subtitle && <div class="text-ink-2 mt-1">{sb.subtitle}</div>}
        </div>
      </div>
      {sb.stats?.length > 0 && (
        <div class="leaf grid grid-cols-3 sm:grid-cols-6 mb-4 overflow-hidden">
          {sb.stats.map((x, i) => (
            <div key={x.label} class={`text-center py-2 border-rule ${i % 3 ? "border-l" : ""} ${i % 6 ? "sm:border-l" : "sm:border-l-0"} ${i >= 3 ? "border-t sm:border-t-0" : ""}`}>
              <div class="cap text-[13px] text-ink-2">{x.label}</div>
              <div class="num text-2xl">{x.value}</div>
            </div>
          ))}
        </div>
      )}
      {(sb.sections ?? []).map((sec) => (
        <details key={sec.title} open={sec.open !== false} class="leaf mb-3 overflow-hidden group">
          <summary class="bar cursor-pointer list-none">{sec.title}<span class="bar-note group-open:hidden">Show</span></summary>
          <div class="p-3">
            {sec.entries
              ? sec.entries.map((e, i) => (
                  <div key={i} class={i ? "pt-3 mt-3 border-t border-rule" : ""}>
                    <div class="font-bold text-[17px]">{e.name}{e.meta && <span class="font-normal text-ink-2 text-sm"> · {e.meta}</span>}</div>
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

/** Target key on picker rows and combatants. */
function TargetToggle({ tokenId }) {
  if (!tokenId) return <span class="w-12 shrink-0" />;
  const on = state.value.targets.some((x) => x.id === tokenId);
  return (
    <button type="button" aria-label={on ? "Untarget" : "Target"} aria-pressed={on} title={on ? "Untarget" : "Target"}
      onClick={(e) => { e.stopPropagation(); actNow("token.target", { tokenId, on: !on }); }}
      class={`press shrink-0 w-12 flex items-center justify-center border-l border-rule ${on ? "bg-ox text-ox-ink" : "text-ink-3"}`}>
      <Crosshair size={20} aria-hidden="true" />
    </button>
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
    const tokens = tokenLock.value || !s.selected.length ? [focus] : s.selected; // locked: only the locked token
    for (const tok of tokens) if (appliedOn(tok, st) !== on) actNow("actor.condition", { tokenId: tok.tokenId, statusId: st.id, on });
  };
  if (!all.length) return <Empty>This game system has no conditions the deck can toggle.</Empty>;
  return (
    <div>
      <input class="inp mb-3" type="search" aria-label="Search conditions" placeholder={s.capabilities?.dfreds ? "Search conditions and Convenient Effects" : "Search conditions"} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {sorted.map((st) => {
          const on = appliedOn(focus, st);
          return (
            <button type="button" key={st.id} onClick={() => set(st)} aria-pressed={on}
              class={`press flex items-center gap-2 rounded border px-2 text-left min-h-12 ${on ? "border-brass bg-brass-soft" : "border-rule bg-leaf-2"}`}>
              <Img name={st.name} src={st.img} size={28} class="w-7 h-7 shrink-0" />
              <span class="flex-1 text-[15px] font-semibold leading-tight line-clamp-2">{st.name}</span>
              {on && <span class="cap text-xs bg-brass text-brass-ink rounded-[3px] px-1.5">On</span>}
            </button>
          );
        })}
      </div>
      {!sorted.length && <Empty>No condition matches “{q}”.</Empty>}
    </div>
  );
}

function HpAdjust({ t }) {
  // The amount stays after applying, so "Dmg 5" then "Heal 5" undoes a slip without retyping.
  const [amount, setAmount] = useState("");
  const n = Number(amount) || 0;
  const apply = (sign) => {
    if (!n) return;
    act("actor.hp", { tokenId: t.tokenId, delta: sign * Math.abs(n) }).then((d) => {
      if (!d) return;
      const text = `${t.name} ${sign < 0 ? "−" : "+"}${Math.abs(n)} HP${d.value != null && d.max != null ? ` → ${d.value}/${d.max}` : ""}`;
      if (d.undoId) lastDamageUndo.value = { undoId: d.undoId, label: `${t.name} ${sign < 0 ? "−" : "+"}${Math.abs(n)}`, full: text, at: Date.now() };
      toast(text, "ok", 8000, d.undoId ? { label: "Undo", run: () => undoDamage(d.undoId) } : null);
    });
  };
  return (
    <div class="flex flex-wrap items-center gap-1.5">
      <Btn tone="damage" disabled={!n} onClick={() => apply(-1)} title="Damage selected token" aria-label="Damage selected token"><Minus {...I} />Dmg</Btn>
      <input class="inp !w-20 text-center num !text-xl" inputMode="numeric" placeholder="0" aria-label="HP amount for selected token" value={amount} onInput={(e) => setAmount(e.currentTarget.value.replace(/[^\d]/g, ""))} />
      <Btn tone="emerald" disabled={!n} onClick={() => apply(1)} title="Heal selected token" aria-label="Heal selected token"><Plus {...I} />Heal</Btn>
      <UndoLastHp />
    </div>
  );
}

function RollBtn({ c, onClick }) {
  return (
    <button type="button" onClick={onClick}
      class="press rounded border border-rule-strong bg-leaf-2 min-h-12 px-3 flex items-center justify-between gap-3">
      <span class="truncate font-semibold">{c.label}</span>
      <span class="num text-xl">{c.modLabel ?? fmt(c.mod)}</span>
    </button>
  );
}

/** Thin HP meter from a compact [value, max] pair. */
function HpBar({ hp }) {
  if (!hp?.[1]) return null;
  const pct = Math.max(0, Math.min(1, hp[0] / hp[1]));
  return (
    <span class="block h-1.5 mt-1 rounded-[2px] bg-leaf-3 overflow-hidden" title={`${hp[0]} / ${hp[1]} HP`}>
      <span class={`block h-full ${pct > 0.5 ? "bg-ok" : pct > 0.25 ? "bg-warn" : "bg-bad"}`} style={{ width: `${pct * 100}%` }} />
    </span>
  );
}

/** Initiative leaf: whose turn it is printed in oxblood, the next one marked, controls at the foot. */
function CombatPanel() {
  const c = state.value.combat;
  const [menu, setMenu] = useState(null); // combatant id with its menu open
  const hasSelection = state.value.selected.length > 0;
  // Hidden non-player tokens on this scene: an ambush waiting for "Reveal & fight" (selected hidden ones win).
  const selHidden = state.value.selected.filter((t) => (state.value.tokens ?? []).find((x) => x.id === t.tokenId)?.hidden);
  // A Quick encounter just placed on this scene wins over everything else, so other hidden tokens stay secret.
  const batch = placedBatch.value?.sceneId === state.value.scene?.id ? placedBatch.value : null;
  const batchHidden = batch ? (state.value.tokens ?? []).filter((t) => t.hidden && batch.tokenIds.includes(t.id)) : [];
  const ambush = batchHidden.length ? batchHidden : selHidden.length ? selHidden : (state.value.tokens ?? []).filter((t) => t.hidden && !t.pc);
  const revealIds = batchHidden.length ? batchHidden.map((t) => t.id) : undefined;
  const menuFor = c?.combatants.find((x) => x.id === menu);
  // "Next" = where Foundry's Next turn will land (lib/combat.js mirrors Combat#nextTurn).
  const upNext = nextUp(c);
  const nextId = upNext && upNext.id !== c?.current ? upNext.id : null;
  // Phones: a short vertical list (current and next, so Attack stays near); tablets in portrait: a sideways strip. Either way, keep whoever's turn it is in view.
  // Fades the edge of the sideways strip (iPad portrait) when more combatants are off to the side.
  const listRef = useEdgeFade([!!c?.combatants?.length]);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    const el = listRef.current?.querySelector("[data-now]");
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [c?.current, c?.round]);
  return (
    <aside class="leaf min-w-0 lg:sticky lg:top-3 lg:max-xl:static overflow-hidden" aria-label="Initiative">
      <div class="bar">
        <h3 class="flex-1">Initiative</h3>
        <span class="bar-note">{c ? (c.started && c.round > 0 ? `Round ${c.round}` : "Not started") : "No combat"}</span>
      </div>
      {c?.combatants?.length ? (
        <ol ref={listRef} class="ruled max-sm:max-h-[9.5rem] max-sm:overflow-y-auto sm:max-lg:flex sm:max-lg:overflow-x-auto sm:max-lg:no-scrollbar edge-fade">
          {c.combatants.map((x) => {
            const now = x.id === c.current && c.started;
            return (
              <li key={x.id} data-now={now ? "1" : undefined} class={`flex items-stretch sm:max-lg:min-w-72 sm:max-lg:shrink-0 sm:max-lg:border-t-0 sm:max-lg:border-r sm:max-lg:border-rule ${now ? "bg-ox text-ox-ink" : ""}`}>
                <InitEdit x={x} now={now} />
                <CombatantButton x={x} now={now} next={x.id === nextId} />
                {x.boss?.leg && <LegendaryChip x={x} now={now} />}
                <button type="button" aria-label={`More for ${x.name}`} onClick={() => setMenu(x.id)}
                  class={`press shrink-0 w-11 grid place-items-center ${now ? "text-ox-ink/85" : "text-ink-3"}`}><Ellipsis size={20} /></button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p class="px-3 py-4 text-ink-2">{c ? "No one is in this fight yet. Select tokens in Foundry, then Add selected." : "Select tokens in Foundry and start combat here, or build one with Quick encounter."}</p>
      )}
      <div class="p-3 border-t border-rule bg-leaf-2 grid gap-2">
        {ambush.length > 0 && (
          <HoldButton tone="slate" class="!min-h-14 !text-lg" onConfirm={() => act("encounter.reveal", revealIds ? { tokenIds: revealIds } : {}, { success: (d) => `Revealed ${d.names.join(", ")}${d.started ? ". Combat is on." : d.waiting?.length ? `. Waiting for initiative: ${d.waiting.join(", ")}. Start the fight when everyone has rolled.` : ""}` }).then((d) => { if (d && revealIds) placedBatch.value = null; })}>
            <Eye size={18} aria-hidden="true" />Hold: reveal &amp; fight ({batchHidden.length ? `the ${ambush.length} just placed` : `${ambush.length} hidden`})
          </HoldButton>
        )}
        {!c?.started && <Btn tone="red" size="lg" onClick={() => act("combat.start", {})}>{c ? "Begin combat" : "Start combat"}</Btn>}
        {c?.started && (
          <div class="grid grid-cols-[auto_1fr] gap-2">
            <Btn size="lg" onClick={() => act("combat.prev")} title="Previous turn" aria-label="Previous turn"><SkipBack {...I} /></Btn>
            <Btn size="lg" tone="red" onClick={() => act("combat.next")}>Next turn<SkipForward {...I} /></Btn>
          </div>
        )}
        {/* Phones: the less-used fight controls fold away, so the selected token (and Attack) sit higher. */}
        {c && (
          <Btn size="sm" class="sm:hidden" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
            {moreOpen ? "Fewer fight controls" : "More fight controls"}{moreOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </Btn>
        )}
        {/* Before the fight starts, Add selected is the next step, so it never folds away. */}
        <div class={`flex flex-wrap gap-2 ${moreOpen || !c?.started ? "" : "max-sm:hidden"}`}>
          {hasSelection && <Btn size="sm" onClick={() => act("combat.add", {}, { success: (d) => (d?.added ? `Added ${d.added}` : "Already in combat") })}><Plus size={16} aria-hidden="true" />Add selected</Btn>}
          {/* Monsters from the world or a compendium, placed hidden; "Hold: reveal & fight" then starts it. Reinforcements mid-fight too. */}
          <QuickEncounterButton />
          {c && <Btn size="sm" class={moreOpen ? "" : "max-sm:hidden"} onClick={() => act("combat.rollNPC")} title="Roll initiative for NPCs only"><Dices size={16} aria-hidden="true" />Roll NPCs</Btn>}
          {c && <Btn size="sm" class={moreOpen ? "" : "max-sm:hidden"} onClick={() => act("combat.rollAll", {}, { success: (d) => `Rolled ${d?.rolled ?? 0}` })} title="Roll initiative for everyone who hasn't rolled"><Dices size={16} aria-hidden="true" />Roll all</Btn>}
        </div>
        {c && (
          <div class={`grid grid-cols-2 gap-2 pt-2 border-t border-rule ${moreOpen ? "" : "max-sm:hidden"}`}>
            <HoldButton tone="slate" onConfirm={() => act("combat.reset", {}, { success: "Initiative cleared" })}>Hold: reset initiative</HoldButton>
            <HoldButton tone="slate" onConfirm={() => act("combat.end", {}, { success: "Combat ended" })}>Hold: end combat</HoldButton>
          </div>
        )}
      </div>
      <Drawer open={!!menuFor} onClose={() => setMenu(null)} title={menuFor?.name}>
        {menuFor && <CombatantMenu x={menuFor} close={() => setMenu(null)} />}
      </Drawer>
    </aside>
  );
}

/** Tap = select and pan to the combatant; press and hold = target / untarget it. */
function CombatantButton({ x, now, next }) {
  const tok = state.value.tokens.find((t) => t.id === x.tokenId);
  const targeted = state.value.targets.some((t) => t.id === x.tokenId);
  const { holding, handlers } = useTapHold({
    onTap: () => x.tokenId && act("token.control", { tokenId: x.tokenId, pan: true }),
    onHold: () => tok && actNow("token.target", { tokenId: x.tokenId, on: !targeted }),
  });
  return (
    <button type="button" {...handlers} aria-current={now ? "true" : undefined}
      class={`press flex-1 min-w-0 flex items-center gap-2.5 pl-2 py-2 min-h-14 text-left select-none ${x.defeated ? "opacity-45" : ""} ${holding ? "bg-black/10" : ""}`}>
      <Img name={x.name} src={x.img} size={36} class="w-9 h-9 rounded shrink-0 tiny:hidden" />
      <span class="flex-1 min-w-0">
        <span class={`flex items-center gap-1.5 font-semibold ${x.defeated ? "line-through" : ""}`}>
          <span class="truncate">{x.name}</span>
          {x.hidden && <EyeOff size={14} class="shrink-0 opacity-75" aria-label="hidden" />}
          {targeted && <Crosshair size={14} class="shrink-0" aria-label="targeted" />}
        </span>
        <span class={`flex flex-wrap items-center gap-x-2 text-sm ${now ? "text-ox-ink/85" : "text-ink-2"}`}>
          {tok?.hp ? <span>{tok.hp[0]} / {tok.hp[1]} HP</span> : null}
          {x.concentrating && <span class="inline-flex items-center gap-0.5"><Brain size={13} aria-hidden="true" />Concentrating</span>}
          {x.reaction && <span>Reaction used</span>}
          {x.delayed && <span>Delayed</span>}
          {x.boss?.lair && <span>Lair {x.boss.lair}</span>}
          {/* Effect timers: how long each spell or condition has left; one that has run out is flagged. */}
          {(x.timers ?? []).map((e) => (
            <span key={e.id} class={`inline-flex items-center gap-0.5 ${e.expired ? "font-semibold text-bad" : ""}`} title={`${e.name}: ${e.left}`}>
              <Hourglass size={13} aria-hidden="true" /><span class="truncate max-w-[9rem]">{e.name}</span> {e.expired ? "ends" : e.short ?? e.left}
            </span>
          ))}
        </span>
      </span>
      {(x.defeated || x.down) && <span class={`cap text-xs rounded-[3px] px-1.5 py-0.5 shrink-0 ${now ? "border border-ox-ink/70" : "border border-bad text-bad"}`}>{x.defeated ? "Defeated" : "Down"}</span>}
      {now && <span class="cap text-xs bg-ox-ink text-ox rounded-[3px] px-1.5 py-0.5 shrink-0">Turn</span>}
      {next && <span class="cap text-xs border border-ox bg-ox-soft text-ink rounded-[3px] px-1.5 py-0.5 shrink-0">Next</span>}
    </button>
  );
}

/** The initiative number: tap to type a new one (Enter or leaving the box saves). */
function InitEdit({ x, now }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState("");
  const save = () => {
    setEditing(false);
    const n = v.trim() === "" ? null : Number(v);
    if (n === x.initiative || (v.trim() !== "" && !Number.isFinite(n))) return;
    act("combat.setInit", { combatantId: x.id, value: n }, { success: `${x.name}: initiative ${n ?? "cleared"}` });
  };
  if (editing) {
    return (
      <input class="inp !w-14 !min-h-14 !px-1 my-0 text-center num !text-xl shrink-0 self-center" inputMode="decimal" aria-label={`Initiative for ${x.name}`} value={v}
        ref={(el) => el && document.activeElement !== el && el.focus()}
        onInput={(e) => setV(e.currentTarget.value.replace(/[^\d.-]/g, ""))} onBlur={save}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setEditing(false); }} />
    );
  }
  return (
    <button type="button" class={`press num text-2xl w-12 shrink-0 text-center ${now ? "" : "text-ink-2 hover:text-ink"}`}
      aria-label={`Initiative ${x.initiative ?? "not rolled"} for ${x.name}. Tap to change`} onClick={() => { setV(x.initiative == null ? "" : String(x.initiative)); setEditing(true); }}>
      {x.initiative ?? "—"}
    </button>
  );
}

/** Legendary actions left; tap to spend one. */
function LegendaryChip({ x, now }) {
  const [left, max] = x.boss.leg;
  return (
    <button type="button" disabled={!left} onClick={() => act("combat.legendary", { combatantId: x.id, delta: -1 }, { success: `${x.name}: ${left - 1} legendary left` })}
      aria-label={`${x.name}: ${left} of ${max} legendary actions left. Tap to spend one`}
      class={`press shrink-0 self-center mx-1 rounded-[3px] border px-2 min-h-11 flex flex-col items-center justify-center leading-none disabled:opacity-50 ${now ? "border-ox-ink/70" : "border-rule-strong"}`}>
      <span class="cap text-xs">Legend</span>
      <span class="num text-lg">{left}/{max}</span>
    </button>
  );
}

function CombatantMenu({ x, close }) {
  const [init, setInit] = useState(x.initiative ?? "");
  const [saving, setSaving] = useState(false);
  const id = x.id;
  const hp = state.value.tokens?.find((tk) => tk.id === x.tokenId)?.hp;
  return (
    <div class="grid gap-3">
      {x.tokenId && (
        <div class="leaf p-3">
          <div class="cap text-ink-2 mb-2">Hit points{hp ? <span class="num normal-case"> · {hp[0]}/{hp[1]}</span> : null}</div>
          <HpAdjust t={{ tokenId: x.tokenId, name: x.name }} />
          <Btn class="mt-2" onClick={() => actNow("token.target", { tokenId: x.tokenId, on: "toggle" })}><Crosshair {...I} />Target / untarget</Btn>
        </div>
      )}
      <Btn tone="red" onClick={() => { act("combat.roll", { combatantId: id }, { success: `${x.name}: initiative rolled` }); close(); }}><Dices {...I} />Roll initiative</Btn>
      <div class="flex gap-2 items-center">
        <input class="inp !w-24 text-center num !text-xl" inputMode="numeric" placeholder="—" aria-label="Initiative" value={init} onInput={(e) => setInit(e.currentTarget.value.replace(/[^\d.-]/g, ""))} />
        <Btn class="flex-1" disabled={saving} onClick={async () => {
          const v = String(init).trim() === "" ? null : Number(init);
          if (v !== null && !Number.isFinite(v)) return toast("Type a number for initiative.", "error");
          // Wait for Foundry before closing, so a failure shows here instead of vanishing with the drawer.
          setSaving(true);
          const ok = await act("combat.setInit", { combatantId: id, value: v }, { success: `${x.name}: initiative ${v ?? "cleared"}` });
          setSaving(false);
          if (ok) close();
        }}>Set initiative</Btn>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <Btn onClick={() => { act("combat.delay", { combatantId: id }, { success: (d) => `${d.name} now acts after ${d.after}` }); close(); }} title="Act after the next creature in the order">
          <Hourglass {...I} />Delay turn
        </Btn>
        <Btn active={x.reaction} aria-pressed={x.reaction} onClick={() => act("combat.reaction", { combatantId: id, used: !x.reaction })}>
          <Zap {...I} />{x.reaction ? "Reaction used" : "Mark reaction used"}
        </Btn>
      </div>
      {x.boss?.leg && (
        <div class="leaf p-3">
          <div class="flex items-center gap-2 mb-2"><span class="cap text-ink-2 flex-1">Legendary actions</span><span class="num text-2xl">{x.boss.leg[0]} / {x.boss.leg[1]}</span></div>
          <div class="grid grid-cols-3 gap-2">
            <Btn tone="red" disabled={!x.boss.leg[0]} onClick={() => act("combat.legendary", { combatantId: id, delta: -1 })}>Spend 1</Btn>
            <Btn disabled={x.boss.leg[0] >= x.boss.leg[1]} onClick={() => act("combat.legendary", { combatantId: id, delta: 1 })}>Give back</Btn>
            <Btn onClick={() => act("combat.legendary", { combatantId: id, reset: true })}>Refill</Btn>
          </div>
          <p class="text-sm text-ink-2 mt-2">They refill by themselves at the start of {x.name}'s turn.</p>
        </div>
      )}
      {x.boss?.res && (
        <div class="leaf p-3 flex items-center gap-2">
          <span class="cap text-ink-2 flex-1">Legendary resistance</span><span class="num text-2xl">{x.boss.res[0]} / {x.boss.res[1]}</span>
          <Btn disabled={!x.boss.res[0]} onClick={() => act("combat.legendary", { combatantId: id, kind: "res", delta: -1 })}>Spend 1</Btn>
        </div>
      )}
      <Btn tone={x.defeated ? "emerald" : "slate"} onClick={() => { actNow("combat.defeated", { combatantId: id, defeated: !x.defeated }); close(); }}>
        {x.defeated ? <HeartPulse {...I} /> : <Skull {...I} />}{x.defeated ? "Not defeated" : "Mark defeated"}
      </Btn>
      <HoldButton tone="slate" class="min-h-11" onConfirm={() => { act("combat.remove", { combatantId: id }, { success: `${x.name} removed` }); close(); }}>Hold: remove from combat</HoldButton>
    </div>
  );
}
