// Foundry Touch Deck — entry point.
import { MODULE_ID, log } from "./constants.js";
import { registerSettings, setting } from "./settings.js";
import { Bridge } from "./socket-handler.js";
import { registerStateHooks } from "./hooks.js";
import { registerCombatHooks } from "./combat.js";
import { registerTimerHooks } from "./timers.js";
import { registerRecapHooks } from "./recap.js";
import { registerRollRequests } from "./requests.js";
import { ACTIONS, dispatch } from "./actions.js";
import { build } from "./state.js";
import { registerDriver, isDriver, driverSettingsChanged } from "./driver.js";

const bridge = new Bridge();

/** Only one browser drives the deck: the GM browser driver.js picks (paired first), with the bridge enabled. */
function shouldRun() {
  return isDriver() && setting("enabled");
}
function reevaluate() {
  const run = shouldRun();
  if (run && bridge.stopped) bridge.start();
  else if (!run && !bridge.stopped) bridge.stop();
}

Hooks.once("init", () => {
  registerSettings(() => { if (game.ready) { bridge.stop(); driverSettingsChanged(); } });
});

Hooks.once("ready", () => {
  // Public API for macros / debugging: game.modules.get("foundry-touch-deck").api
  game.modules.get(MODULE_ID).api = { bridge, actions: ACTIONS, dispatch, build, restart: () => { bridge.stop(); reevaluate(); } };
  // Every browser listens for roll requests: players get the prompt, the GM collects the answers.
  registerRollRequests(bridge);
  if (!game.user.isGM) return;
  registerStateHooks(bridge);
  registerCombatHooks(bridge);
  registerTimerHooks(bridge);
  registerRecapHooks();
  registerDriver(reevaluate); // decides now (or shortly, if another GM is online) and on every change
  log(`ready (${game.system.id}); bridge ${shouldRun() ? "enabled" : "inactive on this client"}`);
});

// Light config: a "Touch Deck group" field for grouping lights when Tagger isn't installed.
Hooks.on("renderAmbientLightConfig", (app, element) => {
  try {
    const root = element instanceof HTMLElement ? element : element?.[0];
    const doc = app.document;
    if (!root || !doc || root.querySelector(`[name="flags.${MODULE_ID}.group"]`)) return;
    const anchor = root.querySelector('.tab[data-tab="basic"]') ?? root.querySelector("form") ?? root;
    const group = document.createElement("div");
    group.className = "form-group";
    group.innerHTML = `<label>${game.i18n.localize("FTD.LightGroup")}</label>
      <div class="form-fields"><input type="text" name="flags.${MODULE_ID}.group"></div>
      <p class="hint">${game.i18n.localize("FTD.LightGroupHint")}</p>`;
    group.querySelector("input").value = doc.getFlag(MODULE_ID, "group") ?? "";
    anchor.append(group);
  } catch (e) { console.warn("Touch Deck | could not add light group field", e); }
});
