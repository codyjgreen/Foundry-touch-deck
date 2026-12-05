// 🎲 Rolls: a dice tray, and every roll from Foundry's chat with one-tap "apply" for damage and healing.
import { useState } from "preact/hooks";
import { state, act, rollPrefs, consumeRollPrefs } from "../store.js";
import { Btn, Empty, Section } from "../components/ui.jsx";
import { applyDamage, applyRecipients } from "../lib/damage.js";

const DICE = [4, 6, 8, 10, 12, 20, 100];

export function RollsView() {
  return (
    <div class="p-3 grid gap-4 lg:grid-cols-[360px_1fr] items-start">
      <DiceTray />
      <Feed />
    </div>
  );
}

/** Build a formula by tapping dice; Adv/Dis from the header applies when the pool is a single d20. */
function DiceTray() {
  const [pool, setPool] = useState({});
  const [mod, setMod] = useState(0);
  const [label, setLabel] = useState("");
  const [result, setResult] = useState(null);
  const add = (d) => setPool((p) => ({ ...p, [d]: Math.min(20, (p[d] ?? 0) + 1) }));
  const clear = () => { setPool({}); setMod(0); };
  const dice = DICE.filter((d) => pool[d]);
  const mode = rollPrefs.value.mode;
  const single20 = dice.length === 1 && dice[0] === 20 && pool[20] === 1;
  const terms = dice.map((d) => (d === 20 && single20 && mode !== "normal" ? `2d20${mode === "adv" ? "kh" : "kl"}` : `${pool[d]}d${d}`));
  const formula = terms.length ? [terms.join(" + "), mod ? `${mod > 0 ? "+" : "−"} ${Math.abs(mod)}` : ""].filter(Boolean).join(" ").replace("−", "-") : "";
  const roll = async () => {
    if (!formula) return;
    const { rollMode } = consumeRollPrefs();
    const r = await act("roll.formula", { formula, flavor: label || undefined, rollMode });
    if (r) setResult({ formula, total: r.total, label });
  };
  return (
    <Section title="Dice tray">
      <div class="rounded-2xl border border-slate-800 bg-[#0f131a] p-3">
        <div class="grid grid-cols-4 gap-2">
          {DICE.map((d) => (
            <button type="button" key={d} onClick={() => add(d)}
              class={`press relative rounded-xl border min-h-14 font-bold text-lg ${pool[d] ? "border-amber-400 bg-amber-500/15" : "border-slate-600 bg-slate-800"}`}>
              d{d}
              {pool[d] ? <span class="absolute -top-2 -right-2 rounded-full bg-amber-500 text-black text-xs w-6 h-6 flex items-center justify-center">{pool[d]}</span> : null}
            </button>
          ))}
          <button type="button" onClick={clear} class="press rounded-xl border border-slate-700 bg-slate-900 min-h-14 text-sm text-slate-300">Clear</button>
        </div>
        <div class="flex items-center gap-2 mt-3">
          <span class="text-sm text-slate-400 w-16">Modifier</span>
          <Btn size="sm" onClick={() => setMod((m) => m - 1)}>−</Btn>
          <span class="w-10 text-center font-bold tabular-nums">{mod > 0 ? `+${mod}` : mod}</span>
          <Btn size="sm" onClick={() => setMod((m) => m + 1)}>+</Btn>
          <input class="inp flex-1 !min-h-10" placeholder="Label (optional)" value={label} onInput={(e) => setLabel(e.currentTarget.value.slice(0, 60))} />
        </div>
        <Btn tone="amber" class="w-full mt-3 min-h-12" disabled={!formula} onClick={roll}>
          {formula ? `🎲 Roll ${formula}` : "Tap dice to build a roll"}
        </Btn>
        {single20 && mode !== "normal" && <div class="text-xs text-slate-400 mt-1">{mode === "adv" ? "Advantage" : "Disadvantage"} from the header.</div>}
        {result && (
          <div class="mt-3 rounded-xl border border-slate-700 bg-slate-900 p-3 flex items-baseline gap-3">
            <span class="text-4xl font-bold tabular-nums">{result.total ?? "?"}</span>
            <span class="text-sm text-slate-400">{result.label ? `${result.label} · ` : ""}{result.formula}</span>
          </div>
        )}
      </div>
    </Section>
  );
}

const KIND = {
  attack: ["Attack", "border-red-600 text-red-300"],
  damage: ["Damage", "border-orange-600 text-orange-300"],
  healing: ["Healing", "border-emerald-600 text-emerald-300"],
  check: ["Check", "border-sky-600 text-sky-300"],
  roll: ["Roll", "border-slate-600 text-slate-300"],
};

function ago(ts) {
  if (!ts) return "";
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const d = Math.floor(s / 86400);
  return d < 60 ? `${d}d` : "";
}

function Feed() {
  const [showChat, setShowChat] = useState(false);
  const list = (state.value.chat ?? []).filter((m) => showChat || m.rolls.length);
  return (
    <Section title="Rolls from Foundry" right={
      <button type="button" class={`press text-xs rounded-lg px-2 min-h-9 border ${showChat ? "border-amber-400 text-amber-300" : "border-slate-700 text-slate-400"}`} onClick={() => setShowChat(!showChat)}>
        {showChat ? "Rolls + chat" : "Rolls only"}
      </button>
    }>
      {list.length ? <div class="grid gap-2">{list.map((m) => <FeedCard key={m.id} m={m} />)}</div> : <Empty>No rolls yet. Anything rolled in Foundry shows up here.</Empty>}
    </Section>
  );
}

function FeedCard({ m }) {
  const [kindLabel, kindClass] = KIND[m.kind] ?? [];
  const dmgRolls = m.rolls.filter((r) => r.damage);
  const total = m.rolls.reduce((n, r) => n + r.total, 0);
  return (
    <div class="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
      <div class="flex items-center gap-2 text-xs text-slate-400">
        <span class="font-semibold text-slate-200 truncate">{m.alias || m.author || "?"}</span>
        {m.author && m.alias && m.author !== m.alias && <span class="truncate">({m.author})</span>}
        {kindLabel && <span class={`rounded-full border px-1.5 ${kindClass}`}>{kindLabel}</span>}
        {m.blind && <span class="rounded-full border border-violet-600 text-violet-300 px-1.5">Blind</span>}
        {m.whisper?.length > 0 && <span class="rounded-full border border-slate-600 px-1.5 truncate">to {m.whisper.join(", ")}</span>}
        <span class="ml-auto shrink-0">{ago(m.ts)}</span>
      </div>
      {m.flavor && <div class="text-sm mt-1">{m.flavor}</div>}
      {m.text && <div class="text-sm mt-1 text-slate-300">{m.text}</div>}
      {m.rolls.length > 0 && (
        <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 mt-1">
          {m.rolls.map((r, i) => (
            <span key={i} class="flex items-baseline gap-1.5">
              <span class={`text-2xl font-bold tabular-nums ${r.crit ? "text-amber-300" : r.fumble ? "text-slate-500" : ""}`}>{r.total}</span>
              <span class="text-xs text-slate-400">{r.formula}{r.type ? ` · ${r.type}` : ""}{r.crit ? " · crit" : r.fumble ? " · nat 1" : ""}</span>
            </span>
          ))}
        </div>
      )}
      {(m.kind === "damage" || m.kind === "healing") && <ApplyBar rolls={dmgRolls.length ? dmgRolls : m.rolls} total={dmgRolls.length ? dmgRolls.reduce((n, r) => n + r.total, 0) : total} healing={m.kind === "healing"} />}
    </div>
  );
}

function ApplyBar({ rolls, total, healing }) {
  const who = applyRecipients();
  const parts = rolls.map((r) => ({ total: r.total, type: r.type, properties: r.properties }));
  if (!who.to) return <div class="text-xs text-slate-500 mt-2">Target or select a token to apply this.</div>;
  return (
    <div class="mt-2">
      <div class="text-xs text-slate-400 mb-1 truncate">Apply to {who.to === "selected" ? "selected: " : ""}{who.names.join(", ")}</div>
      <div class="flex flex-wrap gap-2">
        {healing ? (
          <Btn size="sm" tone="emerald" onClick={() => applyDamage({ parts, total })}>+{total} heal</Btn>
        ) : (
          <>
            <Btn size="sm" tone="red" onClick={() => applyDamage({ parts, total })}>−{total}</Btn>
            <Btn size="sm" onClick={() => applyDamage({ parts, total, multiplier: 0.5 })}>½ −{Math.floor(total / 2)}</Btn>
            <Btn size="sm" onClick={() => applyDamage({ parts, total, multiplier: 2 })}>×2 −{total * 2}</Btn>
            <Btn size="sm" tone="emerald" onClick={() => applyDamage({ parts, total, heal: true })}>+{total} heal</Btn>
          </>
        )}
      </div>
    </div>
  );
}
