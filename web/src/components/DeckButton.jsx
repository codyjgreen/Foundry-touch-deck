import { useRef, useState } from "preact/hooks";
import { COLORS, thumb, HOLD_MS } from "./ui.jsx";
import { consumeRollPrefs, toast, partyResults, act, deck, state } from "../store.js";
import { actNow } from "../lib/optimistic.js";
import { toastWithUndo } from "../lib/damage.js";
import { liveStatus, needsHold } from "../lib/live.js";
import { iconFor, isImageIcon } from "../lib/icons.js";
import { prepParams, usesRollPrefs, sequenceToast, partyRollResults } from "../lib/sequence.js";
import { moodSequence } from "../lib/mood.js";

// Page keys scale with their cell (the grid cell is a size container): bigger glyph and label on big screens.
// Small keys (three across on a narrow phone) shrink the glyph and the label a little so a
// two-line label still fits under the glyph; keys from about 125px up look as they always did.
const BIG_GLYPH = { width: "clamp(28px, 32cqi, 80px)", height: "clamp(28px, 32cqi, 80px)" };
const BIG_LABEL = { fontSize: "clamp(13px, max(min(15px, 15cqi), 8cqi), 20px)" };

/** Deck-only actions become module actions here: a mood key is compiled into one sequence.run. */
function compileKey(b) {
  if (b.action !== "mood.apply") return { action: b.action, params: b.params ?? {} };
  const mood = (deck.value?.moods ?? []).find((m) => m.id === b.params?.moodId);
  if (!mood) return null;
  return { action: "sequence.run", params: moodSequence(mood, { sceneId: state.value.scene?.id ?? null }), label: mood.name };
}

export async function runButton(b) {
  const compiled = compileKey(b);
  if (!compiled) { toast("That mood no longer exists. Edit the key to pick another.", "error", 4000); return undefined; }
  const { action } = compiled;
  // Band Adv./Disadv. and who-sees-rolls, consumed once per press (party rolls: only what the key leaves empty).
  const prefs = usesRollPrefs(action, compiled.params) ? consumeRollPrefs() : null;
  const params = prepParams(action, compiled.params, prefs);
  if (action === "sequence.run") {
    navigator.vibrate?.(8);
    const r = await act(action, params);
    if (r) {
      const t = sequenceToast(r, compiled.label ?? b.label);
      toast(t.text, t.kind, t.kind === "ok" ? 1800 : 5000);
      const results = partyRollResults(r);
      if (results) partyResults.value = { label: b.label, results, at: Date.now() };
    }
    return r;
  }
  // HP and condition keys answer with an Undo button (a mis-tap on a busy fight is easy); the rest with a short toast.
  const undoable = action === "actor.hp" || action === "actor.condition";
  const result = await actNow(action, params, undoable ? {} : { success: b.label });
  if (undoable && result) {
    const n = result.count ?? result.changed?.length;
    const what = action === "actor.condition" ? `${b.label}${result.on === false ? " off" : ""}${n > 1 ? ` (${n})` : ""}` : `${b.label}${result.value != null && result.max != null ? ` → ${result.value}/${result.max}` : ""}`;
    toastWithUndo(what, action, result); // a plain short toast when there's nothing to undo
  }
  // A secret party roll is only useful if the GM sees the numbers: open them in a drawer.
  if (action === "party.roll" && result?.results) partyResults.value = { label: b.label, results: result.results, at: Date.now() };
  return result;
}

/** Tap runs; destructive keys need a press-and-hold (a ring fills while holding). */
function usePress({ hold, onFire, disabled }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef(null);
  const fired = useRef(false);
  const start = (e) => {
    if (disabled || !hold) return;
    fired.current = false;
    setHolding(true);
    timer.current = setTimeout(() => { fired.current = true; setHolding(false); navigator.vibrate?.(20); onFire(); }, HOLD_MS);
    if (e.pointerId != null) e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const cancel = () => { clearTimeout(timer.current); setHolding(false); };
  const click = () => {
    if (disabled) return;
    if (!hold) return onFire();
    if (!fired.current) toast("Keep holding to confirm", "info", 1400);
  };
  // Keyboard: hold Enter or Space the same way as a finger. Swallow the key so it doesn't also "click".
  const isKey = (e) => hold && (e.key === "Enter" || e.key === " ");
  const keyDown = (e) => { if (!isKey(e)) return; e.preventDefault(); if (!e.repeat) start(e); };
  const keyUp = (e) => {
    if (!isKey(e)) return;
    e.preventDefault();
    if (!fired.current) toast("Keep holding to confirm", "info", 1400);
    cancel();
  };
  return { holding, handlers: { onPointerDown: start, onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel, onClick: click, onKeyDown: keyDown, onKeyUp: keyUp, onBlur: cancel } };
}

export function DeckButton({ button: b, compact, editing, onEdit, otherScene = false, preview = false }) {
  const live = otherScene ? {} : liveStatus(b);
  const hold = !editing && !preview && !otherScene && needsHold(b);
  // In flight: further presses are ignored at once; the key dims only if the answer takes a moment
  // (quick optimistic toggles never flicker).
  const running = useRef(false);
  const [slow, setSlow] = useState(false);
  const fire = async () => {
    if (editing) return onEdit?.(b);
    if (preview || otherScene || running.current || !b.action) return;
    running.current = true;
    const t = setTimeout(() => setSlow(true), 250);
    try { await runButton(b); } finally { clearTimeout(t); running.current = false; setSlow(false); }
  };
  const { holding, handlers } = usePress({ hold, disabled: preview || otherScene, onFire: fire });
  const cls = COLORS[b.color] ?? COLORS.slate;
  const icon = b.icon || live.img;
  const isImg = isImageIcon(icon);
  const Glyph = iconFor(icon);
  const hpPct = live.hp?.[1] ? Math.max(0, Math.min(1, live.hp[0] / live.hp[1])) : null;
  // Live state reads without colour too: a brass frame plus an "On" tag; off keys use a neutral tag; missing ones go dashed.
  const on = live.on === true, mixed = live.on === "mixed";
  const frame = on ? "ring-[3px] ring-brass ring-offset-2 ring-offset-ground" : mixed ? "ring-2 ring-brass/60 ring-offset-2 ring-offset-ground" : "";

  const tag = (text, c) => <span class={`absolute top-1 right-1 num text-xs leading-none px-1.5 py-1 rounded-[3px] pointer-events-none ${c}`}>{text}</span>;

  return (
    <button
      type="button"
      {...(editing ? { onClick: () => onEdit?.(b) } : handlers)}
      aria-pressed={live.on === true || live.on === false ? live.on : undefined}
      aria-busy={slow || undefined}
      aria-disabled={(!editing && (preview || otherScene)) || undefined}
      aria-label={`${b.label}${otherScene ? ", on another scene" : ""}${on ? `, ${live.tag ?? "on"}` : live.on === false ? `, ${live.sub ?? "off"}` : ""}${hold ? ", hold to confirm" : ""}`}
      class={`press relative overflow-hidden rounded border ${cls} ${frame} flex flex-col items-center justify-center text-center font-semibold select-none
        ${compact ? "min-w-24 h-14 px-2 text-sm shrink-0" : "w-full aspect-square p-2 text-[15px]"}
        ${editing ? "outline-2 outline-solid outline-offset-2 outline-brass-text" : ""} ${slow ? "opacity-60" : ""} ${live.missing ? "border-dashed opacity-70" : ""} ${otherScene && !editing ? "opacity-75" : ""}`}
    >
      {isImg ? (
        <img src={thumb(icon, compact ? 28 : 96)} alt="" decoding="async"
          class={`${compact ? "w-7 h-7" : live.hp ? "w-3/5 h-3/5 rounded" : "w-1/2 h-1/2"} object-contain pointer-events-none`} draggable={false} />
      ) : Glyph ? (
        <Glyph size={compact ? 22 : 40} strokeWidth={1.75} class="pointer-events-none shrink-0" aria-hidden="true" style={compact ? undefined : BIG_GLYPH} />
      ) : icon ? (
        <span class={`${compact ? "text-xl" : "text-4xl"} leading-none pointer-events-none`} aria-hidden="true">{icon}</span>
      ) : null}
      <span class={`${compact ? "mt-0.5" : "mt-2"} leading-tight line-clamp-2 pointer-events-none`} style={compact ? undefined : BIG_LABEL}>{b.label}</span>
      {live.sub && !compact && <span class="text-xs font-medium opacity-80 truncate max-w-full pointer-events-none">{live.sub}</span>}
      {live.badge && <span class="absolute top-1 left-1 num text-xs leading-none bg-black/45 text-white rounded-[3px] px-1.5 py-1 pointer-events-none">{live.badge}</span>}
      {editing && !compact ? null : live.current ? tag("Turn", "bg-ox text-ox-ink") : on && !compact ? tag(live.tag ?? "On", "bg-brass text-brass-ink max-w-[calc(100%-0.5rem)] truncate") : live.on === false && b.action !== "door.set" ? tag("Off", "bg-leaf-3 text-ink") : null}
      {hpPct != null && (
        <span class="absolute inset-x-0 bottom-0 h-2 bg-black/50 pointer-events-none">
          <span class={`block h-full ${hpPct > 0.5 ? "bg-ok" : hpPct > 0.25 ? "bg-warn" : "bg-bad"}`} style={{ width: `${hpPct * 100}%` }} />
        </span>
      )}
      {hold && (
        <span class="absolute inset-0 pointer-events-none" style={{
          background: holding ? "color-mix(in srgb, currentColor 20%, transparent)" : "transparent",
          clipPath: holding ? "inset(0 0 0 0)" : "inset(100% 0 0 0)",
          transition: holding ? `clip-path ${HOLD_MS}ms linear` : "none",
        }} />
      )}
      {hold && !compact && <span class="absolute bottom-1 right-1.5 cap text-xs pointer-events-none">Hold</span>}
      {live.missing && !editing && tag("Missing", "bg-leaf-3 text-ink-2")}
      {otherScene && !editing && tag("Other scene", "bg-leaf-3 text-ink")}
      {editing && !compact && <span class="absolute top-1 right-1 cap text-xs bg-brass text-brass-ink rounded-[3px] px-1.5 py-0.5">Edit</span>}
    </button>
  );
}

/** A plain button that requires press-and-hold (for destructive actions in views). */
export function HoldButton({ onConfirm, children, class: cls = "", tone = "red" }) {
  const { holding, handlers } = usePress({ hold: true, onFire: onConfirm });
  return (
    <button type="button" {...handlers}
      class={`press relative overflow-hidden inline-flex items-center justify-center rounded border font-semibold min-h-11 px-3 text-sm select-none ${COLORS[tone] ?? COLORS.red} ${cls}`}>
      <span class="absolute inset-0 pointer-events-none" style={{
        background: "color-mix(in srgb, currentColor 24%, transparent)",
        clipPath: holding ? "inset(0 0 0 0)" : "inset(0 100% 0 0)",
        transition: holding ? `clip-path ${HOLD_MS}ms linear` : "none",
      }} />
      <span class="relative inline-flex items-center gap-1.5">{children}</span>
    </button>
  );
}
