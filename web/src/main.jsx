import { render } from "preact";
import "./styles.css";
import { App } from "./app.jsx";
import { start } from "./store.js";
import { applyTheme } from "./lib/theme.js";

applyTheme();

start();
render(<App />, document.getElementById("app"));

// Block pinch-zoom gestures iOS Safari still allows despite user-scalable=no.
document.addEventListener("gesturestart", (e) => e.preventDefault());
