// Steps of a "Several actions in order" key: one card per step, each with its own action form.
import { useState } from "preact/hooks";
import { Plus, ChevronUp, ChevronDown, Trash2, Pencil, Check, Play, Hourglass } from "lucide-preact";
import { Btn } from "./ui.jsx";
import { ActionForm } from "./ActionForm.jsx";
import { runButton } from "./DeckButton.jsx";
import { catalogFor } from "../lib/catalog.js";
import { stepSummary, MAX_STEPS, MAX_WAIT_S } from "../lib/sequence.js";
import { needsHold, liveStatus } from "../lib/live.js";
import { uid, moveItem } from "../lib/listops.js";

const newStep = () => ({ id: uid(), action: "scene.darkness", params: structuredClone(catalogFor("scene.darkness").params) });

export function SequenceEditor({ params, onChange, label = "Sequence" }) {
  const p = params ?? {};
  const steps = Array.isArray(p.steps) ? p.steps : [];
  const [open, setOpen] = useState(steps.length ? null : 0);
  const stopOnError = p.stopOnError !== false;
  const set = (patch) => onChange({ ...p, steps, stopOnError, ...patch });
  const setSteps = (next) => set({ steps: next });
  const update = (i, patch) => setSteps(steps.map((st, j) => (j === i ? { ...st, ...patch } : st)));
  const move = (i, d) => { const next = [...steps]; moveItem(next, i, i + d); setSteps(next); if (open === i) setOpen(i + d); };
  const remove = (i) => { setSteps(steps.filter((_, j) => j !== i)); setOpen(null); };
  const add = () => { if (steps.length >= MAX_STEPS) return; setSteps([...steps, newStep()]); setOpen(steps.length); };

  return (
    <fieldset class="flex flex-col gap-2">
      <legend class="cap text-ink-2 mb-1.5">Steps, in order</legend>
      {!steps.length && <p class="text-ink-2">No steps yet. Add the first one.</p>}
      <ol class="flex flex-col gap-2">
        {steps.map((st, i) => {
          const expanded = open === i;
          const wait = Math.round((Number(st.delayMs) || 0) / 100) / 10;
          const missing = liveStatus({ action: st.action, params: st.params }).missing;
          return (
            <li key={st.id ?? i} class={`rounded border ${expanded ? "border-ink" : "border-rule-strong"} bg-leaf-2`}>
              <div class="flex items-center gap-2 px-2 min-h-12">
                <span class="num text-lg w-7 text-center text-ink-2 shrink-0" aria-hidden="true">{i + 1}</span>
                <button type="button" class="press flex-1 min-w-0 text-left py-1.5" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : i)}>
                  <span class="block font-semibold truncate">{stepSummary(st)}</span>
                  <span class="block text-sm text-ink-2">
                    {wait ? `Waits ${wait} s first` : "Right after the step before"}
                    {needsHold({ action: st.action, params: st.params }) ? " · makes the key hold-to-confirm" : ""}
                    {missing ? " · Missing in this scene" : ""}
                  </span>
                </button>
                <Btn size="sm" aria-label={`Move step ${i + 1} earlier`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp size={16} aria-hidden="true" /></Btn>
                <Btn size="sm" aria-label={`Move step ${i + 1} later`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ChevronDown size={16} aria-hidden="true" /></Btn>
                <Btn size="sm" aria-label={expanded ? `Close step ${i + 1}` : `Edit step ${i + 1}`} onClick={() => setOpen(expanded ? null : i)}>
                  {expanded ? <Check size={16} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}
                </Btn>
                <Btn size="sm" aria-label={`Remove step ${i + 1}`} onClick={() => remove(i)}><Trash2 size={16} aria-hidden="true" /></Btn>
              </div>
              {expanded && (
                <div class="border-t border-rule p-3 flex flex-col gap-4 bg-leaf">
                  <label class="flex flex-wrap items-center gap-2">
                    <Hourglass size={16} class="text-ink-3" aria-hidden="true" />
                    <span class="text-sm text-ink-2">Wait before this step</span>
                    <input class="inp !w-24 num text-center" type="number" min="0" max={MAX_WAIT_S} step="0.5" inputMode="decimal" aria-label="Seconds to wait before this step"
                      value={wait} onInput={(e) => update(i, { delayMs: Math.round(Math.max(0, Math.min(MAX_WAIT_S, Number(e.currentTarget.value) || 0)) * 1000) })} />
                    <span class="text-sm text-ink-2">seconds (up to {MAX_WAIT_S})</span>
                  </label>
                  <ActionForm steps label={`Step ${i + 1} does`} action={st.action} params={st.params}
                    onChange={(action, params) => update(i, { action, params })} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div class="flex flex-wrap items-center gap-2 mt-1">
        <Btn size="sm" onClick={add} disabled={steps.length >= MAX_STEPS}><Plus size={16} aria-hidden="true" />Add step</Btn>
        <Btn size="sm" disabled={!steps.length} onClick={() => runButton({ label, action: "sequence.run", params: { ...p, steps, stopOnError } })}><Play size={15} aria-hidden="true" />Try it</Btn>
        <span class="text-sm text-ink-2">{steps.length} of {MAX_STEPS} steps</span>
      </div>
      <label class="flex items-start gap-3 cursor-pointer mt-2">
        <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={stopOnError} onChange={(e) => set({ stopOnError: e.currentTarget.checked })} />
        <span>
          <span class="font-semibold">Stop if a step fails</span>
          <span class="block text-sm text-ink-2">{stopOnError ? "Later steps are skipped when one fails." : "Every step runs, even after one fails."}</span>
        </span>
      </label>
    </fieldset>
  );
}
