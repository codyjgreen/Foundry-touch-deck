# Using the deck

A tour of the deck, tab by tab. Most of it works in an empty world with no setup. For building your own pages of keys, see [Building your deck](Building-your-deck.md).

![The whole deck on an iPad: the header with roll mode and visibility at the top, the six tabs under it, a page of keys, and the pinned hotbar with Prev, Next Turn, Snuff all and Lights on at the bottom](images/deck-tablet.png)

## The short version

| I want to… | Go to |
|---|---|
| Start combat, play music, run a macro | **Deck** |
| Hit, damage, heal or add a condition to a token | **Token** |
| Run the turn order | **Token** (combat tracker), or **Next Turn** in the bottom bar |
| Roll a check or save for the whole party | **Party** |
| Apply damage from a roll, or roll a group save | **Rolls** |
| Open doors, change lights, darkness or weather | **Scene** |
| Draw on the map, point with a laser, add walls | **Scene > Sketch** |
| Show a handout to the players | **Journals** |
| See what's connected | Tap the world's name at the top |

The rest of this page explains each tab in detail.

## The header

The bar at the top is always there.

- **Connection dot and text.** Your world's name when everything is connected. Tap the dot to open the [Status page](#the-status-page).
- **Roll mode:** **Disadv.**, **Normal** or **Adv.** for rolls you make from the deck.
- **Adv. resets / Adv. stays:** with **Adv. resets**, Adv. and Disadv. go back to Normal after each roll. Switch it to **Adv. stays** to leave them on.
- **Who sees rolls:** **Public**, **GM**, **Blind** or **Self**.
- **Appearance** (the sun/moon button, top right): light, dark or match the device; a **theme** (GM Screen, Parchment & Ink, Arcane Night, Neon Terminal, Verdant Grove, Gothic Horror, Frostbound, High contrast), each with a live preview; an **accent** colour (any colour, and text on it stays readable); and **text size** (Normal, Large, Larger). Picking a theme changes this device only; **Make … the deck default** changes every device that has **This device follows the deck default** ticked. Light/dark and text size are always per device.

On a phone, the roll settings fold into one button to save room. Tap it to open them.

## The pinned hotbar

The strip at the bottom shows on every tab. It holds keys you want everywhere, like **Previous** and **Next** turn. You can edit it from **Edit deck** on the Deck tab.

If you also have macros on your Foundry hotbar, a **Macros** button sits at the right end. Tap it to see your Foundry macro hotbar instead (all 5 pages, kept in sync with Foundry). Tap **Deck** to go back.

## Deck

Your own pages of keys. Page tabs run along the top. Each key has an icon, a colour and an action: start combat, set darkness, play a playlist, roll a table, run a macro, and many more.

- **Each world has its own deck.** Open another world in Foundry and the tablet switches to that world's pages by itself. The first time, it offers to set up the deck for that world or copy another world's deck.
- A new deck shows a **Set up your deck** box. Tap **Set up the deck** and the deck looks at your world and offers ready-made pages (combat, music, macros, this scene, party checks, weather, effects, tables, moods). You tick the ones you want and rename them. You can run it again later from **Edit deck > Add pages ▾ > Suggested pages**.
- Many keys are **live**: a music key lights up while it plays, a Next turn key shows whose turn is next, a Pause key shows PAUSED.
- Keys that are easy to regret (End combat, Stop all audio, activating a scene) need a **press and hold**. A quick tap only says "Keep holding to confirm".
- HP and condition keys answer with **Undo** for a few seconds, which puts back exactly what that tap changed.
- The **All macros** page, always the last tab, lists every macro in your world with a search box. One tap runs it. No setup needed.
- Pages can be **linked to scenes**. They open by themselves when that scene comes up, and can hide on other scenes.
- **Device profiles** let each iPad or laptop show its own pages.
- Your layout is saved on the relay, so every device sees the same deck.

Tap **Edit deck** to change things. See [Building your deck](Building-your-deck.md).

## Token

The token you select in Foundry.

![The Token tab on an iPad: a goblin's portrait, HP, AC and conditions, damage and heal buttons, its rolls and attacks, and the combat tracker beside it](images/token-tablet.png)

- **Nothing selected?** A **token picker** lists the PCs, hostiles and others on the scene, with search. Repeated monsters are numbered, like "Skum #3". Tap one to select it.
- **Something selected:** the portrait, HP bar, AC, defenses, resources and conditions, plus damage and heal buttons.
- **Rolls:** saves, ability checks, skills, initiative and attacks (Hit, Dmg, Crit). On PF2e each multiple-attack-penalty step has its own button.
- **Statblock:** the full creature with traits, actions, spells and lore. Tap an inline roll in it to roll in Foundry.
- **Target**, **Hide**/**Show** and a searchable **Conditions** drawer act on every selected token.
- **Lock:** keeps the Token tab on this token, on this device only, so clicking other tokens in Foundry doesn't switch it. While locked, Conditions, HP, rolls and attacks act on the locked token only, and a bar shows who is selected in Foundry meanwhile. The button reads **Locked** while it is on; tap it again, or **Unlock** on the bar, to follow Foundry's selection again. The lock pauses if Foundry shows another scene, and comes back when that scene returns. Token FX is hidden while locked, because it works on Foundry's selection.
- **Targeting:** press and hold a token in the picker or the combat tracker to target it. With a token selected, you can also tap a token in the **Targets** list to target it, and **Clear** removes every target. Current targets are listed first in the **Targets** section (beside the selected token), with a quick −/+ HP box that hits every target.
- **Attacks against targets:** **Hit** shows the total and Hit or Miss against each target's AC, with a one-tap **Roll damage**. The damage card applies **−N**, **½**, **×2** or heal to the targets. On D&D 5e it uses damage types, so resistances count.
- **Combat tracker** (alongside): add selected tokens, roll everyone's initiative, and for each combatant target, roll or set initiative, mark defeated or remove. Tap an initiative number to change it. There's also **Delay turn**, **Reaction used**, legendary-action chips, lair reminders, a **concentration check** card whenever a concentrating creature loses HP, and numbered **Quick pick** chips for repeated monsters.

- **Effect timers:** each combatant shows its timed spells and conditions with what's left (**Bless 3r**, **Hex 1t**). When a turn passes and one runs out, the deck says so ("Bless ends on Hans") with a **Remove** button (checked again when you tap it). Effects that come from an item are a reminder only: change those on the sheet.
- **Quick encounter:** search monsters from your world and every creature compendium, pick how many of each (up to 20), and tap **Place hidden**. They're dropped hidden in the middle of your view in Foundry. Then **Hold: reveal & fight** unhides them, adds them to combat, rolls their initiative and starts. Compendium monsters are copied into a **Quick encounters** folder the first time and reused after that. It works mid-fight for reinforcements too. **Reveal & fight** then reveals exactly the creatures you just placed, so other hidden tokens stay secret.

The "Next" marker (and the Next turn key) skips defeated combatants only when Foundry's **Skip Defeated** combat setting is on, just like Foundry.

With some optional modules, the Token tab also has Token FX, loot piles and more. See [Optional modules](Optional-modules.md).

## Party

Your GM screen.

<img src="images/party-phone.png" width="320" alt="The Party tab on a phone: four characters, each with HP, AC, passive scores and whether their player is online">

- **Party:** every player character with HP, AC, passive Perception, Insight and Investigation, spell DC, conditions, concentration, inspiration, and whether their player is online.
- **Tap a character** for a damage and heal keypad (it works even when they aren't on the scene), select and pan to them, or open their sheet. Each HP change has **Undo**.
- **Party roll:** roll a check or save for the whole party at once and see the results on the deck, with an optional DC for pass or fail. Who sees it follows the header unless you change it. Pick Blind for a secret roll. A **Secret party roll** key on the Deck tab shows the same results in a panel.
  - **Who rolls:** **I roll** rolls for everyone from the deck (secret rolls possible). **Players roll** sends each player a prompt in Foundry to roll with their own dice, using the game system's own roll window (they choose advantage and so on). Results fill in on the deck as they come in. A character with no player online, or whose player picks **Not now**, gets a **Roll for them** button that rolls secretly (Blind). The choice is remembered on each device. Players need the module enabled in the world (it is, once the GM enables it) and must be logged in.
- **Roll tables** with search.
- **Pause game.**
- **The clock:** the world time (shows your calendar's date if you use a calendar module), with steps from +1 round to +8 hours under **Move time on**.
- **Short rest…** and **Long rest…** for the whole party. They preview what each character gets back, then list what they actually got.
- **Session recap:** what happened this session, ready to paste into Discord or a journal: fights and rounds, who was defeated, the party's damage and healing, who dropped to 0 HP, natural 20s and 1s, XP, loot and coin, and in-game time. It's counted on the GM's computer only (nothing is written to the world). **Hold: start a new session** clears it for next time.
- **Players' view:** **Bring players here** moves every player to the scene you're viewing. **Look here** pings a token for everyone.

If the Party tab is empty or wrong, assign each player their character in Foundry (**Settings > Users >** the player **> Character**). See [Who counts as the party](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/docs/BUILD-YOUR-DECK.md#8-who-counts-as-the-party).

## Rolls

Every roll made in Foundry, newest first.

<img src="images/rolls-phone.png" width="320" alt="The Rolls tab on a phone: recent rolls with totals and formulas, and damage buttons to apply them">

- Each roll shows who rolled, what for, the total and formula, crits, damage types, and Blind or whisper badges.
- Damage and healing rolls get **−N**, **½**, **×2** and heal buttons. They apply to your targets (or the selected token), and each has **Undo**.
- **Saves…** rolls every target's save at once, using the spell's DC when Foundry knows it. A table shows pass or fail for each creature and the HP each will lose after resistances. Adjust any row with ½, ×2 or a typed amount, then tap **Apply all**. **Undo** is there too. Tick **Players roll their own saves** (D&D 5e) to ask each online player in Foundry instead. The deck still rolls for monsters and anyone offline, and **Apply all** waits until everyone has answered. Tap **Pass/Fail** or re-roll on a row to decide for that player and close their prompt.
- **Dice tray:** build a roll by tapping dice. Adv./Disadv. from the header applies to a single d20.
- A one-line strip under the header always shows the latest roll, and the tab shows an unread badge.

## Traps (with Trapwright)

With [Trapwright](https://github.com/codyjgreen/trapwright/wiki) 0.2.1 or later, its questions for the GM come to the deck as cards, on any tab:

- **Trap spotted:** "Wren spotted Collapsing Roof. Passive Perception 17 vs DC 13." Tap **Show to** the player who found it, **Show everyone**, or **Keep hidden**.
- **Trap damage:** what each creature takes after its save, with **Apply** for each and **Apply to all**. Nothing changes on a sheet until you tap it.

Answer on the deck or in Foundry's chat, whichever is closer: the card closes in both places. **Later** hides a card on this deck only.

![Two trap cards on the deck: Poisoned Darts damage for Bram and Ilya with Apply buttons, and Wren spotting a Collapsing Roof with Show to Sam, Show everyone and Keep hidden](images/traps-tablet.png)

## Scene

Everything on the scene you're **viewing** in Foundry (which may not be the scene your players are on). The Scene tab has sections along the top:

<img src="images/scene-doors-phone.png" width="320" alt="The Scene tab on a phone, on its Doors section: each door on the map with a button to open, close or lock it">

- **Moods:** capture the scene's darkness, lights, ambient sounds, music and weather (plus an optional effect and handout) with **Capture current mood**, and bring it all back with one tap. An **Active** tag shows which mood matches right now. **Make key** puts a mood on the deck. To add an effect to a mood, edit it, set **Effect**, and pick from **Mood ideas** (fog, fire, darkness…) or the drop-downs. No effect names to remember; **Preview on the map** shows it first.
- **Sketch:** draw on the map with a finger or pencil and it shows on the map in Foundry. Pen, marker, a fading laser, eraser, ping, and **Walls** (a line becomes walls, a door or a secret door). Pinch with two fingers to zoom. See [Touch Sketch](Touch-Sketch.md).
- **Doors:** the doors nearest the selected token first, with **Open**, **Closed** and **Locked**, secret-door reveal, and close or lock all.
- **Lights:** a darkness slider and presets, light groups, automatic **Areas** (the lights near each map note switch together, for example "J13. Coral Maze"), and **Every light** sorted by distance from the selected token, with search.
- **Audio:** playlists, tracks, ambient sounds, and stop all.
- **Triggers:** Monk's Active Tiles and Region behaviors you can turn on and off.
- **Weather** (needs FXMaster): every weather and atmosphere preset as a toggle, several at once, plus clear all.
- **Effects** (needs Sequencer): search the JB2A or psfx effects database in any word order and tap to play on the selected or targeted tokens. An **On:** line shows who it plays on, with a token chooser. Sounds play for everyone, and your recent picks are kept. **Key** adds an effect key to a deck page.
- **Scenes:** every scene in the world, not only the ones in Foundry's navigation bar: those come first, then the rest grouped by folder. Search by scene or folder name. **View** a scene (only your view changes), or press and hold to activate it (moves the players).

Every door and light shows up even if you never named them. Map notes and light groups make the lists much easier to use. See [Set up your scenes](https://github.com/codyjgreen/Foundry-touch-deck/blob/main/docs/BUILD-YOUR-DECK.md#7-set-up-your-scenes-so-the-scene-tab-is-useful).

## Journals

![The Journals tab on an iPad: the journal list with search on the left, and a page open in the reader with a map and a Show players button](images/journal-tablet.png)

- **On this scene** lists the map's room notes by their linked page title. Tap one to read it, or the target button to pan your Foundry view there.
- **Search** looks through journal titles and page text.
- Pages are shown with clean formatting, with a page picker for long chapters. Links between journals work, and inline rolls roll in Foundry.
- **Show players** shows the open page to your players. **Show whole journal** shows the whole journal.
- **Maps and handouts:** tap or click a picture to open it full size. Zoom with a pinch, the mouse wheel or the + and − buttons, drag to move around, and double-tap or double-click to swap between the whole picture and 100%. On a keyboard: + and −, 0 to fit, 1 for 100%, the arrow keys to move, Esc to close.

## The status page

![The Status page: the relay, Foundry module and deck versions, the connected screens, and the activity log](images/status-tablet.png)

Tap the connection dot in the header. Anything that needs you comes first, under **Needs attention**: version mismatches, taps waiting to send, recent failures and keys that can't find their target. Then the **Status** page shows:

- whether the deck reaches the relay, and the relay reaches Foundry, with the delay;
- the deck, relay and module versions, with a note when they don't match (update the one that's behind; see [Updating](Updating.md));
- the game system and which optional modules were found;
- every key that says **Missing**, and why;
- **Screens** (Premium): every connected screen (iPad, laptop, a TV browser tab), what each one is showing, and since when.

### Screens (Premium)

Give each screen a name, such as "GM iPad", "Laptop" or "Player TV", so you can tell them apart. Every screen can rename itself, pick its own profile, and use **Show name on it**.

**The GM screen.** Only one screen, the GM screen, can change *other* screens. Tap **Make this the GM screen** in Status → Screens and type the PIN again. The role belongs to that one tab (it survives a reload). Making a different screen the GM screen later moves the role there. The list never shows IP addresses. On the GM screen you can:

- **Rename** a screen. It sees a short note saying who renamed it.
- **Profile**: choose which pages that screen shows (device profiles are set up in the Deck tab's edit mode).
- **Show name on it**: that screen shows its name in large text for a few seconds. Use this when you're not sure which tablet is which.
- **Hold: sign out**: sends that screen back to the PIN page and cancels its sign-in for good, so it can't quietly reconnect later; it needs the PIN again. Other tabs in that same browser share the sign-in, so they are signed out at the same time. (You can't sign out a tab that shares your own screen's sign-in; close it instead.)

Two tabs in one browser start with the same name, but each tab keeps its own name once you rename it.

If the Wi-Fi drops for a moment, taps that change the game and never reached Foundry are held for up to 90 seconds and sent when Foundry is back. A tap that was sent but lost its answer is never resent: the deck asks you to check Foundry instead, so a hit can't land twice.

## Help and keyboard shortcuts

**Status → How the deck works** explains every key state, the roll band, and the Token and Party controls. On a laptop, press **?** to open it.

| Key | Does |
|---|---|
| 1 – 6 | Switch tabs: Deck, Token, Party, Rolls, Scene, Journals |
| N | Next turn (Shift+N: previous turn), when combat has started |
| A / D | Advantage / Disadvantage on the next roll (press again for Normal) |
| W | Who sees rolls: Public → GM → Blind → Self |
| ? | Open the help |
| Esc | Close a panel |

Shortcuts are paused while you type in a box, edit the deck, or have a panel open.

## Supported game systems

- **D&D 5e (dnd5e 6.x)** and **Pathfinder 2e (pf2e 8.x)** have full support.
- **Any other system** gets a simpler version: HP from the token's bar 1, items listed as "Use" buttons, macros, and everything on the Scene and Journals tabs.
