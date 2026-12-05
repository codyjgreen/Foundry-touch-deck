// Scene sub-tabs for the GM's effect modules: FXMaster weather and a Sequencer (JB2A / psfx) effect browser.
import { useEffect, useRef, useState } from "preact/hooks";
import { state, act, toast } from "../store.js";
import { request } from "../net/socket.js";
import { Btn, Section, Segmented } from "../components/ui.jsx";

const WEATHER_ICON = {
  rain: "🌧", drizzle: "🌦", monsoon: "🌧", "acid-rain": "☣", "blood-rain": "🩸", thunderstorm: "⛈", hurricane: "🌀",
  snow: "🌨", blizzard: "❄", sleet: "🌨", hail: "🧊", "ice-storm": "🧊", fog: "🌫", mist: "🌫", "rolling-fog": "🌫",
  cloudy: "☁", overcast: "☁", "partly-cloudy": "⛅", sunshower: "🌦", "heat-wave": "🔥", "wildfire-smoke": "🔥",
  "autumn-leaves": "🍂", "spore-cloud": "🍄", nullfront: "🌑",
};

export function Weather() {
  const caps = state.value.capabilities ?? {};
  const [w, setW] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = async () => {
    try { setW(await request("weather.list")); } catch (e) { toast(e.message, "error"); }
  };
  useEffect(() => { if (caps.fxmaster) load(); }, [caps.fxmaster, state.value.scene?.id]);
  if (!caps.fxmaster) return <div class="text-sm text-slate-500">FXMaster is not active in this world.</div>;
  const run = async (action, params, key) => {
    setBusy(key);
    const r = await act(action, params);
    setBusy(null);
    if (r?.presets) setW(r);
  };
  const active = new Set(w?.active ?? []);
  return (
    <Section title="Weather & atmosphere (FXMaster)" right={
      <Btn size="sm" tone="red" disabled={!active.size || busy} onClick={() => run("weather.stop", {}, "stop")}>⏹ Clear all</Btn>}>
      <div class="text-xs text-slate-500 mb-2">Tap to start or stop a preset on the viewed scene. Several can run together.</div>
      {!w ? <div class="text-sm text-slate-500">Loading…</div> : !w.presets.length ? <div class="text-sm text-slate-500">FXMaster reports no presets.</div> : (
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {w.presets.map((p) => {
            const on = active.has(p.name);
            return (
              <button type="button" key={p.name} disabled={!!busy} onClick={() => run("weather.toggle", { name: p.name }, p.name)}
                class={`press rounded-xl border-2 min-h-14 px-3 flex items-center gap-2 text-left font-semibold disabled:opacity-60 ${on ? "border-sky-400 bg-sky-900/60 shadow-[0_0_14px_rgba(56,189,248,.35)]" : "border-slate-700 bg-slate-900"}`}>
                <span class="text-xl">{busy === p.name ? "…" : WEATHER_ICON[p.name] ?? "✨"}</span>
                <span class="truncate">{p.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </Section>
  );
}

const pretty = (path) => path.split(".").slice(1).join(" › ").replace(/_/g, " ");

export function Effects() {
  const caps = state.value.capabilities ?? {};
  const [q, setQ] = useState(() => localStorage.getItem("ftd.fxq") ?? "");
  const [root, setRoot] = useState("all");
  const [at, setAt] = useState("selected");
  const [res, setRes] = useState(null);
  const [recent, setRecent] = useState(() => { try { return JSON.parse(localStorage.getItem("ftd.fxrecent") ?? "[]"); } catch { return []; } });
  const seq = useRef(0);
  useEffect(() => {
    if (!caps.sequencer) return;
    const n = ++seq.current;
    const h = setTimeout(async () => {
      if (q.trim().length < 2) { setRes(null); return; }
      try {
        const r = await request("fx.search", { query: q, limit: 80, under: root === "all" ? undefined : root });
        if (n === seq.current) setRes(r);
      } catch (e) { toast(e.message, "error"); }
    }, 250);
    localStorage.setItem("ftd.fxq", q);
    return () => clearTimeout(h);
  }, [q, root, caps.sequencer]);
  if (!caps.sequencer) return <div class="text-sm text-slate-500">Sequencer is not active in this world.</div>;

  const play = async (r) => {
    const ok = await act("fx.play", { file: r.path, at, name: "ftd-browser" }, { success: r.sound ? "🔊 Playing" : "✨ Played" });
    if (ok) {
      const next = [r, ...recent.filter((x) => x.path !== r.path)].slice(0, 12);
      setRecent(next);
      localStorage.setItem("ftd.fxrecent", JSON.stringify(next));
    }
  };
  const roots = res?.roots ?? [];
  const Row = ({ r }) => (
    <button type="button" onClick={() => play(r)} title={r.path}
      class="press rounded-lg border border-slate-700 bg-slate-900 px-2.5 min-h-11 text-left text-sm flex items-center gap-2">
      <span>{r.sound ? "🔊" : "✨"}</span><span class="truncate flex-1">{pretty(r.path)}</span>
      <span class="text-[10px] text-slate-500 uppercase">{r.path.split(".")[0]}</span>
    </button>
  );
  return (
    <div>
      <Section title="Effect browser (Sequencer)" right={<Btn size="sm" onClick={() => act("fx.stop", {}, { success: "Stopped persistent effects" })}>⏹ Stop lingering</Btn>}>
        <div class="flex flex-wrap gap-2 mb-2">
          <input class="inp flex-1 min-w-48" type="search" placeholder="Search: fire bolt, healing, explosion, thunder…" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
          <Segmented value={at} onChange={setAt} options={[{ value: "selected", label: "On selected" }, { value: "target", label: "On targets" }]} />
        </div>
        {roots.length > 1 && (
          <div class="mb-2"><Segmented value={root} onChange={setRoot} options={[{ value: "all", label: "All" }, ...roots.map((x) => ({ value: x, label: x.toUpperCase() }))]} /></div>
        )}
        {res && <div class="text-xs text-slate-500 mb-2">{res.total > res.results.length ? `Top ${res.results.length} of ${res.total}` : `${res.total} match${res.total === 1 ? "" : "es"}`}. Tap to play; sounds play for everyone.</div>}
        {!res && <div class="text-xs text-slate-500 mb-2">Type at least two letters. Words can be in any order.</div>}
        <div class="grid sm:grid-cols-2 gap-1.5">{res?.results.map((r) => <Row key={r.path} r={r} />)}</div>
      </Section>
      {recent.length > 0 && (
        <Section title="Recent" right={<Btn size="sm" onClick={() => { setRecent([]); localStorage.removeItem("ftd.fxrecent"); }}>Clear</Btn>}>
          <div class="grid sm:grid-cols-2 gap-1.5">{recent.map((r) => <Row key={r.path} r={r} />)}</div>
        </Section>
      )}
    </div>
  );
}
