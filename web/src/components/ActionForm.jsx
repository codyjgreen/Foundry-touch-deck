// "What it does": the action, its picker ("Choose a macro") and its settings, as a form.
// Shared by the key editor and the sequence step editor (and anything else that builds an action).
// onChange(action, params, hint): hint is the picker's suggestion for the key face ({ label, icon, … }).
import { useEffect, useState } from "preact/hooks";
import { Check, Camera } from "lucide-preact";
import { state, deck, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Segmented, thumb } from "./ui.jsx";
import { CATALOG, CATALOG_GROUPS, catalogFor, catalogById, entryId } from "../lib/catalog.js";
import { pickerOptions, PICKER_NAME, PICKER_EMPTY, captureParams, captureNote, actionDefaults, setPickerField } from "../lib/pickers.js";
import { isImageIcon } from "../lib/icons.js";

/** Catalog entries that can't be a sequence step: a sequence (no nesting) and deck-only actions. */
export const stepAllowed = (c) => c.action !== "sequence.run" && !c.local;

export function ActionForm({ action, params, onChange, steps = false, label = "What it does" }) {
  const s = state.value;
  const p = params ?? {};
  const entry = catalogFor(action, p);
  const [pickQ, setPickQ] = useState("");
  const [weather, setWeather] = useState(null); // FXMaster presets, loaded when the weather picker opens
  const caps = s.capabilities ?? {};

  useEffect(() => { setPickQ(""); }, [entry ? entryId(entry) : action]);
  useEffect(() => {
    if (entry?.picker !== "weather" || weather != null || !caps.fxmaster) return;
    setWeather([]);
    request("weather.list").then((r) => setWeather(r?.presets ?? [])).catch(() => setWeather([]));
  }, [entry?.picker, caps.fxmaster]);

  const setField = (f, raw) => onChange(action, setPickerField(action, p, f, raw), null);
  const capture = async () => {
    let weatherActive = [];
    if (entry.capture === "weather") {
      try { weatherActive = (await request("weather.list"))?.active ?? []; } catch (e) { return toast(e.message, "error"); }
    }
    onChange(action, captureParams(entry.capture, state.value, p, { weatherActive }), null);
    toast("Recorded what's on now", "ok", 1200);
  };

  const options = entry?.picker
    ? pickerOptions(entry.picker, { state: s, params: p, weather, moods: deck.value?.moods ?? [] }).filter((o) => !pickQ || o.label.toLowerCase().includes(pickQ.toLowerCase()))
    : [];
  const visible = (c) => (!c.cap || caps[c.cap] || c === entry) && (!steps || stepAllowed(c));

  return (
    <div class="flex flex-col gap-5 min-w-0">
      <fieldset>
        <legend class="cap text-ink-2 mb-1.5">{label}</legend>
        <select class="inp" aria-label="Action" value={entry ? entryId(entry) : action} onChange={(e) => {
          const c = catalogById(e.currentTarget.value);
          if (c) onChange(c.action, actionDefaults(c), null);
        }}>
          {!action && <option value="" disabled>Choose an action…</option>}
          {CATALOG_GROUPS.map((g) => {
            const list = CATALOG.filter((c) => c.group === g && visible(c));
            return list.length ? (
              <optgroup key={g} label={g}>
                {list.map((c) => <option key={entryId(c)} value={entryId(c)}>{c.label}</option>)}
              </optgroup>
            ) : null;
          })}
          {!entry && action && <option value={action}>{action} (custom)</option>}
        </select>
      </fieldset>

      {entry?.picker && (
        <fieldset>
          <legend class="cap text-ink-2 mb-1.5">Choose {PICKER_NAME[entry.picker] ?? `a ${entry.picker}`}</legend>
          <input class="inp mb-2" type="search" aria-label={`Search: ${PICKER_NAME[entry.picker] ?? entry.picker}`} placeholder="Search" value={pickQ} onInput={(e) => setPickQ(e.currentTarget.value)} />
          <div class="ruled border border-rule rounded max-h-56 scroll-y">
            {options.length ? options.map((o, i) => (
              <button type="button" key={i} onClick={() => onChange(action, o.params, o.hint)} aria-pressed={!!o.on}
                class={`press w-full flex items-center gap-2 text-left px-3 min-h-11 ${o.on ? "bg-brass-soft font-semibold" : ""}`}>
                {o.icon && isImageIcon(o.icon) && <img src={thumb(o.icon, 28)} alt="" class="w-7 h-7 object-contain shrink-0" loading="lazy" />}
                <span class="truncate flex-1">{o.label}</span>
                {o.sub && <span class="text-sm text-ink-3 shrink-0">{o.sub}</span>}
                {o.on && <Check size={16} aria-hidden="true" />}
              </button>
            )) : <p class="p-3 text-ink-2">{PICKER_EMPTY[entry.picker] && !pickQ ? PICKER_EMPTY[entry.picker] : `Nothing to choose from${pickQ ? ` for “${pickQ}”` : " in this world"}.`}</p>}
          </div>
        </fieldset>
      )}

      {entry?.capture && (
        <div class="flex flex-wrap items-center gap-3">
          <Btn size="sm" disabled={entry.capture === "lights" && !s.scene?.id} onClick={capture}><Camera size={16} aria-hidden="true" />Use what's on now</Btn>
          <span class="text-sm text-ink-2">{captureNote(entry.capture, p)}</span>
        </div>
      )}

      {entry?.fields?.length > 0 && (
        <fieldset class="grid sm:grid-cols-2 gap-3">
          <legend class="cap text-ink-2 mb-1.5">Settings</legend>
          {entry.fields.map((f) => <ParamField key={f.key} field={action === "macro.execute" && f.key === "name" ? { ...f, label: p.id ? "Fallback macro name (keeps the picked macro)" : "Macro name" } : f} value={p[f.key]} onChange={(v) => setField(f, v)} />)}
        </fieldset>
      )}
    </div>
  );
}

export function ParamField({ field: f, value, onChange }) {
  const wide = f.type === "text" || f.type === "range";
  const label = <span class="text-sm text-ink-2">{f.label}</span>;
  if (f.type === "toggle3" || f.type === "bool") {
    const opts = f.type === "toggle3"
      ? [{ value: "toggle", label: "Toggle" }, { value: true, label: "On" }, { value: false, label: "Off" }]
      : [{ value: true, label: "Yes" }, { value: false, label: "No" }];
    const cur = f.type === "toggle3" ? (value === "toggle" || value == null ? "toggle" : !!value) : !!value;
    return <div class="flex flex-col gap-1.5">{label}<Segmented label={f.label} value={cur} onChange={onChange} options={opts} /></div>;
  }
  if (f.type === "select") {
    return (
      <label class={`flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`}>{label}
        <select class="inp" value={value ?? ""} onChange={(e) => onChange(e.currentTarget.value)}>
          {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    );
  }
  if (f.type === "range") {
    return (
      <label class="flex flex-col gap-1.5 sm:col-span-2">{label}
        <span class="flex items-center gap-3">
          <input type="range" min="0" max="1" step="0.05" class="flex-1 h-10" value={value ?? 0} onInput={(e) => onChange(e.currentTarget.value)} />
          <span class="num text-lg w-14 text-right">{Math.round((value ?? 0) * 100)}%</span>
        </span>
      </label>
    );
  }
  return (
    <label class={`flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`}>{label}
      <input class="inp" type={f.type === "number" ? "number" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} value={value ?? ""} onInput={(e) => onChange(e.currentTarget.value)} />
    </label>
  );
}
