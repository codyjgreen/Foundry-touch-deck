import { BaseAdapter } from "./base.js";
import { Dnd5eAdapter } from "./dnd5e.js";
import { Pf2eAdapter } from "./pf2e.js";

let adapter;
export function getAdapter() {
  if (!adapter) {
    adapter = { dnd5e: () => new Dnd5eAdapter(), pf2e: () => new Pf2eAdapter() }[game.system.id]?.() ?? new BaseAdapter();
  }
  return adapter;
}
