import { COLORS } from "./ui.jsx";
import { act, consumeRollPrefs } from "../store.js";

const ROLL_ACTIONS = new Set(["roll.check", "roll.attack", "roll.formula"]);

export function runButton(b) {
  const params = { ...(b.params ?? {}) };
  if (ROLL_ACTIONS.has(b.action)) Object.assign(params, consumeRollPrefs(), b.params ?? {});
  return act(b.action, params, { success: b.label });
}

export function DeckButton({ button: b, compact, editing, onEdit }) {
  const cls = COLORS[b.color] ?? COLORS.slate;
  const isImg = b.icon && /^(https?:|\/|data:image)/.test(b.icon);
  return (
    <button
      type="button"
      onClick={() => (editing ? onEdit?.(b) : runButton(b))}
      class={`press relative rounded-2xl border-2 ${cls} flex flex-col items-center justify-center text-center font-semibold shadow-md
        ${compact ? "min-w-24 h-16 px-2 text-xs shrink-0" : "aspect-square p-2 text-sm"}
        ${editing ? "outline-2 outline-dashed outline-amber-400/70" : ""}`}
    >
      {isImg ? (
        <img src={b.icon} alt="" class={`${compact ? "w-7 h-7" : "w-1/2 h-1/2"} object-contain pointer-events-none`} draggable={false} />
      ) : (
        <span class={`${compact ? "text-xl" : "text-4xl"} leading-none pointer-events-none`}>{b.icon || "◆"}</span>
      )}
      <span class={`${compact ? "mt-1" : "mt-2"} leading-tight line-clamp-2 pointer-events-none`}>{b.label}</span>
      {editing && <span class="absolute top-1 right-2 text-amber-300 text-xs">✎</span>}
    </button>
  );
}
