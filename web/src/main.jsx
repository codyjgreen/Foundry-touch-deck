import { render } from "preact";
import "./styles.css";
import { App } from "./app.jsx";
import { start, state, deck, deckPage, setDeckPage, deckEditing, follow, activity } from "./store.js";
import { applyTheme } from "./lib/theme.js";
import { startSceneFollow } from "./lib/sceneFollow.js";
import { startLook } from "./lib/look.js";
import { startScreens } from "./premium/screens.js";
import { startShortcuts } from "./lib/shortcuts.js";

applyTheme();

// Deck-side errors go in the activity log, so a debug report shows them.
window.addEventListener("error", (e) => activity.push("app", `Error: ${e.message}${e.filename ? ` (${e.filename.split("/").pop()}:${e.lineno})` : ""}`));
window.addEventListener("unhandledrejection", (e) => activity.push("app", `Unhandled: ${e.reason?.message ?? e.reason}`));
activity.push("info", `Deck opened (${navigator.userAgent.match(/(iPad|iPhone|Android|Windows|Mac OS X|Linux)/)?.[0] ?? "browser"}, ${window.innerWidth}×${window.innerHeight})`);

startScreens();
start();
startLook();
startShortcuts();
// Linked pages open by themselves when their scene comes up (never switches tabs).
startSceneFollow({ state, deck, deckPage, setDeckPage, editing: deckEditing, follow });
render(<App />, document.getElementById("app"));

// Block pinch-zoom gestures iOS Safari still allows despite user-scalable=no.
document.addEventListener("gesturestart", (e) => e.preventDefault());
