// Small pure list helpers (no store import, so node tests can use them).

/** Move an item within a list (pages, keys) in place. Out-of-range moves do nothing. Returns the list. */
export function moveItem(list, from, to) {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list;
}

/** Short random id for pages, keys and moods. */
export const uid = () => Math.random().toString(36).slice(2, 9);
