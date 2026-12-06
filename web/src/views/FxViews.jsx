// Scene sub-tabs for the GM's effect modules: FXMaster weather and a Sequencer (JB2A / psfx) effect browser.
import { pretty } from "../lib/fxNames.js";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  CloudRain, CloudDrizzle, CloudLightning, Tornado, CloudSnow, Snowflake, CloudHail, CloudFog, Cloud, CloudSun,
  Flame, Leaf, Biohazard, Droplet, Droplets, Moon, Wind, Sparkles, Volume2, Square, Loader2, CloudOff, Search, X,
  Haze, Umbrella, Plus, Crosshair, MousePointerClick, Cloudy, CloudSunRain, ThermometerSun, Sun, Bug, Bird, Rat, Ghost, Zap, Feather, Flower, Rainbow, SunSnow,
} from "lucide-preact";
import { state, act, toast, deck, deckPage } from "../store.js";
import { addKey } from "../lib/deckEdit.js";
import { request } from "../net/socket.js";
import { Btn, Empty, Section, Segmented } from "../components/ui.jsx";
import { HoldButton } from "../components/DeckButton.jsx";

// One distinct glyph per preset so a row of weather keys reads at a glance (not six cloud outlines).
const WEATHER_ICON = {
  rain: CloudRain, drizzle: Droplets, monsoon: Umbrella, "acid-rain": Biohazard, "blood-rain": Droplet,
  thunderstorm: CloudLightning, lightning: Zap, hurricane: Tornado, tornado: Tornado, snow: Snowflake, snowstorm: Snowflake,
  blizzard: Wind, sleet: CloudSnow, hail: CloudHail, "ice-storm": SunSnow, fog: CloudFog, mist: Haze, "rolling-fog": Cloudy,
  clouds: Cloud, cloudy: Cloud, overcast: Cloudy, "partly-cloudy": CloudSun, sunshower: CloudSunRain, sunlight: Sun, rays: Sun,
  "heat-wave": ThermometerSun, "wildfire-smoke": Flame, embers: Flame, "autumn-leaves": Leaf, leaves: Leaf, sakura: Flower,
  "spore-cloud": Sparkles, bubbles: Droplets, stars: Sparkles, birds: Bird, crows: Bird, eagles: Feather, bats: Ghost,
  spiders: Bug, rats: Rat, rainbow: Rainbow, nullfront: Moon, wind: Wind,
};
// Unknown preset names (other FXMaster versions, custom presets): pick by keyword.
const WEATHER_WORDS = [
  [/thunder|storm|lightning/, CloudLightning], [/blizzard|wind|gust/, Wind], [/snow|frost/, Snowflake], [/sleet/, CloudSnow],
  [/hail|ice/, CloudHail], [/drizzle/, Droplets], [/rain|shower/, CloudRain], [/mist|haze/, Haze], [/fog|smog/, CloudFog],
  [/smoke|fire|ember|ash|heat/, Flame], [/leaf|leaves|autumn/, Leaf], [/sun|clear|ray/, Sun], [/cloud|overcast/, Cloud],
  [/bird|crow|raven|eagle/, Bird], [/bat|ghost|spirit/, Ghost], [/spider|bug|insect|fl(y|ies)/, Bug], [/rat|mouse/, Rat],
];
const weatherIcon = (name) => {
  const n = String(name ?? "").toLowerCase();
  return WEATHER_ICON[n] ?? WEATHER_WORDS.find(([re]) => re.test(n))?.[1] ?? Sparkles;
};

export function Weather() {
  const caps = state.value.capabilities ?? {};
  const [w, setW] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = async () => {
    try { setW(await request("weather.list")); } catch (e) { toast(e.message, "error"); }
  };
  useEffect(() => { if (caps.fxmaster) load(); }, [caps.fxmaster, state.value.scene?.id]);
  if (!caps.fxmaster) return <Section title="Weather"><p class="text-ink-2">FXMaster is not active in this world.</p></Section>;
  const run = async (action, params, key) => {
    setBusy(key);
    const r = await act(action, params);
    setBusy(null);
    if (r?.presets) setW(r);
  };
  const active = new Set(w?.active ?? []);
  return (
    <Section title="Weather and atmosphere" note={active.size ? `${active.size} running` : "Clear skies"} right={
      active.size && !busy
        ? <HoldButton onConfirm={() => run("weather.stop", {}, "stop")}><CloudOff size={16} aria-hidden="true" />Hold: clear all</HoldButton>
        : <Btn size="sm" disabled><CloudOff size={16} aria-hidden="true" />Clear all</Btn>}>
      <p class="text-ink-2 mb-3">Tap a preset to start or stop it on the scene you're viewing. Several can run at once.</p>
      {!w ? <p class="text-ink-2 inline-flex items-center gap-2"><Loader2 size={16} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Loading presets…</p>
        : !w.presets.length ? <Empty icon={Cloud}>FXMaster reports no presets.</Empty> : (
        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-1.5">
          {w.presets.map((p) => {
            const on = active.has(p.name);
            const Icon = busy === p.name ? Loader2 : weatherIcon(p.name);
            return (
              <button type="button" key={p.name} disabled={!!busy} aria-pressed={on} onClick={() => run("weather.toggle", { name: p.name }, p.name)}
                class={`press rounded border min-h-14 px-3 flex items-center gap-2.5 text-left font-semibold disabled:opacity-60 ${on ? "border-brass bg-brass-soft" : "border-rule-strong bg-leaf-2"}`}>
                <Icon size={20} class={`shrink-0 ${busy === p.name ? "animate-spin motion-reduce:animate-none" : ""} ${on ? "text-brass-text" : "text-ink-3"}`} aria-hidden="true" />
                <span class="truncate flex-1">{p.label}</span>
                {on && <span class="cap text-xs bg-brass text-brass-ink rounded-[3px] px-1.5 py-0.5">On</span>}
              </button>
            );
          })}
        </div>
      )}
    </Section>
  );
}

/**
 * "On: Hans" — who the effect will play on, and a quick way to change it without leaving the tab:
 * pick a token to select it (On selected) or to target it (On targets).
 */
function TokenChooser({ at }) {
  const s = state.value;
  const onTargets = at === "target";
  const current = onTargets ? s.targets.map((t) => t.name) : s.selected.map((t) => t.name);
  const choose = (id) => {
    if (!id) return;
    if (onTargets) act("token.target", { tokenId: id, on: true, releaseOthers: true });
    else act("token.control", { tokenId: id });
  };
  const ids = onTargets ? s.targets.map((t) => t.id) : s.selected.map((t) => t.tokenId);
  // One control: shows who it plays on now, and picking another token selects (or targets) it.
  return (
    <label class="inline-flex flex-wrap items-center gap-2 text-sm font-semibold">
      {onTargets ? <Crosshair size={15} aria-hidden="true" /> : <MousePointerClick size={15} aria-hidden="true" />}
      <span>Plays on</span>
      <select class="inp !w-auto max-w-[18rem] !min-h-11 !py-1 text-sm" aria-label={onTargets ? "Plays on: the targeted token. Pick one to target it" : "Plays on: the selected token. Pick one to select it"}
        value={ids.length === 1 ? ids[0] : ""} onChange={(e) => choose(e.currentTarget.value)}>
        <option value="">{current.length > 1 ? `${current.length} tokens (${current.slice(0, 2).join(", ")}${current.length > 2 ? "…" : ""})` : onTargets ? "No target: pick one" : "Nothing selected: pick one"}</option>
        {s.tokens.map((t) => <option key={t.id} value={t.id}>{t.name}{t.hidden ? " (hidden)" : ""}</option>)}
      </select>
    </label>
  );
}



export function Effects() {
  const caps = state.value.capabilities ?? {};
  const [q, setQ] = useState(() => localStorage.getItem("ftd.fxq") ?? "");
  const [root, setRoot] = useState("all");
  const [at, setAt] = useState("selected");
  const [res, setRes] = useState(null);
  const [keyPage, setKeyPage] = useState(() => localStorage.getItem("ftd.fxkeypage") ?? deckPage.value);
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
  if (!caps.sequencer) return <Section title="Effects"><p class="text-ink-2">Sequencer is not active in this world.</p></Section>;

  const play = async (r) => {
    const ok = await act("fx.play", { file: r.path, at, name: "ftd-browser" }, { success: r.sound ? "Playing sound" : "Effect played" });
    if (ok) {
      const next = [r, ...recent.filter((x) => x.path !== r.path)].slice(0, 12);
      setRecent(next);
      localStorage.setItem("ftd.fxrecent", JSON.stringify(next));
    }
  };
  const roots = res?.roots ?? [];
  const pages = deck.value?.pages ?? [];
  const keyTarget = pages.some((p) => p.id === keyPage) || keyPage === "__hotbar" ? keyPage : pages[0]?.id;
  /** A deck key that plays this effect: the Sequencer database path (dotted), on the same "On" choice. */
  const makeKey = async (r) => {
    if (!keyTarget) return toast("Make a deck page first", "error");
    const last = r.path.split(".").slice(1).filter((x) => !/^\d+(px)?$/.test(x)).slice(-2).join(" ").replace(/_/g, " ");
    const label = (last || r.path).slice(0, 40);
    const ok = await addKey(keyTarget, {
      label: label.charAt(0).toUpperCase() + label.slice(1), icon: r.sound ? "lucide:volume" : "lucide:sparkles", color: "violet",
      action: "fx.play", params: r.sound ? { file: r.path } : { file: r.path, at, scale: 1 },
    });
    const where = keyTarget === "__hotbar" ? "the pinned hotbar" : `“${pages.find((p) => p.id === keyTarget)?.name ?? "page"}”`;
    if (ok) toast(`Key added to ${where}. Undo is on the Deck tab while editing.`, "ok", 2400);
  };
  const Row = ({ r }) => {
    const Icon = r.sound ? Volume2 : Sparkles;
    return (
      <div class="flex items-stretch border-b border-rule sm:odd:border-r min-h-12">
        <button type="button" onClick={() => play(r)} title={r.path}
          class="press flex-1 min-w-0 flex items-center gap-2 px-3 text-left">
          <Icon size={16} class={`shrink-0 ${r.sound ? "text-info" : "text-magic"}`} aria-label={r.sound ? "Sound" : "Visual effect"} />
          <span class="truncate flex-1">{pretty(r.path)}</span>
          <span class="cap text-xs text-ink-3 shrink-0">{r.path.split(".")[0]}</span>
        </button>
        <button type="button" onClick={() => makeKey(r)} title={`Make a deck key for ${r.path}`} aria-label={`Make a deck key for ${pretty(r.path)}`}
          class="press shrink-0 inline-flex items-center gap-1 px-2.5 border-l border-rule text-sm font-semibold text-ink-2">
          <Plus size={15} aria-hidden="true" />Key
        </button>
      </div>
    );
  };
  return (
    // Full width until there are recent picks; then they get the right column (iPad landscape and up).
    <div class={`grid gap-3 items-start ${recent.length ? "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" : ""}`}>
      <Section title="Effect browser" note="Sequencer" pad={false}
        right={<Btn size="sm" onClick={() => act("fx.stop", {}, { success: "Stopped lingering effects" })}><Square size={14} aria-hidden="true" />Stop lingering</Btn>}>
        <div class="p-3 border-b border-rule bg-leaf-2 grid gap-2">
          <div class="flex flex-wrap gap-2">
            <div class="relative flex-1 min-w-48">
              <Search size={18} class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" aria-hidden="true" />
              <input class="inp !pl-10" type="search" aria-label="Search effects and sounds" placeholder="fire bolt, healing, explosion, thunder…" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
            </div>
            <Segmented label="Play effect on" value={at} onChange={setAt} options={[{ value: "selected", label: "On selected" }, { value: "target", label: "On targets" }]} />
          </div>
          <TokenChooser at={at} />
          {roots.length > 1 && (
            <Segmented label="Library" class="justify-self-start" value={root} onChange={setRoot} options={[{ value: "all", label: "All" }, ...roots.map((x) => ({ value: x, label: x.toUpperCase() }))]} />
          )}
          {pages.length > 0 && (
            <label class="flex flex-wrap items-center gap-2 text-sm text-ink-2">“Key” buttons add to
              <select class="inp !w-auto !min-h-11 !py-1" aria-label="Page for new effect keys" value={keyTarget}
                onChange={(e) => { setKeyPage(e.currentTarget.value); localStorage.setItem("ftd.fxkeypage", e.currentTarget.value); }}>
                {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value="__hotbar">Pinned hotbar</option>
              </select>
            </label>
          )}
          <p class="text-sm text-ink-2">
            {res ? `${res.total > res.results.length ? `Top ${res.results.length} of ${res.total}` : `${res.total} match${res.total === 1 ? "" : "es"}`}. Tap to play; sounds play for everyone.`
              : "Type at least two letters. Words can be in any order."}
          </p>
        </div>
        {res && !res.results.length ? <Empty icon={Search}>Nothing matches “{q}”. Try fewer words.</Empty>
          : <div class="grid sm:grid-cols-2">{res?.results.map((r) => <Row key={r.path} r={r} />)}</div>}
      </Section>
      {recent.length > 0 && (
        <Section title="Recent" pad={false} right={<Btn size="sm" onClick={() => { setRecent([]); localStorage.removeItem("ftd.fxrecent"); }}><X size={14} aria-hidden="true" />Clear</Btn>}>
          <div class="grid sm:grid-cols-2 lg:grid-cols-1">{recent.map((r) => <Row key={r.path} r={r} />)}</div>
        </Section>
      )}
    </div>
  );
}
