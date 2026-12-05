// Status: is everything connected, are the versions from the same release, which modules were found,
// and why any key says "Missing". Opened from the connection dot in the header.
import { useEffect, useState } from "preact/hooks";
import { RefreshCw, CircleCheck, CircleAlert, CircleX, Check, Copy, Download, Trash2 } from "lucide-preact";
import { conn, bridge, state, deck, queued, activity, activityTick, toast } from "../store.js";
import { buildReport } from "../lib/report.js";
import { Segmented } from "./ui.jsx";
import { request } from "../net/socket.js";
import { liveStatus } from "../lib/live.js";
import { MODULE_NAMES, keyProblems, versionNotes } from "../lib/status.js";
import { Btn, Drawer } from "./ui.jsx";
import { ScreensSection } from "../premium/ScreensSection.jsx";
import { has } from "../lib/features.js";

/* global __APP_VERSION__ */
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : null;

function Row({ ok, label, value }) {
  const Icon = ok === true ? CircleCheck : ok === false ? CircleX : CircleAlert;
  return (
    <div class="flex items-center gap-3 px-3 py-2 min-h-11">
      <Icon size={18} class={ok === true ? "text-ok" : ok === false ? "text-bad" : "text-ink-3"} aria-hidden="true" />
      <span class="flex-1 text-ink-2">{label}</span>
      <span class="font-semibold text-right">{value}</span>
    </div>
  );
}

export function StatusPanel({ onClose }) {
  const [info, setInfo] = useState(null); // relay.info + measured round trip
  const load = async () => {
    const t0 = performance.now();
    try { const d = await request("relay.info"); setInfo({ ...d, ms: Math.round(performance.now() - t0) }); }
    catch (e) { setInfo({ error: e.message }); }
  };
  useEffect(() => { load(); }, []);
  const b = bridge.value;
  const s = state.value;
  const caps = Object.entries(s.capabilities ?? {}).filter(([k]) => MODULE_NAMES[k]);
  const problems = keyProblems(deck.value, s, liveStatus);
  const notes = versionNotes({ app: APP_VERSION, relay: info?.version, module: b.module });
  activityTick.value; // re-render when the log changes
  const [onlyProblems, setOnlyProblems] = useState(false);
  const entries = activity.entries.filter((x) => !onlyProblems || x.kind === "error" || x.kind === "app" || x.kind === "queue").slice(-80).reverse();
  const [busy, setBusy] = useState(false);
  /** Gather everything (relay log + Foundry details are fetched now) into one text report. */
  const report = async () => {
    const get = (a) => request(a).catch(() => null);
    const [relayLog, debug] = await Promise.all([get("relay.log"), b.online ? get("debug.info") : null]);
    return buildReport({
      app: APP_VERSION, browser: navigator.userAgent, screen: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`,
      conn: conn.value, bridge: b, relayInfo: info, relayLog, debug, problems, notes, activityText: activity.toText(),
    });
  };
  const copyReport = async () => {
    setBusy(true);
    try {
      const text = await report();
      try { await navigator.clipboard.writeText(text); toast("Debug report copied. Paste it into a bug report or a message.", "ok", 3500); }
      catch { download(text); toast("Couldn't copy here, so the report was downloaded instead.", "info", 3500); }
    } finally { setBusy(false); }
  };
  const download = (text) => {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: `touch-deck-report-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const downloadReport = async () => { setBusy(true); try { download(await report()); } finally { setBusy(false); } };
  return (
    <Drawer open onClose={onClose} title="Status">
      <section class="leaf mb-4" aria-label="Connection">
        <div class="bar flex items-center">Connection<Btn size="sm" class="ml-auto" onClick={load} aria-label="Check again"><RefreshCw size={14} aria-hidden="true" /></Btn></div>
        <div class="ruled">
          <Row ok={conn.value === "online"} label="Deck → relay" value={conn.value === "online" ? (info?.ms != null ? `Connected · ${info.ms} ms` : "Connected") : conn.value === "connecting" ? "Connecting…" : "Offline"} />
          <Row ok={!!b.online} label="Relay → Foundry" value={b.online ? `${b.user ?? "GM"} in ${b.world ?? s.world?.title ?? "the world"}` : "Waiting for the GM to log in with the module on"} />
          {queued.value > 0 && <Row ok={null} label="Held taps" value={`${queued.value} waiting to send`} />}
        </div>
      </section>

      {has("namedScreens") && conn.value === "online" && <ScreensSection />}

      <section class="leaf mb-4" aria-label="Versions">
        <div class="bar">Versions</div>
        <div class="ruled">
          <Row ok={null} label="Deck" value={APP_VERSION ?? "?"} />
          <Row ok={null} label="Relay" value={info?.version ?? (info?.error ? "can't tell" : "…")} />
          <Row ok={b.online ? null : false} label="Foundry module" value={b.module ?? "not connected"} />
          <Row ok={null} label="Foundry" value={b.foundry ?? s.foundry ?? "?"} />
          <Row ok={null} label="Game system" value={s.system?.id ? `${s.system.id} ${s.system.version ?? ""}` : b.system ?? "?"} />
        </div>
        {notes.map((n) => <p key={n} class="px-3 py-2 text-sm text-bad border-t border-rule" role="alert">{n}</p>)}
      </section>

      <section class="leaf mb-4" aria-label="Optional modules">
        <div class="bar">Optional modules</div>
        {b.online ? (
          <div class="p-3 flex flex-wrap gap-1.5">
            {caps.map(([k, on]) => (
              <span key={k} class={`inline-flex items-center gap-1 text-sm rounded-[3px] px-2 py-1 border ${on ? "border-ok text-ink" : "border-rule text-ink-3"}`}>
                {on && <Check size={14} class="text-ok" aria-hidden="true" />}{MODULE_NAMES[k]}<span class="sr-only">{on ? " active" : " not active"}</span>
              </span>
            ))}
          </div>
        ) : <p class="p-3 text-ink-2">Shown once Foundry is connected.</p>}
      </section>

      <section class="leaf mb-4" aria-label="Keys with problems">
        <div class="bar">Keys{problems.length ? ` · ${problems.length} need${problems.length === 1 ? "s" : ""} attention` : ""}</div>
        {problems.length ? (
          <div class="ruled">
            {problems.map((x) => (
              <div key={`${x.where}:${x.id}`} class="px-3 py-2">
                <div class="font-semibold">{x.label} <span class="text-sm text-ink-3 font-normal">· {x.where}</span></div>
                <div class="text-sm text-ink-2">{x.reason}</div>
              </div>
            ))}
          </div>
        ) : <p class="p-3 text-ink-2">Every key can find what it points at.</p>}
      </section>

      <section class="leaf" aria-label="Activity">
        <div class="bar flex items-center gap-2">Activity<span class="bar-note">{activity.errors ? `${activity.errors} problem${activity.errors === 1 ? "" : "s"}` : "No problems"}</span></div>
        <div class="p-3 flex flex-wrap items-center gap-2 border-b border-rule">
          <Btn size="sm" disabled={busy} onClick={copyReport}><Copy size={15} aria-hidden="true" />Copy report</Btn>
          <Btn size="sm" disabled={busy} onClick={downloadReport}><Download size={15} aria-hidden="true" />Download report</Btn>
          <Segmented label="Show" value={onlyProblems ? "p" : "all"} onChange={(v) => setOnlyProblems(v === "p")} options={[{ value: "all", label: "All" }, { value: "p", label: "Problems" }]} />
          <Btn size="sm" class="ml-auto" onClick={() => activity.clear()} aria-label="Clear the activity log"><Trash2 size={15} aria-hidden="true" /></Btn>
        </div>
        <p class="px-3 pt-2 text-sm text-ink-2">The report has versions, connection details, Foundry's recent failures, the relay's events and this list. It never includes your PIN or secrets.</p>
        {entries.length ? (
          <ol class="ruled text-sm font-mono" aria-label="Recent activity, newest first">
            {entries.map((x, i) => (
              <li key={`${x.at}-${i}`} class="px-3 py-1.5 flex gap-2">
                <span class="text-ink-3 shrink-0">{new Date(x.at).toTimeString().slice(0, 8)}</span>
                <span class={`shrink-0 w-14 ${x.kind === "error" || x.kind === "app" ? "text-bad" : x.kind === "conn" ? "text-ok" : "text-ink-3"}`}>{x.kind}</span>
                <span class="min-w-0 break-words">{x.text}{x.ms != null ? <span class="text-ink-3"> · {x.ms} ms</span> : null}</span>
              </li>
            ))}
          </ol>
        ) : <p class="p-3 text-ink-2">{onlyProblems ? "No problems recorded." : "Nothing recorded yet."}</p>}
      </section>
    </Drawer>
  );
}
