import { render } from "preact";
import "./styles.css";
import { App } from "./app.jsx";
import { start, state, deck, deckPage, setDeckPage, deckEditing, follow } from "./store.js";
import { applyTheme } from "./lib/theme.js";
import { startSceneFollow } from "./lib/sceneFollow.js";

applyTheme();

start();
// Linked pages open by themselves when their scene comes up (never switches tabs).
startSceneFollow({ state, deck, deckPage, setDeckPage, editing: deckEditing, follow });
render(<App />, document.getElementById("app"));

// Block pinch-zoom gestures iOS Safari still allows despite user-scalable=no.
document.addEventListener("gesturestart", (e) => e.preventDefault());
