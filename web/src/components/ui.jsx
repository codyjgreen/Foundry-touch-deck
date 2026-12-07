import { createPortal } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useMemo } from "preact/hooks";
import { toasts } from "../store.js";
import { sanitizeHtml } from "../lib/sanitize.js";
import { thumb, originalSrc } from "../lib/thumb.js";
import { openImage } from "./ImageViewer.jsx";
import { X, ChevronDown, ImageOff } from "lucide-preact";
import { ICONS, ICON_NAMES, iconFor } from "../lib/icons.js";
export { thumb };

/** Tap does one thing, press-and-hold (~0.45 s) another. Spread `handlers` on a button. */
/** One hold length for every press-and-hold in the app (confirm keys, hold-to-target). */
export const HOLD_MS = 500;

export function useTapHold({ onTap, onHold, ms = HOLD_MS }) {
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

// Full class strings so Tailwind can see them at build time. Key faces of the GM screen:
// plain stock, the oxblood second ink, brass, and a few print inks for user-coloured keys.
export const COLORS = {
  slate: "bg-leaf-2 border-rule-strong text-ink",
  red: "bg-ox border-ox text-ox-ink", // the accent: the one primary action in a group
  damage: "bg-bad-fill border-bad-fill text-white", // taking HP: same meaning in every theme pack
  amber: "bg-brass border-brass text-brass-ink",
  emerald: "bg-ok-fill border-ok-fill text-white",
  sky: "bg-info-fill border-info-fill text-white",
  indigo: "bg-indigo-fill border-indigo-fill text-white",
  violet: "bg-magic-fill border-magic-fill text-white",
  pink: "bg-pink-fill border-pink-fill text-white",
  stone: "bg-leaf-3 border-rule-strong text-ink",
};
export const colorNames = Object.keys(COLORS);

export function Btn({ class: cls = "", tone = "slate", active, disabled, onClick, children, title, size = "md", type = "button", ...rest }) {
  const sizes = { sm: "min-h-11 px-3 text-sm gap-1.5", md: "min-h-11 px-4 gap-2", lg: "min-h-14 px-5 text-lg gap-2" };
  // While the action a tap started is still on its way (onClick returned a promise), the button shows
  // it and ignores more taps: on slow Wi-Fi a second "Next turn" would otherwise skip someone.
  const [busy, setBusy] = useState(false);
  const click = onClick && ((e) => {
    const r = onClick(e);
    if (r && typeof r.then === "function") { setBusy(true); Promise.resolve(r).finally(() => setBusy(false)); }
  });
  return (
    <button
      {...rest}
      type={type}
      title={title}
      aria-pressed={active == null ? undefined : !!active}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={click}
      class={`press inline-flex items-center justify-center rounded border font-semibold ${sizes[size] ?? sizes.md} ${COLORS[tone] ?? COLORS.slate} ${active ? "ring-2 ring-brass ring-offset-1 ring-offset-leaf " : ""}${busy ? "opacity-60 pointer-events-none " : ""}disabled:bg-leaf-2 disabled:border-rule disabled:text-ink-3 disabled:pointer-events-none ${cls}`}
    >
      {children}
    </button>
  );
}

/**
 * A row that scrolls sideways: fades the edge(s) that hide more content, so it's clear there's more.
 * Returns a ref for the scrolling element (needs the `edge-fade` class).
 */
export function useEdgeFade(deps = []) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const upd = () => {
      const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      const v = `${l ? "l" : ""}${r ? "r" : ""}`;
      if (v) el.dataset.fade = v; else delete el.dataset.fade;
    };
    upd();
    el.addEventListener("scroll", upd, { passive: true });
    const ro = new ResizeObserver(upd); ro.observe(el);
    const mo = new MutationObserver(upd); mo.observe(el, { childList: true, subtree: true });
    return () => { el.removeEventListener("scroll", upd); ro.disconnect(); mo.disconnect(); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps -- re-attach when the strip appears
  return ref;
}

/** Scroll a sideways strip (only sideways, never the page) so its selected tab is in view, when `key` changes. */
export function useRevealSelected(ref, key) {
  useEffect(() => {
    const el = ref.current;
    const on = el?.querySelector('[aria-selected="true"]');
    if (!on) return;
    const l = on.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft, r = l + on.offsetWidth;
    if (l < el.scrollLeft) el.scrollLeft = l - 16;
    else if (r > el.scrollLeft + el.clientWidth) el.scrollLeft = r - el.clientWidth + 16;
  }, [key]);
}

/** Segmented control. `variant="band"` sits on the oxblood header band. `scroll`: may scroll sideways on narrow screens. */
export function Segmented({ value, options, onChange, class: cls = "", variant, label, scroll = false }) {
  const band = variant === "band";
  const fadeRef = useEdgeFade();
  return (
    <div ref={scroll ? fadeRef : undefined} role="group" aria-label={label} class={`${scroll ? "flex max-w-full overflow-x-auto no-scrollbar edge-fade" : "inline-flex"} rounded p-0.5 gap-0.5 border ${band ? "border-ox-ink/35 bg-black/15" : "border-rule-strong bg-leaf-2"} ${cls}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            type="button"
            key={o.value}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            class={`press ${scroll ? "shrink-0 " : ""}rounded-[3px] px-3 min-h-11 min-w-11 text-sm font-semibold whitespace-nowrap ${on
              ? (band ? (o.bandClass ?? "bg-ox-ink text-ox") : (o.activeClass ?? "bg-ink text-leaf"))
              : band ? "text-ox-ink/85" : "text-ink-2"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The app's width in the same terms the CSS breakpoints use (16 = 1rem), so a script that picks a
 * layout by width agrees with the stylesheet when the Text size setting is above 100%.
 */
export function appWidth() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return (document.body.clientWidth || window.innerWidth) * 16 / rem;
}

/** A button that opens a short list of actions (closes on pick, outside tap or Esc). */
export function Menu({ label, icon: Icon, items, size = "sm" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const list = useRef(null);
  // The list opens under its button's left edge; on a narrow screen that can run past the right
  // edge, so slide it back until it fits (never past the left edge either).
  const [dx, setDx] = useState(0);
  useLayoutEffect(() => {
    if (!open) { setDx(0); return; }
    const r = list.current?.getBoundingClientRect();
    if (!r) return;
    const edge = 8, over = r.right - (document.documentElement.clientWidth - edge);
    if (over > 0) setDx(-Math.min(over, Math.max(0, r.left - edge)));
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); ref.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    ref.current?.querySelector("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  const move = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = [...ref.current.querySelectorAll("[role=menuitem]")];
    const i = list.indexOf(document.activeElement);
    list[(i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length]?.focus();
  };
  return (
    <div ref={ref} class="relative inline-block">
      <Btn size={size} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {Icon && <Icon size={16} aria-hidden="true" />}{label}<ChevronDown size={15} aria-hidden="true" />
      </Btn>
      {open && (
        <div ref={list} role="menu" aria-label={label} onKeyDown={move} style={dx ? { left: `${dx}px` } : undefined} class="absolute z-30 mt-1 min-w-60 max-w-[calc(100vw-1rem)] leaf shadow-[var(--shadow)] py-1">
          {items.filter(Boolean).map((it) => (
            <button type="button" role="menuitem" key={it.label} onClick={() => { setOpen(false); it.run(); }}
              class="press w-full flex items-center gap-2.5 px-3 min-h-11 text-left font-semibold hover:bg-leaf-2 focus:bg-leaf-2">
              {it.icon && <it.icon size={16} class="text-ink-2 shrink-0" aria-hidden="true" />}
              <span class="flex-1">{it.label}{it.note && <span class="block text-sm font-normal text-ink-2">{it.note}</span>}</span>
            </button>
          ))}
        </div>
      )}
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
      {label && <span class="text-sm text-ink-2 w-24 shrink-0">{label}</span>}
      <input
        type="range" min={min} max={max} step={step} value={v}
        class="w-full h-10"
        style={{ touchAction: "pan-y" }}
        onPointerDown={() => { dragging.current = true; }}
        onInput={(e) => {
          const n = Number(e.currentTarget.value);
          setV(n);
          if (onLive && Date.now() - last.current > 150) { last.current = Date.now(); onLive(n); }
        }}
        onChange={(e) => { dragging.current = false; onCommit?.(Number(e.currentTarget.value)); }}
      />
      <span class="num text-lg w-14 text-right">{Math.round(v * 100)}%</span>
    </label>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export function Drawer({ open, onClose, title, children, wide }) {
  const panel = useRef(null);
  useEffect(() => {
    if (!open) return;
    // A drawer is a dialog: focus moves into it, Tab stays inside it, and closing hands focus back
    // to whatever opened it (keyboards, switch controls and screen readers all rely on this).
    const opener = document.activeElement;
    const el = panel.current;
    if (el && !el.contains(document.activeElement)) el.querySelector("[data-drawer-close]")?.focus({ preventScroll: true });
    const k = (e) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !el) return;
      // Drawers can stack (a picker over an editor): only the top one keeps the focus.
      const all = document.querySelectorAll("[data-drawer]");
      if (all[all.length - 1] !== el) return;
      const stops = [...el.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
      if (!stops.length) return;
      const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
      if (!el.contains(at)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      if (opener?.isConnected && opener !== document.body) opener.focus?.({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  // Rendered at the end of <body>, so no panel's stacking context (sticky columns, transforms) can cover it.
  return createPortal(
    <div class="fixed inset-0 z-40 flex justify-end" onClick={onClose}>
      <div class="absolute inset-0 bg-black/55 drawer-fade" />
      <div
        ref={panel} data-drawer role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}
        class={`drawer-in relative h-full w-full ${wide ? "max-w-3xl" : "max-w-xl"} bg-leaf border-l border-rule-strong flex flex-col safe-top safe-right shadow-[var(--shadow)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div class="flex items-center gap-3 pl-4 pr-2 min-h-14 bg-ox text-ox-ink">
          <h2 class="cap text-xl flex-1 truncate">{title}</h2>
          <button type="button" data-drawer-close onClick={onClose} class="press inline-flex items-center gap-1.5 rounded min-h-11 px-3 font-semibold text-ox-ink hover:bg-black/15" aria-label="Close">
            <X size={20} aria-hidden="true" /> Close
          </button>
        </div>
        <div class="scroll-y flex-1 p-4 safe-bottom">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

const TOAST_TONE = { ok: "bg-ok-fill text-white", error: "bg-bad-fill text-white", info: "bg-ink text-leaf" };

function ToastRow({ toast: t, hold }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = t.kind === "error" && (hovered || focused);
  const close = () => {
    hold(t, false);
    toasts.value = toasts.value.filter((x) => x.id !== t.id);
  };
  useEffect(() => {
    if (t.kind !== "error") return;
    hold(t, paused);
    if (paused) return;
    const timer = setTimeout(close, 7000);
    return () => clearTimeout(timer);
  }, [paused, t.id]);
  return (
    <div
      class={`${TOAST_TONE[t.kind] ?? TOAST_TONE.info} toast-in pl-4 pr-1 py-1 rounded shadow-[var(--shadow)] font-semibold max-w-[min(40rem,100%)] flex items-center gap-2 pointer-events-auto`}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocusIn={() => setFocused(true)}
      onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
    >
      <span class="py-1.5">{t.text}</span>
      {t.action && (
        <button type="button" class="press shrink-0 rounded-[3px] border border-current px-3 min-h-11 cap text-sm hover:bg-black/15"
          onClick={() => { t.action.run(); close(); }}>{t.action.label}</button>
      )}
      <button type="button" class="press shrink-0 grid place-items-center min-w-11 min-h-11 rounded-[3px] hover:bg-black/15" aria-label="Dismiss" onClick={close}><X size={18} aria-hidden="true" /></button>
    </div>
  );
}

export function Toasts() {
  // Keep an error accessible while it has focus or is hovered, even if the store's timer ends.
  const [held, setHeld] = useState([]);
  const hold = (toast, keep) => setHeld((items) => {
    const exists = items.some((item) => item.id === toast.id);
    if (exists === keep) return items;
    return keep ? [...items, toast] : items.filter((item) => item.id !== toast.id);
  });
  const shown = new Map([...toasts.value, ...held].map((toast) => [toast.id, toast]));
  return (
    <div class="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex flex-col-reverse items-center gap-2 px-3 pointer-events-none" role="status" aria-live="polite">
      {[...shown.values()].sort((a, b) => a.id - b.id).map((t) => <ToastRow key={t.id} toast={t} hold={hold} />)}
    </div>
  );
}

/** Empty state: say what is missing and, when there is one, what to do next. */
export function Empty({ children, icon: Icon, title }) {
  return (
    <div class="flex flex-col items-center text-center gap-2 py-10 px-4 text-ink-2">
      {Icon && <Icon size={28} class="text-ink-3" aria-hidden="true" />}
      {title && <div class="cap text-lg text-ink">{title}</div>}
      <div class="max-w-md">{children}</div>
    </div>
  );
}

/** One leaf of the GM screen: a reversed bar with the title, then the panel. */
export function Section({ title, right, note, children, class: cls = "", pad = true }) {
  return (
    <section class={`leaf mb-4 ${cls}`}>
      <div class="bar flex-wrap gap-y-1.5">
        <h3 class="flex-1 min-w-0 truncate">{title}</h3>
        {note && <span class={`bar-note ${right ? "max-sm:hidden" : ""}`}>{note}</span>}
        {right && <div class="flex flex-wrap items-center gap-1.5 shrink-0 max-w-full normal-case tracking-normal font-sans text-ink">{right}</div>}
      </div>
      <div class={pad ? "p-3" : ""}>{children}</div>
    </section>
  );
}

/** `size` = rendered CSS px of the longest side (enables thumbnails). */
/**
 * A picture, or (when there's none or it fails) initials from `name` (or `alt`), or a quiet glyph: never an
 * empty box. `name` is for decoration beside a visible name; `alt` is announced. `blank` keeps the old empty fill.
 */
export function Img({ src, size, class: cls = "", alt = "", name = "", blank = false }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) {
    if (blank) return <div class={`bg-leaf-3 ${cls}`} aria-hidden="true" />;
    const initials = String(name || alt).replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
    return (
      <div class={`bg-leaf-3 text-ink-2 grid place-items-center overflow-hidden ${cls}`} role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : "true"}>
        {initials ? <span class="cap leading-none" style={{ fontSize: `${Math.max(11, Math.round((size ?? 40) * 0.36))}px` }}>{initials}</span> : <ImageOff size={Math.max(14, Math.round((size ?? 40) * 0.4))} />}
      </div>
    );
  }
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
      if (a) { e.preventDefault(); return window.open(a.href, "_blank", "noopener"); }
      // A picture in the text opens in the viewer at full size (the page shows a reading-width copy).
      const img = e.target.closest?.("img[data-zoom]");
      if (img) { e.preventDefault(); openImage({ src: originalSrc(img.getAttribute("src")), alt: img.getAttribute("alt") ?? "" }); }
    };
    const keys = (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("img[data-zoom]")) { e.preventDefault(); e.target.click(); }
    };
    el.addEventListener("click", handler);
    el.addEventListener("keydown", keys);
    return () => { el.removeEventListener("click", handler); el.removeEventListener("keydown", keys); };
  }, [onRoll, onLink]);
  const clean = useMemo(() => sanitizeHtml(html), [html]);
  // Pictures that aren't already a link become buttons for mouse, touch and keyboard alike.
  useEffect(() => {
    for (const img of ref.current?.querySelectorAll("img") ?? []) {
      if (img.closest("a, [data-uuid], .inline-roll")) continue;
      img.dataset.zoom = "";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", `${img.getAttribute("alt") || "Picture"}: open full size to zoom`);
      img.title = "Open full size to zoom";
    }
  }, [clean]);
  return <div ref={ref} class={`prose-fvtt ${cls}`} dangerouslySetInnerHTML={{ __html: clean }} />;
}

/** Lucide icon choices (plus None) for a key or a mood. */
export function IconGrid({ icons = ICON_NAMES, value, onChange }) {
  return (
    <div class="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1 max-h-52 scroll-y p-0.5">
      <button type="button" onClick={() => onChange("")} aria-pressed={!value} title="No icon"
        class={`press h-11 rounded border text-xs font-semibold ${!value ? "border-brass bg-brass-soft" : "border-rule bg-leaf-2 text-ink-2"}`}>None</button>
      {icons.map((n) => {
        const I = ICONS[n];
        const on = value === `lucide:${n}` || (!!value && iconFor(value) === I && !value.startsWith("lucide:"));
        return (
          <button type="button" key={n} title={n} aria-label={n} aria-pressed={on} onClick={() => onChange(`lucide:${n}`)}
            class={`press h-11 rounded border grid place-items-center ${on ? "border-brass bg-brass-soft" : "border-rule bg-leaf-2"}`}><I size={20} aria-hidden="true" /></button>
        );
      })}
    </div>
  );
}

/** Key colour swatches. */
export function ColorRow({ value, onChange }) {
  return (
    <div class="flex flex-wrap gap-2">
      {colorNames.map((c) => (
        <button type="button" key={c} onClick={() => onChange(c)} aria-label={c} aria-pressed={value === c}
          class={`press w-11 h-11 rounded border-2 ${COLORS[c]} ${value === c ? "ring-2 ring-brass ring-offset-2 ring-offset-leaf" : ""}`} />
      ))}
    </div>
  );
}
