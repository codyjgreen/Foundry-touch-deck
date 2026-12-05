// Readable names for Sequencer database paths (JB2A and friends).
/** "jb2a.healing_generic.200px.red" → "Healing generic · red" (sizes like 200px dropped; the full path stays in the tooltip). */
export const pretty = (path) => {
  const parts = String(path).split(".").slice(1).map((p) => p.replace(/_/g, " ").trim()).filter((p) => p && !/^\d+px$/i.test(p));
  if (!parts.length) return String(path);
  const [head, ...rest] = parts;
  return [head.charAt(0).toUpperCase() + head.slice(1), ...rest].join(" · ");
};
