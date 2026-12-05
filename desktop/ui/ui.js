// Status window: fills itself from the app's state and sends button presses back as named actions.
const $ = (id) => document.getElementById(id);
const show = (id, on) => { $(id).hidden = !on; };
let s = null;

function render(next) {
  s = next;
  const online = s.bridge?.online;
  $("dot").className = `dot ${!s.running ? "bad" : online ? "ok" : ""}`;
  $("headline").textContent = !s.running ? (s.error ? "Relay not running" : "Starting…") : online ? (s.bridge.world ?? "Foundry connected") : "Waiting for Foundry";
  $("subline").textContent = s.running ? `${s.decks} deck${s.decks === 1 ? "" : "s"} connected · port ${s.port}` : "";

  show("problem", !s.running && !!s.error);
  if (s.error) $("problemText").textContent = s.error.code === "EADDRINUSE"
    ? "Another copy of the relay is using the port, probably the portable version in a console window. Close that window, then press Try again."
    : `It stopped with: ${s.error.message}`;

  show("connect", s.running);
  if (s.running) {
    if (s.qr) $("qr").src = s.qr;
    $("qr").hidden = !s.qr;
    $("url").textContent = s.urls[0] ?? `http://localhost:${s.port}`;
    $("byName").textContent = s.byName ? `or ${s.byName} (keeps working if the IP address changes)` : "";
    $("pin").textContent = s.pin ?? "";
  }
  show("foundry", s.running);
  if (s.running) {
    $("foundryText").innerHTML = "";
    const p = document.createElement("span");
    p.className = online ? "ok-text" : "";
    p.textContent = online ? `Connected: ${s.bridge.user ?? "GM"} in ${s.bridge.world ?? "the world"}${s.bridge.module ? ` (module ${s.bridge.module})` : ""}.` : "Not connected yet. Open your world in a browser on this computer, logged in as the GM, with the Touch Deck module on.";
    $("foundryText").append(p);
    $("relayUrl").textContent = `ws://127.0.0.1:${s.port}/ws`;
    $("manifest").textContent = s.manifest ?? "";
  }

  const u = s.update;
  const text = {
    dev: "Updates work in the installed app (this copy runs from the source folder).",
    idle: "Checks for updates shortly after starting, then every 6 hours.",
    checking: "Checking for updates…",
    none: `You have the latest version (${s.version}).`,
    downloading: `Downloading version ${u.version ?? ""}… ${u.percent ?? 0}%`,
    ready: `Version ${u.version} is downloaded and ready. Restarting takes a few seconds; the deck reconnects by itself.${online ? " Best done between sessions." : ""}`,
    error: u.error ?? "Couldn't check for updates.",
  }[u.state] ?? "";
  $("updateText").textContent = text;
  $("updateText").className = u.state === "ready" ? "ok-text" : u.state === "error" ? "bad-text" : "";
  show("install", u.state === "ready");
  $("notes").textContent = u.state === "ready" && u.notes ? u.notes : "";
  show("notes", !!(u.state === "ready" && u.notes));
  $("check").disabled = u.state === "dev" || u.state === "checking" || u.state === "downloading";
  $("beta").checked = s.beta;
  $("beta").disabled = u.state === "dev";

  $("login").checked = s.startAtLogin;
  $("loginLabel").textContent = s.platform === "win32" ? "Start with Windows" : "Start when I log in";
  $("dataDir").textContent = s.dataDir;
  $("version").textContent = `Foundry Touch Deck ${s.version}`;
}

const act = (name, arg) => window.ftd.act(name, arg).then((r) => { if (r && typeof r === "object" && "running" in r) render(r); });
$("retry").onclick = () => act("restart");
$("restart").onclick = () => act("restart");
$("copy").onclick = () => { act("copy", s?.urls[0]); $("copy").textContent = "Copied"; setTimeout(() => { $("copy").textContent = "Copy address"; }, 1500); };
$("open").onclick = () => act("openDeck");
$("copyManifest").onclick = () => { act("copy", "https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json"); $("copyManifest").textContent = "Copied"; setTimeout(() => { $("copyManifest").textContent = "Copy the GitHub manifest URL"; }, 1500); };
$("folder").onclick = $("folder2").onclick = () => act("openFolder");
$("check").onclick = () => act("check");
$("install").onclick = () => { $("install").disabled = true; $("install").textContent = "Restarting…"; act("install"); };
$("releases").onclick = () => act("releases");
$("beta").onchange = (e) => act("beta", e.currentTarget.checked);
$("login").onchange = (e) => act("startAtLogin", e.currentTarget.checked);
$("quit").onclick = () => act("quit");
window.ftd.onState(render);
window.ftd.act("state").then(render);
