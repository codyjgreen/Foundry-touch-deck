// Saving the deck layout, with undo. Shared by the Deck tab and anything that adds keys (Effects "Make key").
import { signal, effect } from "@preact/signals";
import { deck, toast } from "../store.js";
import { request } from "../net/socket.js";
import { moveItem, uid } from "./listops.js";

// Undo steps, newest last: { doc: the deck before this screen's edit, rev: the revision that edit produced }.
export const history = signal([]);
const HISTORY_MAX = 25;
// Undo belongs to one world's deck: a switch to another world's layout clears it.
let undoWorld;
effect(() => {
  const w = deck.value?.world ?? null;
  if (undoWorld !== undefined && w !== undoWorld) history.value = [];
  undoWorld = w;
});

/** Human text for a failed save (the relay sends codes like TOO_LARGE). */
export function saveErrorText(e) {
  if (e?.code === "TOO_LARGE" || e?.message === "TOO_LARGE") return "This layout is too big to save, so remove some image keys or pages.";
  if (e?.code === "INVALID_DECKS") return "That layout isn't valid, so it wasn't saved.";
  return e?.message || "Couldn't save the deck.";
}

/** Older decks (or imports) may repeat a key id within a list; the relay now refuses that, so re-id the repeats. */
function fixKeyIds(doc) {
  for (const list of [doc.hotbar ?? [], ...(doc.pages ?? []).map((p) => p?.buttons ?? [])]) {
    const seen = new Set();
    for (const b of list) {
      if (!b || typeof b !== "object" || b.id == null) continue;
      if (seen.has(b.id)) b.id = uid();
      seen.add(b.id);
    }
  }
  return doc;
}

export async function save(next) {
  try { deck.value = await request("deck.save", { doc: fixKeyIds(next) }); return true; }
  catch (e) {
    toast(saveErrorText(e), "error", 5000);
    if (e.code === "CONFLICT" || e.code === "WORLD_CHANGED") deck.value = await request("deck.get");
    return false;
  }
}

/** Apply fn to a copy of the deck and save it; the previous doc goes on the undo stack (only if the save worked). */
export async function mutate(fn) {
  const doc = deck.value;
  const next = structuredClone(doc);
  fn(next);
  const ok = await save(next);
  if (ok) history.value = [...history.value, { doc, rev: deck.value.rev }].slice(-HISTORY_MAX);
  return ok;
}

export async function undo() {
  const step = history.value.at(-1);
  if (!step) return;
  // Another screen saved since this edit: putting back an old copy would wipe its change too.
  if (deck.value.rev !== step.rev) {
    history.value = [];
    toast("The deck was changed on another screen since your last edit, so Undo is off for now.", "info", 5000);
    return;
  }
  history.value = history.value.slice(0, -1);
  if (await save({ ...structuredClone(step.doc), rev: deck.value.rev })) {
    // The undo itself made a new revision: keep the remaining steps valid for it.
    const n = history.value.length;
    if (n) history.value = [...history.value.slice(0, -1), { ...history.value[n - 1], rev: deck.value.rev }];
    toast("Undone", "info", 1200);
  }
}

/** A toast with an Undo button, for deck changes the GM may want back straight away. */
export function toastUndo(text, kind = "ok", ms = 6000) {
  // The button undoes this edit only: if it was already undone (or newer edits came after), it says so.
  const rev = history.value.at(-1)?.rev;
  toast(text, kind, ms, { label: "Undo", run: () => (rev != null && history.value.at(-1)?.rev === rev ? undo() : toast("That change was already undone or edited again. Use Undo in the edit toolbar.", "info", 3500)) });
}

export { moveItem, uid };

/** Put a key on a page (or the pinned hotbar with pageId "__hotbar"). */
export function addKey(pageId, button) {
  return mutate((d) => {
    const list = pageId === "__hotbar" ? d.hotbar : (d.pages.find((p) => p.id === pageId) ?? d.pages[0])?.buttons;
    if (list) list.push({ ...button, id: button.id ?? uid() });
  });
}
