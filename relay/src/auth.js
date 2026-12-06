// PIN login -> signed, expiring session tokens (HMAC-SHA256). No database needed.
import crypto from "node:crypto";
import fs from "node:fs";

const b64 = (s) => Buffer.from(s).toString("base64url");
/** Write a small JSON file atomically (temp file + rename), so a crash can't leave it half-written. */
function writeJsonAtomic(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function createAuth({ pin, bridgeSecret, sessionKey, sessionDays, revokedFile = null, gmFile = null }) {
  const sign = (payload) => crypto.createHmac("sha256", sessionKey).update(payload).digest("base64url");
  const safeEqual = (a, b) => {
    const ab = Buffer.from(String(a)), bb = Buffer.from(String(b));
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
  };

  // Simple per-IP throttle for PIN guesses: 5 failures -> locked for 60s (doubling).
  // Plus a global brake: >50 wrong PINs from anywhere in 10 minutes pauses all logins for a minute,
  // so rotating addresses doesn't help a guesser (a 6-digit PIN then takes years).
  const failures = new Map();
  let recent = []; // timestamps of failures from any address
  let globalUntil = 0;
  function throttled(ip) {
    if (globalUntil > Date.now()) return Math.ceil((globalUntil - Date.now()) / 1000);
    const f = failures.get(ip);
    return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0;
  }
  function fail(ip) {
    const t = Date.now();
    recent = recent.filter((x) => t - x < 600_000);
    recent.push(t);
    // Rolling budget: the history isn't emptied when the brake trips, so a guesser who waits it out
    // trips it again at once instead of getting a fresh 50 tries.
    if (recent.length > 50) globalUntil = t + 60_000;
    if (failures.size > 1000) for (const [k, v] of failures) if (v.until < t) failures.delete(k);
    const f = failures.get(ip) ?? { count: 0, until: 0, penalty: 30_000 };
    f.count++;
    if (f.count >= 5) { f.penalty *= 2; f.until = Date.now() + f.penalty; f.count = 0; }
    failures.set(ip, f);
  }

  // Signed-out sessions: their signature -> expiry. Kept on disk (when a file is given) so a sign-out
  // survives a relay restart; entries drop off once the token would have expired anyway.
  const revoked = new Map();
  try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(revokedFile, "utf8")))) if (v > Date.now()) revoked.set(k, v); } catch { /* none yet */ }
  const saveRevoked = () => {
    if (!revokedFile) return;
    for (const [k, v] of revoked) if (v < Date.now()) revoked.delete(k);
    try { writeJsonAtomic(revokedFile, Object.fromEntries(revoked)); }
    catch (e) { console.warn(`[auth] couldn't save signed-out screens (${e.message}); they stay signed out until the relay restarts`); }
  };

  // The GM screen: the one sign-in (by its signature) allowed to rename, re-profile or sign out other
  // screens. Claimed by typing the PIN again; kept on disk so it survives a restart.
  let gm = null;
  try { gm = JSON.parse(fs.readFileSync(gmFile, "utf8")).session ?? null; } catch { gm = null; }
  const saveGm = () => {
    if (!gmFile) return;
    try { writeJsonAtomic(gmFile, { session: gm }); }
    catch (e) { console.warn(`[auth] couldn't save the GM screen (${e.message}); it is kept until the relay restarts`); }
  };

  return {
    /** Check the PIN again for a sensitive step, with the same throttle as signing in. */
    confirmPin(inputPin, ip) {
      const wait = throttled(ip);
      if (wait) return { ok: false, error: "THROTTLED", retryAfter: wait };
      if (!safeEqual(String(inputPin ?? ""), pin)) { fail(ip); return { ok: false, error: "BAD_PIN" }; }
      failures.delete(ip);
      return { ok: true };
    },
    /** "<session id>|<tab key>" of the GM screen, or null. */
    gmScreen: () => gm,
    setGmScreen(id) { gm = id ?? null; saveGm(); },
    /** @returns {{ok:true, session:string} | {ok:false, error:string, retryAfter?:number}} */
    login(inputPin, ip, deviceName = "deck") {
      const wait = throttled(ip);
      if (wait) return { ok: false, error: "THROTTLED", retryAfter: wait };
      if (!safeEqual(inputPin, pin)) { fail(ip); return { ok: false, error: "BAD_PIN" }; }
      failures.delete(ip);
      const exp = Date.now() + sessionDays * 86_400_000;
      // n: a random nonce, so two sign-ins in the same millisecond from same-named devices never share a token.
      const payload = b64(JSON.stringify({ r: "deck", d: String(deviceName).slice(0, 40), exp, n: crypto.randomBytes(6).toString("base64url") }));
      return { ok: true, session: `${payload}.${sign(payload)}` };
    },
    /** @returns {null | {device:string, exp:number}} */
    verifySession(token) {
      if (typeof token !== "string") return null;
      const [payload, sig] = token.split(".");
      if (!payload || !sig || !safeEqual(sig, sign(payload))) return null;
      try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString());
        if (data.r !== "deck" || data.exp < Date.now()) return null;
        if (revoked.has(sig)) return null;
        return { device: data.d, exp: data.exp, id: sig };
      } catch { return null; }
    },
    /** Is this session (by id from verifySession) still good: not expired and not signed out? */
    stillValid(id, exp) { return !!id && !revoked.has(id) && (exp == null || exp > Date.now()); },
    /** Sign one session out for good (until it would have expired). `id` comes from verifySession. */
    revoke(id, exp) {
      if (!id) return;
      revoked.set(id, exp ?? Date.now() + sessionDays * 86_400_000);
      saveRevoked();
      if (gm === id || gm?.startsWith(`${id}|`)) { gm = null; saveGm(); }
    },
    verifyBridge(secret) { return safeEqual(secret ?? "", bridgeSecret); },
    bridgeSecret: () => bridgeSecret,
  };
}
