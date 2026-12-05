// Saving the deck layout, with undo. Shared by the Deck tab and anything that adds keys (Effects "Make key").
import { signal } from "@preact/signals";
import { deck, toast } from "../store.js";
import { request } from "../net/socket.js";
import { moveItem, uid } from "./listops.js";

export const history = signal([]); // previous deck docs, newest last
const HISTORY_MAX = 25;

/** Human text for a failed save (the relay sends codes like TOO_LARGE). */
export function saveErrorText(e) {
  if (e?.code === "TOO_LARGE" || e?.message === "TOO_LARGE") return "This layout is too big to save, so remove some image keys or pages.";
  if (e?.code === "INVALID_DECKS") return "That layout isn't valid, so it wasn't saved.";
  return e?.message || "Couldn't save the deck.";
}

export async function save(next) {
  try { deck.value = await request("deck.save", { doc: next }); return true; }
  catch (e) {
    toast(saveErrorText(e), "error", 5000);
    if (e.code === "CONFLICT") deck.value = await request("deck.get");
    return false;
  }
}

/** Apply fn to a copy of the deck and save it; the previous doc goes on the undo stack (only if the save worked). */
export async function mutate(fn) {
  const doc = deck.value;
  const next = structuredClone(doc);
  fn(next);
  const ok = await save(next);
  if (ok) history.value = [...history.value, doc].slice(-HISTORY_MAX);
  return ok;
}

export async function undo() {
  const prev = history.value.at(-1);
  if (!prev) return;
  history.value = history.value.slice(0, -1);
  if (await save({ ...structuredClone(prev), rev: deck.value.rev })) toast("Undone", "info", 1200);
}

/** A toast with an Undo button, for deck changes the GM may want back straight away. */
export function toastUndo(text, kind = "ok", ms = 6000) {
  toast(text, kind, ms, { label: "Undo", run: undo });
}

export { moveItem, uid };

/** Put a key on a page (or the pinned hotbar with pageId "__hotbar"). */
export function addKey(pageId, button) {
  return mutate((d) => {
    const list = pageId === "__hotbar" ? d.hotbar : (d.pages.find((p) => p.id === pageId) ?? d.pages[0])?.buttons;
    if (list) list.push({ ...button, id: button.id ?? uid() });
  });
}
