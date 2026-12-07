// WebSocket client from the GM's browser to the local relay. Reconnects forever with backoff.
import { MODULE_ID, PROTOCOL_VERSION, log, warn, MODULE_VERSION } from "./constants.js";
import { dispatch } from "./actions.js";
import { setting } from "./settings.js";
import { stats } from "./state.js";
import { noteBridgeStatus, bridgeReplaced } from "./driver.js";

export class Bridge {
  ws = null;
  backoff = 1000;
  timer = null;
  stopped = true;
  everConnected = false;
  status = "idle"; // idle | connecting | online | error

  start() {
    this.stopped = false;
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.ws) { this.ws.onclose = null; this.ws.close(1000, "stopped"); this.ws = null; }
    this.setStatus("idle");
  }

  restart() { this.stop(); this.start(); }

  setStatus(s) {
    this.status = s;
    Hooks.callAll(`${MODULE_ID}.status`, s);
    noteBridgeStatus(s); // a paired browser that can't get online gives way to another GM's (driver.js)
  }

  connect() {
    clearTimeout(this.timer);
    const url = setting("relayUrl");
    const secret = setting("secret");
    this.pairing = !secret;
    this.setStatus(this.pairing ? "pairing" : "connecting");
    if (this.stopped) return; // the status change just handed the deck to another browser (driver.js)
    let ws;
    try { ws = new WebSocket(url); } catch (e) { warn("Invalid relay URL", url, e); this.setStatus("error"); return; }
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({
        v: PROTOCOL_VERSION, kind: "auth", role: "bridge", secret, pair: this.pairing || undefined,
        info: {
          user: game.user.name, world: game.world.title, worldId: game.world.id, system: `${game.system.id} ${game.system.version}`,
          foundry: game.version, module: MODULE_VERSION, origin: window.location.origin,
        },
      }));
    };

    ws.onmessage = async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.kind === "pair") {
        if (msg.ok && msg.secret) {
          await game.settings.set(MODULE_ID, "secret", msg.secret); // onChange restarts the bridge
          ui.notifications.info(game.i18n.localize("FTD.Paired"));
        } else {
          ui.notifications.warn(game.i18n.localize("FTD.PairDenied"));
          this.stopped = true;
        }
        return;
      }
      if (msg.kind === "auth") {
        if (msg.pending) {
          ui.notifications.info(game.i18n.localize("FTD.PairPending"), { permanent: false });
          return;
        }
        if (!msg.ok) {
          if (msg.error === "BAD_SECRET") {
            // Relay was reset or the secret is stale: fall back to pairing instead of failing.
            warn("Relay rejected the stored secret — requesting pairing instead.");
            this.ws.onclose = null;
            this.ws.close();
            await game.settings.set(MODULE_ID, "secret", "");
            return;
          }
          // Say what actually happened (a wrong secret re-pairs quietly above).
          const key = { BRIDGE_NOT_LOCAL: "FTD.BridgeNotLocal", PAIRING_DISABLED: "FTD.PairingDisabled" }[msg.error] ?? "FTD.RelayRefused";
          ui.notifications.error(game.i18n.format(key, { error: msg.error ?? "?" }));
          this.stopped = true;
          this.setStatus("error");
          return;
        }
        this.backoff = 1000;
        this.everConnected = true;
        this.setStatus("online");
        ui.notifications.info(game.i18n.localize("FTD.Connected"));
        log("connected to relay", url);
        return;
      }
      if (msg.kind === "req") {
        const res = await dispatch(msg.action, msg.params, this);
        this.send({ kind: "res", id: msg.id, ...res });
      }
      if (msg.kind === "evt" && msg.topic === "bridge.replaced") {
        warn("Another GM browser took over the Touch Deck bridge.");
        this.stopped = true;
        this.replaced = true; // not a failure of this browser's link: don't count it against its health
        bridgeReplaced(); // re-elect: if this browser should still drive, it reconnects then
      }
    };

    ws.onclose = (ev) => {
      const wasOnline = this.status === "online";
      this.ws = null;
      if (wasOnline) { ui.notifications.warn(game.i18n.localize("FTD.Disconnected")); this.lostAt = Date.now(); }
      if (this.replaced) { this.replaced = false; this.setStatus("idle"); return; }
      if (this.stopped || ev.code === 4003) { this.setStatus("error"); return; }
      // A pairing request that timed out shouldn't spam notifications; retry quietly.
      this.setStatus("connecting");
      this.timer = setTimeout(() => this.connect(), this.backoff);
      // Just lost a working relay (restarted, laptop woke up): keep trying every few seconds for a minute, so
      // the deck is back within ~3 s of the relay rather than up to 15 s. After that, back off.
      const recent = this.lostAt && Date.now() - this.lostAt < 60_000;
      this.backoff = Math.min(this.backoff * 2, recent ? 2000 : 15000);
    };
    ws.onerror = () => {
      if (!this.everConnected && this.backoff === 1000) {
        warn(`Can't reach the relay at ${url}. Is it running? (Chrome may ask to allow local network access — click Allow.)`);
      }
    };
  }

  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ts: Date.now(), ...msg }));
  }

  emit(topic, data) {
    const json = JSON.stringify({ v: PROTOCOL_VERSION, ts: Date.now(), kind: "evt", topic, data });
    stats.emits++; stats.emitBytes += json.length;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(json);
  }
}
