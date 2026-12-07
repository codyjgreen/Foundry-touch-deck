// The demo bridge for wiki screenshots: the same fake world as `npm run demo`, dressed for pictures.
// A friendlier world name, a four-person party and drawn portraits, so no image is ever broken.
// Started by test/visual/serve.mjs (see README.md here); nothing here is used by the module or the tests.
import fs from "node:fs";
import { install, Hooks } from "../../test/fake-foundry.mjs";

const dataDir = process.env.FTD_DATA_DIR;
const cfg = JSON.parse(fs.readFileSync(`${dataDir.replace(/[\/]$/, "")}/config.json`, "utf8"));

/** A small round portrait: a coloured disc with a letter, as an inline picture. */
const portrait = (letter, hue) => "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><defs><radialGradient id="g" cx="35%" cy="30%">` +
  `<stop offset="0" stop-color="hsl(${hue},55%,62%)"/><stop offset="1" stop-color="hsl(${hue},55%,28%)"/></radialGradient></defs>` +
  `<circle cx="64" cy="64" r="60" fill="url(#g)" stroke="hsl(${hue},40%,85%)" stroke-width="6"/>` +
  `<text x="64" y="84" text-anchor="middle" font-family="Georgia,serif" font-size="58" font-weight="bold" fill="#fff">${letter}</text></svg>`);

const fake = install();
for (const m of Object.values(fake.mods)) m.active = true;
fake.dfreds.active = true;

game.world.title = "The Sunken Keep";
// Every picture the deck might show gets a drawn portrait.
fake.pc.img = portrait("S", 45);
fake.token.document.texture.src = portrait("G", 110);
fake.tokenActor.img = portrait("G", 110);
for (const c of fake.combat.combatants.contents ?? [...fake.combat.combatants]) {
  c.img = portrait(c.name[0], c.isNPC ? 110 : 45);
}

// Three more player characters, each with their own player.
const party = [
  { id: "pc2", name: "Bram", cls: "Fighter", hp: [44, 49], ac: 18, prc: 13, ins: 11, inv: 10, hue: 0, player: "Jo", online: true },
  { id: "pc3", name: "Wren", cls: "Rogue", hp: [21, 33], ac: 15, prc: 17, ins: 14, inv: 15, hue: 140, player: "Sam", online: true },
  { id: "pc4", name: "Ilya", cls: "Wizard", hp: [27, 27], ac: 12, prc: 12, ins: 12, inv: 16, hue: 220, player: "Kit", online: false },
];
for (const p of party) {
  const actor = Object.assign(Object.create(Object.getPrototypeOf(fake.pc)), fake.pc, {
    id: p.id, name: p.name, img: portrait(p.name[0], p.hue), statuses: new Set(),
    system: {
      ...fake.pc.system,
      attributes: { ...fake.pc.system.attributes, hp: { value: p.hp[0], max: p.hp[1], temp: 0 }, ac: { value: p.ac }, inspiration: false },
      skills: { prc: { total: p.prc - 10, passive: p.prc }, ins: { total: p.ins - 10, passive: p.ins }, inv: { total: p.inv - 10, passive: p.inv } },
    },
    itemTypes: { spell: [], class: [{ name: p.cls, system: { levels: 5 } }] },
  });
  const user = { id: `u-${p.id}`, name: p.player, isGM: false, active: p.online, character: actor };
  actor.testUserPermission = (u) => u.id === user.id;
  game.actors.set(actor.id, actor);
  game.users.set(user.id, user);
}

// The journal page's map is a drawn cave plan instead of a missing file.
const cave = "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#e9dcc0"/>` +
  `<path d="M60 200 C90 90 220 70 300 120 S470 60 560 150 S600 330 470 330 S300 360 220 300 S40 320 60 200Z" fill="#cdb98f" stroke="#5a4630" stroke-width="6"/>` +
  `<path d="M300 120 C330 190 300 250 330 330" fill="none" stroke="#7a9cb8" stroke-width="10" stroke-linecap="round"/>` +
  `<circle cx="180" cy="200" r="14" fill="#b5492f"/><circle cx="450" cy="200" r="10" fill="#5a4630"/><circle cx="490" cy="260" r="10" fill="#5a4630"/>` +
  `<text x="320" y="385" text-anchor="middle" font-family="Georgia,serif" font-size="22" fill="#5a4630">The Smoke Cave</text></svg>`);
const page = await fromUuid("JournalEntry.j1.JournalEntryPage.p1");
page.text.content = `<p>The cave smells of <strong>smoke</strong>. A thin stream cuts the main chamber in two.</p><img src="${cave}" alt="Map of the smoke cave">`;

// Trapwright waiting on the GM: Wren spotted a trap, and a trap's damage is ready to apply. Answers mark the cards
// the way Trapwright does, so the deck's cards close. Only with WIKI_TRAPS=1 (for the trap pictures), so the
// other pictures stay clear of them.
if (process.env.WIKI_TRAPS) {
  const Doc = game.messages.contents[0].constructor;
  const now = Date.now();
  const changed = (m) => Hooks.callAll("updateChatMessage", m, {}, {}, game.user.id);
  const sighting = new Doc("ChatMessage", { id: "tw-sight", timestamp: now - 40_000, speaker: { alias: "Gamemaster" }, rolls: [], whisper: ["gm1"], blind: false, flavor: "",
    content: `<div class="trapwright-sighting"><p><strong>Wren spotted Collapsing Roof.</strong><br>Passive Perception 17 vs DC 13</p></div>`,
    flags: { trapwright: { sighting: { behavior: "tw.roof", token: "tw.wren", userIds: ["u-pc3"], names: "Sam", answer: null } } } });
  const damage = new Doc("ChatMessage", { id: "tw-dmg", timestamp: now - 20_000, speaker: { alias: "Gamemaster" }, rolls: [], whisper: ["gm1"], blind: false, flavor: "",
    content: `<div class="trapwright-result"><h3>Poisoned Darts</h3><ul class="trapwright-results">`
      + `<li><span><strong>Bram</strong> — Dexterity save 9 vs DC 13: failure · takes 7 piercing before resistances · Poisoned</span><button data-trapwright-apply="0">Apply</button></li>`
      + `<li><span><strong>Ilya</strong> — Dexterity save 11 vs DC 13: failure · takes 5 piercing before resistances</span><button data-trapwright-apply="1">Apply</button></li></ul></div>`,
    flags: { trapwright: { damage: { targets: [{ name: "Bram", applied: false }, { name: "Ilya", applied: false }] } } } });
  game.messages.set(sighting.id, sighting);
  game.messages.set(damage.id, damage);
  game.modules.set("trapwright", { active: true, version: "0.2.1", api: {
    placeTrap: async () => null, listPresets: () => [],
    answerSighting: async (m, choice) => { m.flags.trapwright.sighting.answer = choice; changed(m); return choice; },
    applyDamage: async (m, which) => {
      const t = m.flags.trapwright.damage.targets;
      const done = t.map((x, i) => (x.applied || (which !== "all" && which !== i) ? -1 : i)).filter((i) => i >= 0);
      for (const i of done) t[i].applied = true;
      changed(m);
      return done;
    },
  } });
  globalThis.fromUuidSync = (uuid) => ({ "tw.roof": { name: "Collapsing Roof" }, "tw.wren": { name: "Wren" } })[uuid] ?? null;
}

await import("../../module/scripts/main.js");
Hooks.callAll("init");
fake.settings.set("relayUrl", `ws://127.0.0.1:${cfg.port}/ws`);
fake.settings.set("secret", cfg.bridgeSecret);
Hooks.callAll("ready");
console.log("Wiki demo bridge connected.");
