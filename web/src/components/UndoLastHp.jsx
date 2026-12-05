// "Undo: Goblin Boss −7": the last HP change stays undoable for two minutes, not just while its toast shows.
import { useEffect, useState } from "preact/hooks";
import { Undo2 } from "lucide-preact";
import { lastDamageUndo } from "../lib/groupDamage.js";
import { undoDamage } from "../lib/damage.js";
import { Btn } from "./ui.jsx";

const KEEP_MS = 2 * 60_000;

export function UndoLastHp({ class: cls = "" }) {
  const [, tick] = useState(0);
  const u = lastDamageUndo.value;
  const live = u && Date.now() - u.at < KEEP_MS;
  // Re-check once the two minutes are up, so the button goes away by itself.
  useEffect(() => {
    if (!live) return undefined;
    const t = setTimeout(() => tick((n) => n + 1), KEEP_MS - (Date.now() - u.at) + 50);
    return () => clearTimeout(t);
  }, [u?.at]);
  if (!live) return null;
  return (
    <Btn size="sm" class={`max-w-full ${cls}`} onClick={() => undoDamage(u.undoId)} title={`Undo: ${u.full ?? u.label}`} aria-label={`Undo the last HP change: ${u.label}`}>
      <Undo2 size={16} aria-hidden="true" /><span class="truncate max-w-[14rem]">Undo: {u.label}</span>
    </Btn>
  );
}
