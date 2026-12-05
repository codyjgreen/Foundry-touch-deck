import { useEffect, useRef, useState } from "preact/hooks";
import { useMemo } from "preact/hooks";
import { toasts } from "../store.js";
import { sanitizeHtml } from "../lib/sanitize.js";
import { thumb } from "../lib/thumb.js";
export { thumb };

/** Tap does one thing, press-and-hold (~0.45 s) another. Spread `handlers` on a button. */
export function useTapHold({ onTap, onHold, ms = 450 }) {
  const timer = useRef(null);
  const held = useRef(false);
  const [holding, setHolding] = useState(false);
  const cancel = () => { clearTimeout(timer.current); setHolding(false); };
  return {
    holding,
    handlers: {
      onPointerDown: () => {
        held.current = false;
        setHolding(true);
        timer.current = setTimeout(() => { held.current = true; setHolding(false); navigator.vibrate?.(25); onHold?.(); }, ms);
      },
      onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel,
      onContextMenu: (e) => e.preventDefault(), // iPad long-press would open the callout menu
      onClick: () => { if (!held.current) onTap?.(); held.current = false; },
    },
  };
}

// Full class strings so Tailwind can see them at build time.
export const COLORS = {
  slate: "bg-slate-700 border-slate-500",
  red: "bg-red-800 border-red-500",
  amber: "bg-amber-700 border-amber-400",
  emerald: "bg-emerald-800 border-emerald-500",
  sky: "bg-sky-800 border-sky-500",
  indigo: "bg-indigo-800 border-indigo-500",
  violet: "bg-violet-800 border-violet-500",
  pink: "bg-pink-800 border-pink-500",
  stone: "bg-stone-700 border-stone-500",
};
export const colorNames = Object.keys(COLORS);

export function Btn({ class: cls = "", tone = "slate", active, disabled, onClick, children, title, size = "md" }) {
  const sizes = { sm: "min-h-10 px-3 text-sm", md: "min-h-12 px-4", lg: "min-h-16 px-5 text-lg" };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      class={`press rounded-xl border font-medium ${sizes[size]} ${active ? "ring-2 ring-amber-300 " : ""}${COLORS[tone] ?? COLORS.slate} disabled:opacity-40 ${cls}`}
    >
      {children}
    </button>
  );
}

export function Segmented({ value, options, onChange, class: cls = "" }) {
  return (
    <div class={`inline-flex rounded-xl bg-slate-900 border border-slate-700 p-1 gap-1 ${cls}`}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          class={`press rounded-lg px-3 min-h-10 text-sm font-semibold ${value === o.value ? (o.activeClass ?? "bg-amber-500 text-black") : "text-slate-300"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Slider that only sends on release (plus throttled live updates while dragging). */
export function Slider({ value, min = 0, max = 1, step = 0.05, onCommit, onLive, label }) {
  const [v, setV] = useState(value);
  const dragging = useRef(false);
  const last = useRef(0);
  useEffect(() => { if (!dragging.current) setV(value); }, [value]);
  return (
    <label class="flex items-center gap-3 w-full">
      {label && <span class="text-sm text-slate-400 w-24 shrink-0">{label}</span>}
      <input
        type="range" min={min} max={max} step={step} value={v}
        class="w-full h-10 accent-amber-500"
        style={{ touchAction: "pan-y" }}
        onPointerDown={() => { dragging.current = true; }}
        onInput={(e) => {
          const n = Number(e.currentTarget.value);
          setV(n);
          if (onLive && Date.now() - last.current > 150) { last.current = Date.now(); onLive(n); }
        }}
        onChange={(e) => { dragging.current = false; onCommit?.(Number(e.currentTarget.value)); }}
      />
      <span class="tabular-nums w-12 text-right text-slate-300">{Math.round(v * 100)}%</span>
    </label>
  );
}

export function Drawer({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  if (!open) return null;
  return (
    <div class="fixed inset-0 z-40 flex justify-end" onClick={onClose}>
      <div class="absolute inset-0 bg-black/60" />
      <div
        class={`relative h-full w-full ${wide ? "max-w-3xl" : "max-w-xl"} bg-[#11141b] border-l border-slate-700 flex flex-col safe-top`}
        onClick={(e) => e.stopPropagation()}
      >
        <div class="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
          <h2 class="text-lg font-semibold flex-1 truncate">{title}</h2>
          <Btn size="sm" onClick={onClose}>Close</Btn>
        </div>
        <div class="scroll-y flex-1 p-4 safe-bottom">{children}</div>
      </div>
    </div>
  );
}

export function Toasts() {
  const tone = { ok: "bg-emerald-700", error: "bg-red-700", info: "bg-slate-700" };
  return (
    <div class="fixed top-0 inset-x-0 z-50 flex flex-col items-center gap-2 pt-3 pointer-events-none safe-top">
      {toasts.value.map((t) => (
        <div key={t.id} class={`${tone[t.kind] ?? tone.info} px-4 py-2 rounded-xl shadow-lg text-sm max-w-[90vw]`}>{t.text}</div>
      ))}
    </div>
  );
}

export function Empty({ children }) {
  return <div class="text-slate-500 text-center py-10 px-4">{children}</div>;
}

export function Section({ title, right, children }) {
  return (
    <section class="mb-6">
      <div class="flex items-center gap-2 mb-2">
        <h3 class="text-xs uppercase tracking-wider text-slate-400 font-semibold flex-1">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

/** `size` = rendered CSS px of the longest side (enables thumbnails). */
export function Img({ src, size, class: cls = "", alt = "" }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <div class={`bg-slate-800 ${cls}`} />;
  return <img src={thumb(src, size)} alt={alt} class={`object-cover ${cls}`} onError={() => setBad(true)} loading="lazy" decoding="async" draggable={false} />;
}

/** Renders Foundry HTML and turns inline rolls / content links into deck actions. */
export function FoundryHtml({ html, onRoll, onLink, class: cls = "" }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handler = (e) => {
      const roll = e.target.closest?.("a.inline-roll, .inline-roll");
      if (roll && onRoll) {
        e.preventDefault();
        const formula = roll.dataset.formula ?? roll.textContent.trim();
        return onRoll(formula, roll.dataset.flavor ?? roll.title ?? "");
      }
      const link = e.target.closest?.("[data-uuid]");
      if (link && onLink) { e.preventDefault(); return onLink(link.dataset.uuid, link.textContent.trim()); }
      const a = e.target.closest?.("a[href]");
      if (a) { e.preventDefault(); window.open(a.href, "_blank", "noopener"); }
    };
    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [onRoll, onLink]);
  const clean = useMemo(() => sanitizeHtml(html), [html]);
  return <div ref={ref} class={`prose-fvtt ${cls}`} dangerouslySetInnerHTML={{ __html: clean }} />;
}
