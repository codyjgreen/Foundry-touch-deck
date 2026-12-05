import { MODULE_ID } from "./constants.js";

export function registerSettings(onChange) {
  const client = (key, data) => game.settings.register(MODULE_ID, key, {
    scope: "client", // secrets stay in this browser; world settings are visible to players
    config: true,
    restricted: true,
    onChange,
    ...data,
  });
  client("enabled", { name: "FTD.Settings.Enabled.Name", hint: "FTD.Settings.Enabled.Hint", type: Boolean, default: true });
  client("relayUrl", { name: "FTD.Settings.RelayUrl.Name", hint: "FTD.Settings.RelayUrl.Hint", type: String, default: "ws://127.0.0.1:30500/ws" });
  client("secret", { name: "FTD.Settings.Secret.Name", hint: "FTD.Settings.Secret.Hint", type: String, default: "" });
  // Who the party is, when the GM picked it (setup wizard / Party tab). Empty = work it out (assigned characters…).
  game.settings.register(MODULE_ID, "partyActorIds", { scope: "world", config: false, type: Array, default: [] });
  game.settings.register(MODULE_ID, "useMidi", {
    name: "FTD.Settings.UseMidi.Name", hint: "FTD.Settings.UseMidi.Hint",
    scope: "world", config: true, restricted: true, type: Boolean, default: true,
  });
}

export const setting = (key) => game.settings.get(MODULE_ID, key);
