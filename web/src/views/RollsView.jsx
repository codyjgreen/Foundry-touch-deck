// Rolls: a dice tray, and every roll from Foundry's chat with one-tap "apply" for damage and healing.
import { useState } from "preact/hooks";
import { state, act, rollPrefs, consumeRollPrefs } from "../store.js";
import { Btn, Empty, Section, Segmented } from "../components/ui.jsx";
import { Dices, Minus, Plus, Eraser, EyeOff, MessageSquare } from "lucide-preact";
import { applyDamage, applyRecipients, recipientsLabel } from "../lib/damage.js";
import { UndoLastHp } from "../components/UndoLastHp.jsx";
import { openGroupDamage } from "../components/GroupDamage.jsx";
import { MidiQueue } from "../components/Extras.jsx";

const DICE = [4, 6, 8, 10, 12, 20, 100];

export function RollsView() {
  return (
    <div class="p-3 grid grid-cols-1 gap-3 lg:grid-cols-[360px_minmax(0,1fr)] items-start max-w-[105rem] mx-auto">
      <DiceTray />
      <div class="grid gap-3 min-w-0 max-lg:order-first"><MidiQueue /><Feed /></div>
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
  // Largest die first in the formula: "1d20 + 1d6 + 1".
  const dice = DICE.filter((d) => pool[d]).sort((a, b) => b - a);
  const mode = rollPrefs.value.mode;
  const single20 = dice.length === 1 && dice[0] === 20 && pool[20] === 1;
  const terms = dice.map((d) => (d === 20 && single20 && mode !== "normal" ? `2d20${mode === "adv" ? "kh" : "kl"}` : `${pool[d]}d${d}`));
  const formula = terms.length ? [terms.join(" + "), mod ? `${mod > 0 ? "+" : "−"} ${Math.abs(mod)}` : ""].filter(Boolean).join(" ").replace("−", "-") : "";
  const roll = async () => {
    if (!formula) return;
    // Adv./Disadv. is only used up when it actually applies (a single d20); other pools leave it armed.
    const { rollMode } = single20 ? consumeRollPrefs() : rollPrefs.value;
    const r = await act("roll.formula", { formula, flavor: label || undefined, rollMode });
    if (r) setResult({ formula, total: r.total, label });
  };
  return (
    <Section title="Dice tray" class="lg:sticky lg:top-3">
      <div class="grid grid-cols-4 gap-1.5">
        {DICE.map((d) => (
          <button type="button" key={d} onClick={() => add(d)} aria-label={`Add a d${d}${pool[d] ? `, ${pool[d]} in the pool` : ""}`}
            class={`press relative rounded border min-h-16 num text-2xl ${pool[d] ? "border-brass bg-brass-soft" : "border-rule-strong bg-leaf-2"}`}>
            d{d}
            {pool[d] ? <span class="absolute top-1 right-1 num text-sm leading-none rounded-[3px] bg-brass text-brass-ink px-1.5 py-0.5">×{pool[d]}</span> : null}
          </button>
        ))}
        <button type="button" onClick={clear} class="press rounded border border-rule bg-leaf min-h-16 inline-flex flex-col items-center justify-center gap-0.5 cap text-sm text-ink-2"><Eraser size={18} aria-hidden="true" />Clear</button>
      </div>
      <div class="flex items-center gap-2 mt-3">
        <span class="cap text-sm text-ink-2 w-20">Modifier</span>
        <Btn size="sm" class="min-w-11" onClick={() => setMod((m) => m - 1)} aria-label="Lower modifier"><Minus size={16} /></Btn>
        <span class="num text-2xl w-12 text-center">{mod > 0 ? `+${mod}` : mod}</span>
        <Btn size="sm" class="min-w-11" onClick={() => setMod((m) => m + 1)} aria-label="Raise modifier"><Plus size={16} /></Btn>
      </div>
      <input class="inp mt-2" placeholder="Label (optional)" aria-label="Roll label" value={label} onInput={(e) => setLabel(e.currentTarget.value.slice(0, 60))} />
      <Btn tone="red" size="lg" class="w-full mt-3" disabled={!formula} onClick={roll}>
        <Dices size={20} aria-hidden="true" />{formula ? `Roll ${formula}` : "Tap dice to build a roll"}
      </Btn>
      {single20 && mode !== "normal" && <p class="text-sm text-ink-2 mt-1.5">{mode === "adv" ? "Advantage" : "Disadvantage"} from the band: rolls 2d20 and keeps the {mode === "adv" ? "higher" : "lower"}.</p>}
      {result && (
        <div class="mt-3 rounded border border-rule bg-leaf-2 p-3 flex items-baseline gap-3" role="status">
          <span class="num text-5xl leading-none">{result.total ?? "?"}</span>
          <span class="text-ink-2">{result.label ? `${result.label} · ` : ""}{result.formula}</span>
        </div>
      )}
    </Section>
  );
}

const KIND = {
  attack: ["Attack", "bg-ox text-ox-ink"],
  damage: ["Damage", "bg-bad-fill text-white"],
  healing: ["Healing", "bg-ok-fill text-white"],
  check: ["Check", "bg-info-fill text-white"],
  roll: ["Roll", "bg-leaf-3 text-ink"],
  table: ["Table", "bg-leaf-3 text-ink"],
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
    <Section title="Rolls" note="From Foundry, newest first" pad={false} right={
      <Segmented label="Show" value={showChat ? "all" : "rolls"} onChange={(v) => setShowChat(v === "all")}
        options={[{ value: "rolls", label: "Rolls" }, { value: "all", label: "Rolls + chat" }]} />
    }>
      <UndoLastHp class="m-3 mb-0" />
      {list.length ? <div class="ruled">{list.map((m) => <FeedRow key={m.id} m={m} />)}</div>
        : <Empty icon={Dices} title="No rolls yet">Anything rolled in Foundry, by you or the players, shows up here.</Empty>}
    </Section>
  );
}

function FeedRow({ m }) {
  const [kindLabel, kindClass] = (m.drawn?.length && m.kind === "roll" ? KIND.table : KIND[m.kind]) ?? [];
  const dmgRolls = m.rolls.filter((r) => r.damage);
  const total = m.rolls.reduce((n, r) => n + r.total, 0);
  return (
    <div class="px-3 py-2.5 flex gap-3">
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="font-semibold truncate">{m.alias || m.author || "?"}</span>
          {m.author && m.alias && m.author !== m.alias && <span class="text-sm text-ink-3 truncate">{m.author}</span>}
          {kindLabel && <span class={`cap text-xs rounded-[3px] px-1.5 py-0.5 ${kindClass}`}>{kindLabel}</span>}
          {m.blind && <span class="cap text-xs rounded-[3px] px-1.5 py-0.5 border border-magic text-magic inline-flex items-center gap-1"><EyeOff size={12} aria-hidden="true" />Blind</span>}
          {m.whisper?.length > 0 && <span class="text-xs rounded-[3px] px-1.5 py-0.5 border border-rule-strong text-ink-2 truncate inline-flex items-center gap-1"><MessageSquare size={12} aria-hidden="true" />to {m.whisper.join(", ")}</span>}
          <span class="ml-auto shrink-0 text-sm text-ink-3">{ago(m.ts)}</span>
        </div>
        {m.flavor && <div class="mt-0.5">{m.flavor}</div>}
        {m.text && <div class="mt-0.5 text-ink-2">{m.text}</div>}
        {m.drawn?.length > 0 && (
          <div class="mt-1">
            {m.drawn.map((d, i) => <div key={i} class="font-semibold text-[17px]">{d}</div>)}
          </div>
        )}
        {m.rolls.length > 0 && (
          <div class="flex flex-wrap items-baseline gap-x-5 gap-y-1 mt-1">
            {m.rolls.map((r, i) => (
              <span key={i} class="flex items-baseline gap-2">
                <span class={`num text-3xl leading-none ${r.crit ? "text-brass-text" : r.fumble ? "text-ink-3" : ""}`}>{r.total}</span>
                <span class="text-sm text-ink-2">{r.formula}{r.type ? ` · ${r.type}` : ""}{r.crit ? " · critical" : r.fumble ? " · natural 1" : ""}</span>
              </span>
            ))}
          </div>
        )}
        {(m.kind === "damage" || m.kind === "healing") && <ApplyBar m={m} rolls={dmgRolls.length ? dmgRolls : m.rolls} total={dmgRolls.length ? dmgRolls.reduce((n, r) => n + r.total, 0) : total} healing={m.kind === "healing"} />}
      </div>
    </div>
  );
}

/** Apply a feed roll: to the roll's own targets first, then the GM's targets, then the selection. */
function ApplyBar({ m, rolls, total, healing }) {
  const who = applyRecipients({ rollTargets: m.targets, speakerTokenId: m.tokenId });
  const parts = rolls.map((r) => ({ total: r.total, type: r.type, properties: r.properties }));
  if (!who.to) return <div class="text-sm text-ink-3 mt-2">Target or select a token to apply this.</div>;
  const apply = (o) => applyDamage({ parts, total, who, ...o });
  return (
    <div class="mt-2">
      <div class="flex flex-wrap items-center gap-1.5 mb-1.5" aria-label={recipientsLabel(who)}>
        <span class="text-sm text-ink-2">{who.to === "roll" ? "Apply to" : who.to === "targets" ? "Apply to targets" : "Apply to selected"}</span>
        {who.names.map((n, i) => {
          // Current HP beside each name, so Half / Double can be judged before the tap.
          const hp = !who.uuids.length && who.ids[i] ? state.value.tokens?.find((t) => t.id === who.ids[i])?.hp : null;
          return <span key={i} class="text-sm font-semibold rounded-[3px] border border-rule-strong bg-leaf-2 px-2 py-0.5">{n}{hp ? <span class="num font-normal text-ink-2"> · {hp[0]}/{hp[1]}</span> : null}</span>;
        })}
        {who.self && <span class="text-sm text-ink-3">(who made this roll)</span>}
      </div>
      <div class="flex flex-wrap gap-2">
        {healing ? (
          <Btn tone="emerald" onClick={() => apply({})}>Heal +{total}</Btn>
        ) : (
          <>
            <Btn tone="damage" onClick={() => apply({})}>Damage −{total}</Btn>
            <Btn onClick={() => apply({ multiplier: 0.5 })}>Half −{Math.floor(total / 2)}</Btn>
            <Btn onClick={() => apply({ multiplier: 2 })}>Double −{total * 2}</Btn>
            <Btn tone="emerald" class="sm:ml-auto" onClick={() => apply({ heal: true })}>Heal +{total}</Btn>
            {(who.ids.length + who.uuids.length > 0) && (
              <Btn onClick={() => openGroupDamage({ parts, total, who, save: m.save ?? null, label: m.flavor || m.alias || "Damage" })}
                title="Roll each target's save, then apply">{m.save ? `Saves… ${m.save.abilities[0]?.toUpperCase()}${m.save.dc ? ` DC ${m.save.dc}` : ""}` : "Per target…"}</Btn>
            )}
          </>
        )}
      </div>
    </div>
  );
}
