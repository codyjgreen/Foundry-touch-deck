import { useRef, useState } from "preact/hooks";
import { COLORS, thumb } from "./ui.jsx";
import { consumeRollPrefs, toast } from "../store.js";
import { actNow } from "../lib/optimistic.js";
import { liveStatus, needsHold } from "../lib/live.js";

const ROLL_ACTIONS = new Set(["roll.check", "roll.attack", "roll.formula"]);
const HOLD_MS = 550;

export function runButton(b) {
  const params = { ...(b.params ?? {}) };
  if (ROLL_ACTIONS.has(b.action)) Object.assign(params, consumeRollPrefs(), b.params ?? {});
  return actNow(b.action, params, { success: b.label });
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
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const cancel = () => { clearTimeout(timer.current); setHolding(false); };
  const click = () => {
    if (disabled) return;
    if (!hold) return onFire();
    if (!fired.current) toast("Hold to confirm", "info", 1200);
  };
  return { holding, handlers: { onPointerDown: start, onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel, onClick: click } };
}

export function DeckButton({ button: b, compact, editing, onEdit }) {
  const live = liveStatus(b);
  const hold = !editing && needsHold(b);
  const { holding, handlers } = usePress({ hold, disabled: false, onFire: () => (editing ? onEdit?.(b) : runButton(b)) });
  const cls = COLORS[b.color] ?? COLORS.slate;
  const icon = b.icon || live.img;
  const isImg = icon && /^(https?:|\/|data:image)/.test(icon);
  const hpPct = live.hp?.[1] ? Math.max(0, Math.min(1, live.hp[0] / live.hp[1])) : null;
  // State ring (Material Deck style): amber = on, half = mixed, dim = off.
  const ring = live.on === true ? "ring-4 ring-amber-300 shadow-[0_0_18px_rgba(251,191,36,.45)]"
    : live.on === "mixed" ? "ring-2 ring-amber-500/70" : "";
  const dim = live.on === false ? "opacity-60 saturate-50" : "";

  return (
    <button
      type="button"
      {...(editing ? { onClick: () => onEdit?.(b) } : handlers)}
      class={`press relative overflow-hidden rounded-2xl border-2 ${cls} ${ring} ${dim} flex flex-col items-center justify-center text-center font-semibold shadow-md select-none
        ${compact ? "min-w-24 h-16 px-2 text-xs shrink-0" : "aspect-square p-2 text-sm"}
        ${editing ? "outline-2 outline-dashed outline-amber-400/70" : ""} ${live.missing ? "border-dashed" : ""}`}
    >
      {isImg ? (
        <img src={thumb(icon, compact ? 28 : 96)} alt="" decoding="async"
          class={`${compact ? "w-7 h-7" : live.hp ? "w-3/5 h-3/5 rounded-xl" : "w-1/2 h-1/2"} object-contain pointer-events-none`} draggable={false} />
      ) : (
        <span class={`${compact ? "text-xl" : "text-4xl"} leading-none pointer-events-none`}>{icon || "◆"}</span>
      )}
      <span class={`${compact ? "mt-1" : "mt-2"} leading-tight line-clamp-2 pointer-events-none`}>{b.label}</span>
      {live.sub && !compact && <span class="text-[11px] font-normal opacity-80 truncate max-w-full pointer-events-none">{live.sub}</span>}
      {live.badge && <span class="absolute top-1 left-1.5 text-[10px] font-bold bg-black/50 rounded px-1 pointer-events-none">{live.badge}</span>}
      {live.current && <span class="absolute top-1 right-1.5 text-[10px] font-bold bg-amber-400 text-black rounded px-1 pointer-events-none">TURN</span>}
      {hpPct != null && (
        <span class="absolute inset-x-0 bottom-0 h-2 bg-black/60 pointer-events-none">
          <span class="block h-full" style={{ width: `${hpPct * 100}%`, background: `hsl(${Math.round(hpPct * 120)} 75% 45%)` }} />
        </span>
      )}
      {hold && (
        <span class="absolute inset-0 pointer-events-none rounded-2xl" style={{
          background: holding ? "rgba(255,255,255,.18)" : "transparent",
          clipPath: holding ? "inset(0 0 0 0)" : "inset(100% 0 0 0)",
          transition: holding ? `clip-path ${HOLD_MS}ms linear` : "none",
        }} />
      )}
      {hold && !compact && <span class="absolute bottom-1 right-1.5 text-[9px] opacity-60 pointer-events-none">hold</span>}
      {live.missing && !editing && <span class="absolute top-1 right-1.5 text-[10px] text-amber-300 pointer-events-none" title="Not found in this scene/world">?</span>}
      {editing && <span class="absolute top-1 right-2 text-amber-300 text-xs">✎</span>}
    </button>
  );
}

/** A plain button that requires press-and-hold (for destructive actions in views). */
export function HoldButton({ onConfirm, children, class: cls = "", tone = "red" }) {
  const { holding, handlers } = usePress({ hold: true, onFire: onConfirm });
  return (
    <button type="button" {...handlers}
      class={`press relative overflow-hidden rounded-xl border font-medium min-h-10 px-3 text-sm select-none ${COLORS[tone] ?? COLORS.red} ${cls}`}>
      <span class="absolute inset-0 pointer-events-none" style={{
        background: "rgba(255,255,255,.22)",
        clipPath: holding ? "inset(0 0 0 0)" : "inset(0 100% 0 0)",
        transition: holding ? `clip-path ${HOLD_MS}ms linear` : "none",
      }} />
      <span class="relative">{children}</span>
    </button>
  );
}
