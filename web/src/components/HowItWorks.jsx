// "How the deck works": the meanings that used to live only in hover titles (touch can't hover),
// plus the keyboard shortcuts. Shown in Status; "?" jumps here.
import { SHORTCUTS } from "../lib/shortcutKeys.js";

const TOPICS = [
  ["Keys", <>Tap a key to run it. Keys marked <b>Hold</b> change something big (end combat, move the players): keep your finger down until the fill reaches the end. <b>On</b> means it's running now, <b>Turn</b> marks whose turn it is, and a dashed <b>Missing</b> key can't find what it points at (it's listed under Needs attention).</>],
  ["The roll band", <><b>Disadv. / Normal / Adv.</b> sets the next roll. <b>Adv. resets</b> goes back to Normal after one roll; <b>Adv. stays</b> holds it until you change it. <b>Public / GM / Blind / Self</b> is who sees the roll in Foundry. On a phone or an iPad held upright, tap the summary in the header to open it. While Adv. or Disadv. is armed, Attack buttons say so.</>],
  ["Latest roll", <>The pill beside the tabs (tablets and wider) is the newest roll in Foundry: its total, plus who rolled on wide screens. Tap it to open Rolls.</>],
  ["Token", <>Works on the token selected in Foundry, or the one you tap in Quick pick. <b>Dmg</b> and <b>Heal</b> (and the apply buttons in Rolls) show an <b>Undo</b> button for a few seconds. In combat, <b>Roll NPCs</b> rolls initiative for monsters only and <b>Roll all</b> for everyone. Press and hold a name in the initiative list to target it, or use its <b>…</b> menu, which also has Dmg and Heal for that creature. The last HP change keeps an <b>Undo</b> button for two minutes.</>],
  ["Pages and profiles", <>Deck pages hold your keys. Pages linked to a scene open by themselves when that scene comes up. A profile picks which pages a screen shows: set them up in the Deck tab's edit mode. Deleting, moving or replacing pages and keys offers <b>Undo</b> right away, and the edit toolbar keeps an Undo for older changes.</>],
  ["Your look", <>The palette button (top right) picks a theme pack, light or dark, an accent colour and the text size, for this screen or as the deck default.</>],
];

export function HowItWorks() {
  return (
    <section class="leaf mb-4" aria-label="How the deck works" id="how-it-works">
      <div class="bar">How the deck works</div>
      <dl class="ruled">
        {TOPICS.map(([t, body]) => (
          <div key={t} class="px-3 py-2.5">
            <dt class="font-semibold">{t}</dt>
            <dd class="text-ink-2">{body}</dd>
          </div>
        ))}
      </dl>
      <div class="border-t border-rule px-3 py-2.5">
        <p class="font-semibold mb-1.5">Keyboard (on a laptop)</p>
        <table class="w-full text-sm">
          <tbody>
            {SHORTCUTS.map((s) => (
              <tr key={s.keys} class="border-t border-rule first:border-t-0">
                <th scope="row" class="text-left py-1.5 pr-3 align-top whitespace-nowrap"><kbd class="num rounded-[3px] border border-rule-strong bg-leaf-2 px-1.5">{s.keys}</kbd></th>
                <td class="py-1.5 text-ink-2">{s.does}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p class="text-sm text-ink-2 mt-1.5">Shortcuts pause while you type in a box or edit the deck.</p>
      </div>
    </section>
  );
}
