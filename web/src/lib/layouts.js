// Ready-made layouts (the JSON files in docs/examples, built into the deck). Picking one hands it to the same
// "Add pages / Replace deck" choice as importing a file.
import anySystem from "../../../docs/examples/starter-any-system.json";
import dnd5e from "../../../docs/examples/starter-dnd5e.json";
import pf2e from "../../../docs/examples/starter-pf2e.json";
import table from "../../../docs/examples/starter-table.json";

export const LAYOUTS = [
  { id: "any", name: "Combat and table basics", system: null, layout: anySystem,
    about: "Start and run a fight, GM dice, daylight and night, music stop. Works in any game system." },
  { id: "table", name: "Table tools", system: null, layout: table,
    about: "Move time on, rests, Reveal & fight, bring players to your scene, Look here, darkness and lights." },
  { id: "dnd5e", name: "D&D 5e: checks and conditions", system: "dnd5e", layout: dnd5e,
    about: "Secret party Perception, Insight and Stealth, saves for the selected token, and the common conditions." },
  { id: "pf2e", name: "Pathfinder 2e: checks and conditions", system: "pf2e", layout: pf2e,
    about: "Secret Perception, Stealth and Recall Knowledge, Fortitude/Reflex/Will, Rest for the Night, Off-Guard, Frightened, Grabbed." },
];

/** Layouts for this world first (its system), then the ones that work anywhere, then other systems. */
export function layoutsFor(system) {
  const rank = (l) => (l.system === system ? 0 : l.system == null ? 1 : 2);
  return [...LAYOUTS].sort((a, b) => rank(a) - rank(b)).map((l) => ({ ...l, other: l.system != null && l.system !== system,
    keys: l.layout.pages.reduce((n, p) => n + p.buttons.length, 0), pages: l.layout.pages.map((p) => p.name) }));
}
