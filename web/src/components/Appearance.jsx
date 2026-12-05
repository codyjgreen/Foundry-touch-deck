// Appearance: light/dark, theme pack, accent and text size. A device follows the deck-wide default or keeps
// its own; "Make this the default" saves the pack and accent in the layout for every device.
import { Check, Monitor, Smartphone } from "lucide-preact";
import { themePref, setTheme, resolvedTheme } from "../lib/theme.js";
import { deviceLook, setDeviceLook, deckLook, effectiveLook } from "../lib/look.js";
import { PACKS, packById, previewColors, ACCENTS, TEXT_SIZES, isHex } from "../lib/themes.js";
import { mutate } from "../lib/deckEdit.js";
import { toast } from "../store.js";
import { Btn, Drawer, Segmented } from "./ui.jsx";

/** A miniature leaf in the pack's own colours and heading face (inline colours: they are the pack's data). */
function PackPreview({ pack, mode, accent }) {
  const c = previewColors(pack.id, mode, accent);
  const display = pack.fonts?.display ? `"${pack.fonts.display}", var(--font-cond)` : "var(--font-cond)";
  return (
    <span class="block rounded-[3px] p-2" style={{ background: c.ground }} aria-hidden="true">
      <span class="block rounded-[3px] overflow-hidden" style={{ background: c.leaf, border: `1px solid ${c.rule}` }}>
        <span aria-hidden="true" class="block px-2 py-1 text-xs uppercase tracking-[.08em]" style={{ background: c.ink, color: c.leaf, fontFamily: display, fontWeight: pack.fonts?.capWeight ?? 700 }}>Initiative</span>
        <span class="flex items-center gap-1.5 px-2 py-1.5">
          <span class="text-sm truncate flex-1" style={{ color: c.ink }}>Goblin boss</span>
          <span aria-hidden="true" class="text-xs px-1 rounded-[2px] uppercase font-bold" style={{ background: c.live, color: c.liveInk }}>On</span>
        </span>
        <span class="block mx-2 mb-2 text-center text-xs font-semibold rounded-[3px] py-1" style={{ background: c.accent, color: c.accentInk }}>Next turn</span>
      </span>
    </span>
  );
}

export function Appearance({ onClose }) {
  const d = deviceLook.value;
  const look = effectiveLook();
  const deckDefault = deckLook();
  const mode = resolvedTheme();
  const pickPack = (id) => setDeviceLook({ follow: false, pack: id, accent: look.accent && d.follow ? look.accent : d.accent });
  const pickAccent = (accent) => setDeviceLook({ follow: false, pack: look.pack, accent });
  const differs = look.pack !== deckDefault.pack || (look.accent ?? null) !== (deckDefault.accent ?? null);
  const makeDefault = async () => {
    const ok = await mutate((doc) => { doc.theme = { pack: look.pack, ...(look.accent ? { accent: look.accent } : {}) }; });
    if (ok) { setDeviceLook({ follow: true }); toast(`${packById(look.pack).name} is now the default on every device that follows it.`, "ok", 3500); }
  };
  return (
    <Drawer open onClose={onClose} title="Appearance" wide>
      <section class="mb-5" aria-labelledby="ap-mode">
        <h3 id="ap-mode" class="cap text-ink-2 mb-2">Light or dark</h3>
        <Segmented label="Light or dark" value={themePref.value} onChange={setTheme}
          options={[{ value: "auto", label: "Match device" }, { value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />
        <p class="text-sm text-ink-2 mt-1.5">Each device keeps its own. Dark suits a dim table; light suits daylight or a bright room.</p>
      </section>

      <section class="mb-5" aria-labelledby="ap-theme">
        <h3 id="ap-theme" class="cap text-ink-2 mb-2">Theme</h3>
        <div class="grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))]" role="radiogroup" aria-labelledby="ap-theme">
          {PACKS.map((p) => {
            const on = look.pack === p.id;
            return (
              <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => pickPack(p.id)}
                class={`press text-left rounded border p-2 grid gap-2 ${on ? "border-ox bg-ox-soft" : "border-rule bg-leaf-2 hover:border-rule-strong"}`}>
                <PackPreview pack={p} mode={mode} accent={on ? look.accent : null} />
                <span class="flex items-start gap-1.5">
                  <span class="flex-1 min-w-0">
                    <span class="block font-semibold">{p.name}{deckDefault.pack === p.id && <span class="text-sm text-ink-3 font-normal"> · deck default</span>}</span>
                    <span class="block text-sm text-ink-2 leading-snug">{p.blurb}</span>
                  </span>
                  {on && <Check size={18} class="text-ox shrink-0 mt-0.5" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section class="mb-5" aria-labelledby="ap-accent">
        <h3 id="ap-accent" class="cap text-ink-2 mb-2">Accent</h3>
        <div class="flex flex-wrap items-center gap-2" role="radiogroup" aria-labelledby="ap-accent">
          <button type="button" role="radio" aria-checked={!look.accent} onClick={() => pickAccent(null)}
            class={`press rounded border px-3 min-h-11 text-sm font-semibold ${!look.accent ? "border-ox bg-ox-soft" : "border-rule"}`}>The theme's own</button>
          {ACCENTS.map((a) => (
            <button key={a} type="button" role="radio" aria-checked={look.accent === a} aria-label={`Accent ${a}`} onClick={() => pickAccent(a)}
              class={`press w-11 h-11 rounded border-2 grid place-items-center ${look.accent === a ? "border-ink" : "border-transparent"}`} style={{ background: a }}>
              {look.accent === a && <Check size={18} class="text-white" aria-hidden="true" />}
            </button>
          ))}
          <label class="inline-flex items-center gap-2 text-sm font-semibold min-h-11 cursor-pointer">
            <input type="color" class="w-11 h-11 rounded border border-rule bg-transparent cursor-pointer" value={isHex(look.accent) ? look.accent : "#8c2433"}
              onChange={(e) => pickAccent(e.currentTarget.value)} aria-label="Pick any accent colour" />
            Any colour
          </label>
        </div>
        <p class="text-sm text-ink-2 mt-1.5">Used for the header band, the main button in each group and whose turn it is. Text on it switches between light and dark to stay readable.</p>
      </section>

      <section class="mb-5" aria-labelledby="ap-size">
        <h3 id="ap-size" class="cap text-ink-2 mb-2">Text size</h3>
        <Segmented label="Text size" value={d.textSize ?? 1} onChange={(v) => setDeviceLook({ textSize: v })} options={TEXT_SIZES} />
        <p class="text-sm text-ink-2 mt-1.5">Makes everything bigger, keys included. This device only.</p>
      </section>

      <section class="leaf" aria-labelledby="ap-where">
        <div class="bar" id="ap-where">Where it applies</div>
        <div class="p-3 grid gap-3">
          <label class="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" class="w-6 h-6 mt-0.5 accent-[var(--ox)] shrink-0" checked={d.follow} onChange={(e) => setDeviceLook({ follow: e.currentTarget.checked })} />
            <span><span class="font-semibold inline-flex items-center gap-1.5"><Smartphone size={16} aria-hidden="true" />This device follows the deck default</span>
              <span class="block text-sm text-ink-2">Deck default: {packById(deckDefault.pack).name}{deckDefault.accent ? " with a custom accent" : ""}. Picking a theme or accent above switches this device to its own.</span></span>
          </label>
          {differs && (
            <div class="flex flex-wrap items-center gap-2">
              <Btn tone="red" onClick={makeDefault}><Monitor size={16} aria-hidden="true" />Make {packById(look.pack).name} the deck default</Btn>
              <span class="text-sm text-ink-2">Every device that follows the default switches to it.</span>
            </div>
          )}
        </div>
      </section>
    </Drawer>
  );
}
