// PIN login -> signed, expiring session tokens (HMAC-SHA256). No database needed.
import crypto from "node:crypto";

const b64 = (s) => Buffer.from(s).toString("base64url");

export function createAuth({ pin, bridgeSecret, sessionKey, sessionDays }) {
  const sign = (payload) => crypto.createHmac("sha256", sessionKey).update(payload).digest("base64url");
  const safeEqual = (a, b) => {
    const ab = Buffer.from(String(a)), bb = Buffer.from(String(b));
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
  };

  // Simple per-IP throttle for PIN guesses: 5 failures -> locked for 60s (doubling).
  const failures = new Map();
  function throttled(ip) {
    const f = failures.get(ip);
    return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0;
  }
  function fail(ip) {
    const f = failures.get(ip) ?? { count: 0, until: 0, penalty: 30_000 };
    f.count++;
    if (f.count >= 5) { f.penalty *= 2; f.until = Date.now() + f.penalty; f.count = 0; }
    failures.set(ip, f);
  }

  return {
    /** @returns {{ok:true, session:string} | {ok:false, error:string, retryAfter?:number}} */
    login(inputPin, ip, deviceName = "deck") {
      const wait = throttled(ip);
      if (wait) return { ok: false, error: "THROTTLED", retryAfter: wait };
      if (!safeEqual(inputPin, pin)) { fail(ip); return { ok: false, error: "BAD_PIN" }; }
      failures.delete(ip);
      const exp = Date.now() + sessionDays * 86_400_000;
      const payload = b64(JSON.stringify({ r: "deck", d: String(deviceName).slice(0, 40), exp }));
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
        return { device: data.d, exp: data.exp };
      } catch { return null; }
    },
    verifyBridge(secret) { return safeEqual(secret ?? "", bridgeSecret); },
    bridgeSecret: () => bridgeSecret,
  };
}
