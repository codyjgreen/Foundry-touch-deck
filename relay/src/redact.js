// Replace network addresses in text that may be shown or shared (relay events, debug reports) with
// "[address]". Clock times (14:03:07) and three-part versions (0.13.6) are kept. Pure; also used by the web app.

const V4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

/** Is this token an IPv4 or IPv6 address (with or without the ::ffff: prefix)? */
export function isAddress(token) {
  const t = token.replace(/^::ffff:/i, "");
  if (V4.test(t)) return true;
  if (!t.includes(":") || !/^[0-9a-f:]+$/i.test(t)) return false;
  const colons = t.split(":").length - 1;
  // IPv6 has "::" or at least three colons; a clock time has two.
  return t.includes("::") || colons >= 3;
}

export function redactAddresses(text) {
  // Runs of address characters that aren't part of a longer word ("std::vector" is left alone).
  return String(text).replace(/(?<![\w.:])[0-9a-f:.]+(?![\w])/gi, (run) => {
    const m = run.match(/^(.*?)([.:]*)$/); // keep a sentence's trailing full stop or colon
    const core = m[1], tail = m[2];
    if (core && isAddress(core)) return `[address]${tail}`;
    // "::1" ends in a digit but starts with colons: try the whole run too.
    return isAddress(run) ? "[address]" : run;
  });
}
