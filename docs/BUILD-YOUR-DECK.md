# Build your deck

This guide is for GMs. You don't need to write code.

Your world doesn't have to be big or detailed. The deck works in an empty world, and every bit of setup you add makes it more useful. Start small. Add keys as you find yourself reaching for Foundry during a session.

Contents

1. [What works on its own, and what you set up](#1-what-works-on-its-own-and-what-you-set-up)
2. [Quick start: your first page in 10 minutes](#2-quick-start-your-first-page-in-10-minutes)
3. [Pages](#3-pages)
4. [Keys](#4-keys)
5. [Every key action](#5-every-key-action)
6. [Macros](#6-macros)
7. [Set up your scenes so the Scene tab is useful](#7-set-up-your-scenes-so-the-scene-tab-is-useful)
8. [Who counts as the party](#8-who-counts-as-the-party)
9. [Journals](#9-journals)
10. [Optional modules and what they add](#10-optional-modules-and-what-they-add)
11. [Back up and share your layout](#11-back-up-and-share-your-layout)
12. [Recipes: ready-made page ideas](#12-recipes-ready-made-page-ideas)
13. [Troubleshooting](#13-troubleshooting)

---

## 1. What works on its own, and what you set up

### Works with no setup

These parts read your world directly. There is nothing to build.

| Where | What you get |
|---|---|
| **Token** tab | The token you select in Foundry: HP, AC, saves, skills, attacks, conditions, damage and heal. If nothing is selected, a list of tokens on the scene to pick from. The combat tracker sits next to it. |
| **Party** tab | Your player characters with HP, AC and passives. Party rolls, roll tables, Pause. The world clock with time steps and party rests. **Bring players here** and **Look here**. |
| **Rolls** tab | Every roll made in Foundry, newest first, plus a dice tray. |
| **Scene** tab | Moods, doors, lights, darkness, playlists, ambient sounds, scenes. Every door and light on the map is listed even if you never named them. |
| **Journals** tab | Search and read every journal. Show pages to players. |
| **Deck** tab, **All macros** page | Every macro in your world, searchable. One tap runs it. |
| Bottom bar | Four starter keys (Prev, Next Turn, Snuff all, Lights on). Or your own Foundry macro hotbar. |

A new deck also comes with a **Main** page of seven keys: Start Combat, Roll NPC Init, End Combat, Daylight, Night, Stop Audio and GM d20.

### Gets better with a little setup

| You do this in Foundry | The deck gains |
|---|---|
| Write macros | Keys for anything Foundry can do. See [Macros](#6-macros). |
| Put map notes on your scenes | Rooms and areas. Doors and lights get real names. Lights near each note switch on and off together. See [Map notes](#map-notes-give-you-areas-and-names). |
| Group your lights | One-tap groups like "Torches" or "Alarm". See [Light groups](#light-groups). |
| Make playlists | Music keys that show whether they're playing. |
| Assign characters to players | A correct Party tab. See [Who counts as the party](#8-who-counts-as-the-party). |
| Make roll tables | Table keys and the table list on the Party tab. |
| Install optional modules | Weather, effects, group rolls, loot piles and more. See [Optional modules](#10-optional-modules-and-what-they-add). |

---

## 2. Quick start: your first page in 10 minutes

You need the deck connected first (see the [README](../README.md)).

### The fast way: suggested pages (1 minute)

A new deck shows a **Set up your deck** box on the Deck tab. Tap **Set up the deck**. The deck looks at your world and lists pages it can build, each with the reason ("8 playlists with tracks", "FXMaster is active"):

| Page | When it's offered | Keys |
|---|---|---|
| **Combat** | Always | Add to combat, Start, Roll NPC init, Roll everyone, Previous, Next, Clear targets, End combat |
| **Music** | You have playlists with tracks | One key per playlist (up to 15), plus Stop audio |
| **Macros** | You have macros | Your Foundry hotbar in slot order, or the first 15 macros if the hotbar is empty |
| **(the scene you're viewing)** | A scene is open | The same keys as [Page from this scene](#page-from-this-scene), linked to that scene |
| **Party checks** | Players have characters | Secret party rolls for the usual calls (Perception, Insight, Stealth…) and saves, in your game system's terms |
| **Weather** | FXMaster is active | Each preset on or off, plus Clear weather |
| **Effects** | Sequencer is active | A few common effects found in your installed packs |
| **Tables** | You have roll tables | One key per table (up to 15); results go to you only |
| **Moods** | You saved moods | One key per mood |

Untick what you don't want, tap **Next**, rename pages if you like, then **Make N pages**. Nothing you already have is replaced, and one **Undo** takes all the new pages back. Pages you already have show **Have it** and start unticked. **Dismiss** hides the box for good.

You can run it again any time: **Edit deck > Add pages ▾ > Suggested pages**.

### The hands-on way


1. Open the **Deck** tab.
2. Tap **Edit deck** (top right). The edit toolbar opens.
3. Tap **New page**. Type a name, for example `Tonight`. Tap **Save**.
4. Tap **Add key**. The key editor opens.
5. Under **What it does**, choose **Next turn**. Change **Label** to `Next`. Pick an icon. Tap **Save key**.
6. Add five more keys the same way:

   | Label | What it does | Settings |
   |---|---|---|
   | `Start` | Start combat | (none) |
   | `NPC init` | Roll initiative for NPCs | (none) |
   | `Night` | Set darkness | Darkness 100%, Fade slowly: Yes |
   | `Music` | Play or stop a playlist | Pick a playlist from the list |
   | `Pause` | Pause or resume the game | Pause: Toggle |

7. Tap **Done**.

Now try it. Tap **Start** with a few tokens selected in Foundry. Tap **Next** to move the turn. Notice the keys change: **Next** shows the round and whose turn is next. **Music** lights up while it plays. **Pause** shows PAUSED.

Tip: inside the key editor, **Try it** runs the key once, so you can test it before you save.

---

## 3. Pages

A page is a grid of keys. Page tabs run along the top of the Deck tab. **All macros** is always the last tab.

Everything below happens in edit mode. Tap **Edit deck** to start and **Done** to finish.

### Add a page

1. Tap **New page**.
2. Type a name (up to 40 characters).
3. Tap **Save**. The new page opens, empty.

New pages go at the end of the tab row.

### Rename a page

1. Open the page.
2. Under **This page**, tap **Rename**.
3. Type the new name. Tap **Save**.

### Change how many keys fit in a row

Under **This page**, pick **3, 4, 5, 6 or 8 across**. On a phone the deck shows at most 3 across, and on a small tablet at most 4, whatever you pick. Keys grow to fill the width of the screen, up to a comfortable size, so fewer columns means bigger keys.

### Delete a page

Under **This page**, press and hold **Hold: delete page** until it fills. You can't delete your last page. Changed your mind? Tap **Undo**.

### Reorder pages

1. Open the page you want to move.
2. Under **This page**, tap **Move left** or **Move right**. Each tap moves the page tab one place.

The **All macros** tab always stays last.

### Page from this scene

This builds a whole page of live keys for the scene you are viewing in Foundry. It's the fastest way to get a useful page.

1. In Foundry, view the scene you want.
2. On the deck, tap **Edit deck**, then **Page from this scene**.

The new page is named after the scene. It contains:

- **Lights on** and **Snuff all**
- **Darkness 0%**, **50%** and **100%**
- One key per light group, and one per area (see [Set up your scenes](#7-set-up-your-scenes-so-the-scene-tab-is-useful))
- Up to 8 playlists (ones that have tracks)
- **Stop audio**
- If a combat is set up: up to 12 token keys for the combatants

Delete the keys you don't need. Change colours and labels as you like.

### Rebuild from this scene

Pages made with **Page from this scene** get a **Rebuild from this scene** button under **This page**. Use it after you add lights, groups or notes to the map.

Rebuild **replaces every key on the page** with a fresh set from the scene you are viewing now. Your edits to that page are lost. If you rebuild by mistake, tap **Undo**. The page keeps its name, columns and scene links.

### Pages for a scene (opens by itself)

A page can be **linked** to one or more scenes. When that scene comes up in Foundry, the deck opens the page for you. Linked pages show a pin icon on their tab.

- **Page from this scene** and the suggested scene page are linked automatically.
- To link any page: **Edit deck**, open the page, then under **Scenes** tap **Link to this scene** (the scene you're viewing) or pick one from **Scenes…**. Tap the **×** on a link to remove it.
- **Hide on other scenes** (shown once a page is linked) keeps the page's tab out of the way unless you're on its scene. In edit mode every page shows, so you can always find it.
- Pages made from a scene in an older version get a one-time **Link them** offer on the Deck tab.

**Follow scene** in the edit toolbar decides which scene counts. It's saved per device, so each iPad can differ:

| Setting | The deck opens the page linked to… |
|---|---|
| **Viewed** (default) | the scene you're viewing in Foundry |
| **Active** | the scene your players are on |
| **Off** | nothing; pages never switch by themselves (hiding still uses the viewed scene) |

The deck only switches when the scene **changes**. If you pick another page while on a scene, it stays put until the next scene change. It never switches while you're editing, and never changes the top tab: if you're on the Token tab, the right page is waiting when you go back to Deck.

Links are stored by scene id plus the scene's name, so a layout imported into another world still finds a scene with the same name.

### Copy Foundry hotbar

**Copy Foundry hotbar** makes a page called "Foundry hotbar" with one key per macro on your Foundry hotbar (all five hotbar pages). It's a copy: later changes to your Foundry hotbar don't change this page.

### The pinned hotbar (bottom bar)

The strip at the bottom shows on every tab. In edit mode it appears under the page as **Pinned hotbar**.

- Tap **Add key** there to add a key. It works like any other key.
- Tap a key to edit it. Drag its grip to move it.

If the pinned hotbar has keys and your Foundry macro hotbar has macros, a **Macros** button sits at the right end of the strip. Tap it to see your Foundry macro hotbar instead (all 5 pages, with arrows to switch page). Tap **Deck** to go back. If you delete every pinned key, the strip shows your Foundry hotbar on its own.

---

### Device profiles (different pages on different devices)

If you run the deck on more than one device, or for more than one campaign, profiles let each device show its own pages.

1. **Edit deck**. In the **This device** row, tap **New profile** and name it (`iPad`, `Laptop`, `Curse of Strahd`). This device now uses it.
2. Open each page and, in **Show on**, untick the profiles that shouldn't see it. A page with every profile ticked (the default) shows everywhere.
3. On another device, pick its profile in **This device**. **Every page** shows them all.

The profile is remembered per device. Outside edit mode the Deck tab says which profile it's using. **Hold: delete profile** removes it; its pages show everywhere again.

## 4. Keys

### Add a key

1. Tap **Edit deck**.
2. Tap **Add key** (the dashed square at the end of the page).
3. Fill in the key editor (below).
4. Tap **Save key**.

### The key editor

From top to bottom:

| Part | What it does |
|---|---|
| **Preview** | Shows the key as it will look. |
| **Try it** | Runs the key once, right now. |
| **Label** | The text on the key. Up to 40 characters. |
| **What it does** | The action. Grouped into Game, Combat, Rolls, Scene, and Sound and effects. See [Every key action](#5-every-key-action). |
| **Choose a ...** | Some actions show a searchable list: macros, playlists, tiles, tables or tokens. Tap one to fill in the key. If the label is still "New key", it takes the item's name. |
| **Settings** | The few choices that action needs. |
| **Icon** | See below. |
| **Colour** | Nine colours. Tap one. |
| **Advanced: raw parameters** | The key's settings as text. You can ignore this. See [Advanced settings](#advanced-settings). |

### Icons

- **Built-in icons.** Type in **Search icons** (fire, door, music, skull...) and tap one.
- **None.** Text only.
- **Your own picture.** Type an image path from your Foundry data into **Or an image path, URL or emoji**, for example `icons/svg/dice-target.svg`. Web addresses (`https://...`) work too.
- **Emoji.** Paste an emoji into the same box.

Macro, condition and token keys can use pictures from Foundry. When you pick a macro or a condition, the key takes its image (if you hadn't chosen an icon yet). A token key shows the token's portrait if you leave the icon on None.

### Colours

Colour is up to you. One habit that helps: give each kind of key its own colour. For example red for combat, indigo for darkness, amber for lights, emerald for music, violet for rolls.

### Change a key

In edit mode, tap the key. The editor opens. (Tapping a key in edit mode never runs it.) Change what you like and tap **Save key**. Close the editor without saving to cancel.

### Duplicate a key

Open the key in the editor and tap **Duplicate**. The copy appears right after the original, named "... copy", and the editor switches to the copy. This is the quickest way to make a row of similar keys, like four darkness levels or six conditions.

### Move a key

- **Drag:** in edit mode, each key has a grip in its top-left corner. Press the grip and drag the key to its new spot.
- **Buttons:** in the editor, the **<** and **>** buttons move the key one place earlier or later.
- **Keyboard:** focus the grip and use the arrow keys.

### Copy or move a key to another page

1. Open the key in the editor.
2. Tap **Copy to page…** or **Move to page…**.
3. Pick a page, or **Pinned hotbar**.

The key goes at the end of that page. **Copy** leaves the original where it is. **Move** takes it off this page and closes the editor.

### Delete a key

Open it in the editor and press and hold **Hold: delete key**.

### Undo

Every change in edit mode can be undone: adding, editing, moving and deleting keys and pages, and imports. Keys added from the Effects browser can be undone here too. **Undo** appears in the toolbar after your first change. It remembers your last 25 changes on that device. Reloading the page forgets them.

### Keys that need a press and hold

Some keys are easy to regret, so you can make them need a hold of about half a second. A "Hold" tag shows on those keys. A quick tap only says "Keep holding to confirm".

To turn it on or off for a key, tick or untick **Hold to confirm** in the key editor (under Colour).

These keys have it ticked to start with:

- End combat
- Activate a scene
- Stop all audio
- Every light on or off, when it turns lights **off**
- Several actions in order, when any of its steps is one of the above

You can untick it on these too, if you like.

### What live keys show

Many keys show what's true in Foundry right now:

| Key | Shows |
|---|---|
| Light group or area | Lit with an "On" tag when the group is on. Faded when off. A number for how many lights it has. |
| Playlist | Lit while playing. |
| Set darkness | Lit when the scene is at that darkness. |
| Next / Previous turn | The round (R3) and, on Next, who goes next. If Foundry's combat setting **Skip Defeated** is on, defeated combatants are skipped, just like Foundry's own Next. |
| Start combat | "In combat" and the round while a fight runs. "Not started yet" when an encounter is set up but not started. |
| Pause | Lit with PAUSED while the game is paused. |
| Condition | Lit when the (first) selected token has that condition. |
| Clear targets | How many tokens you are targeting. |
| Stop all audio | A note symbol while anything is playing. |
| Token key | The portrait, an HP bar, lit when selected, "Turn" when it's their turn. |
| Region behavior | Lit when the behavior is on. |
| Several actions in order | How many steps it has ("4 steps"). **Missing** if any step can't find what it points at. |
| Apply a mood | Lit with an "Active" tag when the scene matches the mood. A thinner ring and "Partly showing" when only some of it matches. |

A key with a dashed border and a **Missing** tag can't find what it points at. Maybe the playlist was renamed, the macro deleted, or the token or light group isn't on the scene you're viewing. Edit the key and pick the item again.

### Keys that do several things (Sequence)

One key can do a whole list of things in order: dim the lights, start the battle music, roll initiative, show a handout. Pick **Several actions in order** under **What it does**.

1. Tap **Add step**. Each step is a card with its own **What it does** menu, picker and settings, just like a normal key. Most actions can be a step; a sequence can't hold another sequence or a mood.
2. **Wait before this step** pauses before that step, up to 10 seconds. Use it to let a door animation or a sound play out.
3. Use the arrows on a card to move it earlier or later, the pencil to open or close it, and the bin to remove it. Up to 20 steps.
4. **Stop if a step fails** (on by default) skips the rest when one step fails, for example because a light group isn't on this scene. Untick it to run every step anyway.
5. **Try it** runs the whole list now.

When the key runs you see "4 of 4 steps done", or "Stopped at step 3: …" with the reason. If one of the steps is a **Secret party roll**, the results panel opens as usual. Roll steps use the header's Adv / Dis and Who sees it settings, like single roll keys. The whole sequence must finish within a minute.

Four actions are made for sequences and moods, because they set things to an exact state instead of toggling. Running them twice changes nothing, and nothing that is already playing restarts:

| Action | Does |
|---|---|
| **Lights exactly as they are now** | Tap **Use what's on now** to record which lights are lit. The key turns those on and, with **Turn every other light off**, the rest off. For one scene. |
| **Ambient sounds exactly as now** | The same for ambient sounds. |
| **Play only these tracks** | Tap **Use what's on now** to record what's playing. **Stop everything else** stops other playlists and tracks. |
| **Weather exactly as now (FXMaster)** | Records the running weather presets; the key starts the missing ones and stops the others. |

### Moods

A mood is a saved look and sound for a scene: darkness, which lights are on, ambient sounds, music, weather, an effect and a handout. One tap brings it all back. Moods are on the **Scene** tab under **Moods**.

**Capture the scene as it is.** Set the scene up in Foundry the way you like it, then tap **Capture current mood**. Give it a name and untick anything it should leave alone (Darkness, Which lights are on, Ambient sounds, Music playing now, Weather, Link to this scene). Tap **Save mood**.

**Apply it.** Tap the mood's card. A card that matches the scene right now shows an **Active** tag; "Partly" means only some of it matches. Weather, the effect and the journal aren't compared.

**Edit it.** Tap **Edit** on the card. Each part can be **Leave alone** or **Set**:

| Part | Set to |
|---|---|
| Scene | Linked to one scene. Tick **Switch to this scene first** to view that scene on the GM screen before the rest (players stay where they are). |
| Darkness | A level. |
| Lights | **Exactly as recorded** (tap **Record lights now**), and/or each light group or area On or Off. |
| Ambient sounds | Tap **Record ambient sounds now**. |
| Music | Whole playlists or single tracks, and **Stop everything else**. Tracks already playing keep playing. |
| Weather | FXMaster presets. Only shown with FXMaster. |
| Effect | A Sequencer effect, in the middle of the map or on the selected token, kept running if you like. No need to know its name: pick a **Mood idea** (fog, darkness, fire, magic circles, weather…) or walk the drop-downs (pack, effect, then its variants), and tap **Preview on the map** to see it first. You can still type a path. The mood's previous effect stops first. Only shown with Sequencer. |
| Journal | A journal or page to show the players. |

**Try it** applies the mood without saving. **Hold: delete mood** deletes it; its keys then show **Missing**.

**Make it a key.** Tap **Make key** on the card to add a key to the deck page you last had open, or pick **Apply a mood** in the key editor. Mood keys also work inside other pages and the pinned hotbar.

Lights and ambient sounds are recorded by id, so they belong to the mood's scene. On another scene a mood still sets darkness, light groups, music, weather, the effect and the journal, and skips the rest, unless it switches to its own scene first. Moods are saved with your layout and travel with **Export layout**.

### Layouts are shared

Your layout is saved on the relay, not on the tablet. Every device you sign in with sees the same pages, and an edit on one device shows up on the others straight away. Undo history stays on the device where you made the change.

---

## 5. Every key action

This is the full list from the **What it does** menu. "Selected token" always means the token selected in Foundry on the GM's screen. You can select one from the deck too: tap a token key, or pick one on the Token tab.

### Game

| Action | Use it for | Asks for |
|---|---|---|
| **Pause or resume the game** | A pause key. | **Pause**: Toggle, On or Off. |
| **Run a macro** | Anything the deck can't do by itself. See [Macros](#6-macros). | Pick a macro from the list, or type its **Macro name**. Typing a name unlinks the macro you picked, so the key runs the name you typed. |
| **Show a journal to players** | Handouts, maps, a recap. | **Journal name** (exact name of the journal). **Pop it open for players**: Yes or No. It shows the whole journal. |
| **Activate a scene** | Moving the players to the next map. Needs a hold. | **Scene name** (exact). |
| **Several actions in order** | One key for a whole routine. See [Keys that do several things](#keys-that-do-several-things-sequence). | The steps. |
| **Move time on** | Travel, a short break in the story, tracking spell durations. Calendar modules (Seasons & Stars, Simple Calendar Reborn) follow along. | **By**: 1 round, 1 minute, 10 minutes, 1 hour, 8 hours or 1 day. |
| **Party rest (short or long)** | End-of-fight short rests, camping. Every player character rests with no dialog (D&D 5e; PF2e has Rest for the Night only). A long rest needs a hold. On the Party tab, **Short rest…** and **Long rest…** first show what each character should get back (HP, hit dice, spell slots, uses, exhaustion), let you untick anyone not resting, and afterwards list what each one actually got. | **Rest**: Short or Long. **Move time on**: 1 hour or 8 hours too. |
| **Bring players to the scene I'm viewing** | Pulling everyone onto the map you've just set up, without activating it. Needs a hold. | Nothing. |
| **Look here** | "Look at this": pings the selected token for everyone. | **Move their view there too**: Yes or No. |
| **Title card (Scene Transitions)** | A chapter title or "Three days later…" over an image, then optionally a new scene. Needs Scene Transitions. | Pick a scene (or none). **Text on the card**. **Seconds on screen**. |

### Combat

| Action | Use it for | Asks for |
|---|---|---|
| **Start combat** | Starting a fight. With no encounter yet, it makes one from the selected tokens. | Nothing. |
| **Next turn** / **Previous turn** | Moving the turn. | Nothing. |
| **Add selected tokens to combat** | Adding monsters or late arrivals. Makes an encounter if there isn't one. | Nothing. Select tokens first. |
| **Roll initiative for NPCs** | Rolling for every non-player combatant who hasn't rolled. | Nothing. |
| **Roll initiative for everyone** | Rolling for everyone who hasn't rolled, PCs too. | Nothing. |
| **End combat** | Ending the fight. Needs a hold. | Nothing. |
| **Token key (portrait and HP, tap to select)** | A key for one important token: the boss, an NPC ally. Tap it to select that token in Foundry. | Pick a token from the scene you're viewing. **Pan to the token**: Yes or No. |
| **Condition on the selected tokens** | Quick condition keys: Prone, Poisoned, Bless. | Pick a condition from the list. **Apply**: Toggle, On or Off. |
| **Clear targets** | Dropping all your targets. | Nothing. |

**Conditions.** The list holds your system's conditions. With DFReds Convenient Effects it also holds every convenient effect (marked "Convenient Effect"). The key acts on **every selected token**. With Toggle, the first selected token decides: if it doesn't have the condition, all of them get it; if it does, it comes off all of them.

A token key belongs to one token on one scene. On other scenes it shows **Missing**.

**Reveal & fight** (Combat group, needs a hold) is for ambushes. Hide the monsters' tokens in Foundry ahead of time. One press unhides them, adds them to the combat (making one if needed), rolls their initiative and starts the fight. It reveals the selected hidden tokens if any are selected, otherwise every hidden token on the scene that isn't a player character. The key shows how many are hidden ("3 hidden"). The Token tab's initiative panel has the same button whenever hidden monsters are on the scene.

### Rolls

| Action | Use it for | Asks for |
|---|---|---|
| **Roll a formula** | A GM d20, a d100, a damage roll, a wandering monster check. | **Formula** (`1d20`, `2d6+3`). **Label**. **Who sees it**. |
| **Check for the selected token** | One skill, check or save for the selected token. | **Roll type**: Skill, Ability check or Saving throw. **Skill or ability**: see below. |
| **Secret party roll** | Rolling one check for every PC at once. Set Who sees it to Blind to keep it secret. | **Roll type**, **Skill or ability**, **Who sees it**. |
| **Group roll (Monk's TokenBar)** | Asking players to roll a group check themselves. | **Roll** (`perception`, `dex`...). **DC**. Needs Monk's TokenBar. |
| **Roll a table** | Random encounters, loot, rumours. | Pick a table. **Who sees it**. |

**Who sees it** can be **Header setting** (use the Public / GM / Blind / Self choice in the deck's header), **Everyone**, **GM only**, **Blind** or **Only me**.

**Skill and ability codes.**

- D&D 5e uses short codes. Skills: `acr` Acrobatics, `ani` Animal Handling, `arc` Arcana, `ath` Athletics, `dec` Deception, `his` History, `ins` Insight, `itm` Intimidation, `inv` Investigation, `med` Medicine, `nat` Nature, `prc` Perception, `prf` Performance, `per` Persuasion, `rel` Religion, `slt` Sleight of Hand, `ste` Stealth, `sur` Survival. Abilities and saves: `str`, `dex`, `con`, `int`, `wis`, `cha`.
- PF2e uses full skill names in lower case: `stealth`, `athletics`, `arcana`. Saves are `fortitude`, `reflex`, `will`. "Ability check" isn't available in PF2e.
- Other systems: these two roll keys don't work. Use **Roll a formula** or a macro instead.

The header's Adv / Dis setting applies to **Roll a formula**, **Check for the selected token** and **Secret party roll** keys.

When a **Secret party roll** key finishes, a panel opens with every character's total, highest first. Type a number in **vs DC** to mark each one Pass or Fail. Close the panel when you're done.

### Damage with saving throws (Fireball, breath weapons, traps)

You don't need a key for this. It's on every damage card:

- **Rolls** tab: a damage roll shows **Saves… DEX DC 15** when the spell has a save, or **Per target…** when it doesn't.
- **Token** tab: under a damage result, **Saves…**. Under the targets strip, type an amount and tap **Saves…** for traps and falling rocks.

The panel that opens:

1. **Saving throw.** Filled in from the spell when Foundry knows it ("From Fireball"). If the damage came from an attack with a save on the same item, it says "Guessed from …"; check it. Otherwise it starts on the last save you used. Pick the save, the **DC**, and what happens **On a save**: **Half**, **None** or **Full**. Untick **Targets roll a save** for plain damage per target.
2. **Roll saves.** Every target rolls at once. The header's Adv / Dis applies. Player characters roll with the header's "who sees rolls". Monster saves stay GM-only unless the header says Blind or Only me. **Skip the roll** lets you mark results yourself (for players rolling their own dice).
3. **The table**, one row per target: save total, a **Pass / Fail** chip (tap to flip it), **½** and **×2** for that one creature, and the HP it will lose. The number already counts resistance, immunity and vulnerability (D&D 5e). Type over it to apply exactly that amount. The ↻ button re-rolls one creature's save. "Immune or resists all of it" means it takes 0.
4. **Apply all.** The panel shows each creature's new HP and an **Undo** button.

**Undo** puts HP and temporary HP back as they were. If a creature's HP changed since (healed, hit again), it's skipped and you get **Undo anyway**. Undo doesn't reverse concentration checks, death-save failures or the defeated mark, and it's lost if Foundry reloads (it keeps the last 10 batches for 30 minutes). The plain **−N / ½ / ×2** buttons get an **Undo** button in their message too.

**PF2e:** the saves are Fortitude, Reflex and Will, rolled against the DC with PF2e's degrees of success. Choose **Basic** under **On a save** (it's the default in a PF2e world, and spells with a basic save fill it in): a critical success takes nothing, a success half, a failure full and a critical failure double. The chip shows all four (**Crit pass**, **Pass**, **Fail**, **Crit fail**); tap it to step through them.

Saves need D&D 5e or PF2e. In other systems the panel still works for per-target amounts.

### Running combat from the Token tab

The **Initiative** panel on the Token tab does more than move turns:

- **Change initiative:** tap the number on a row and type a new one. Enter or tapping away saves it.
- **Delay a turn:** **⋯ > Delay turn** moves the creature to just after the next one in the order. If it was their turn, the turn passes on. The row says **Delayed** until their turn comes round again.
- **Reactions:** **⋯ > Mark reaction used** puts **Reaction used** on the row. It clears by itself when that creature's turn starts.
- **Bosses (D&D 5e):** a creature with legendary actions shows a **Legend 2/3** chip. Tap it to spend one. **⋯** has **Give back** and **Refill**, and legendary resistances. They refill at the start of the boss's turn. A creature with a lair shows **Lair 20**, and the deck reminds you when the order passes its lair initiative.
- **Concentration:** when a concentrating creature loses HP (from the deck or anywhere in Foundry), a card appears at the bottom right on every tab: "Concentration · Hans. Took 12 damage while concentrating on Bless. DC 10". **Roll the save** rolls it in Foundry (monsters' saves stay GM-only unless the header says Blind or Self). If it fails, **End concentration** drops the spell.
- **Quick pick:** when several monsters share a name, numbered chips (**Goblin** 1 2 3 4) sit at the top of the token picker and in the Targets panel. Each chip shows that goblin's health. In the picker, tap selects and hold targets. In Targets, tap targets or untargets.

### Scene

| Action | Use it for | Asks for |
|---|---|---|
| **Light group on or off** | Torches, a chandelier, an alarm. | Pick a group from the list (groups on the scene you're viewing), or type it in **Group or tag**. **Lights**: Toggle, On or Off. See [Light groups](#light-groups). |
| **Area lights on or off (from map notes)** | All the lights in one room or area. | Pick an area from the list. **Lights**: Toggle, On or Off. See [Map notes](#map-notes-give-you-areas-and-names). |
| **Every light on or off** | Lights up or blackout. Off needs a hold. | **Turn lights on**: Yes or No. |
| **Set darkness** | Day, dusk, night. | **Darkness** slider. **Fade slowly**: Yes or No. |
| **Doors by tag** | Opening the portcullis, locking every cell. | **Tag**: a Tagger tag on the doors. **Set to**: Open, Closed or Locked. Needs Tagger. |
| **Trigger a tile (Monk's Active Tiles)** | Traps, teleporters, scripted events. | Pick a tile from the scene. Needs Monk's Active Tiles. |
| **Region behavior on or off** | Turning a region's effect on or off. | Pick from the list of regions and their behaviors ("Region · Behavior", with whether it's on now). **Disable**: Toggle, On or Off. |
| **Apply a mood** | A saved look and sound. See [Moods](#moods). | Pick a mood. |
| **Lights exactly as they are now** | A step for sequences: exactly these lights on. | **Use what's on now**. **Turn every other light off**: Yes or No. |

Light, area, door, tile and region keys work on the scene you are **viewing** in Foundry. Their lists show what's on that scene, so view the right scene before you make the key.

### Sound and effects

| Action | Use it for | Asks for |
|---|---|---|
| **Play or stop a playlist** | Music and ambience. | Pick a playlist. **Play**: Toggle, On or Off. |
| **Play only these tracks** | Switching music without restarting what's already playing. | **Use what's on now**. **Stop everything else**: Yes or No. |
| **Ambient sounds exactly as now** | A step for sequences: exactly these ambient sounds on. | **Use what's on now**. **Turn every other ambient sound off**: Yes or No. |
| **Stop all audio** | Silence. Needs a hold. | Nothing. |
| **Play an effect (Sequencer)** | A fireball, a heal glow, a sound effect. | **Effect path**, **Play on**: Selected token or Targets. **Scale**. Needs Sequencer and an effects pack such as JB2A. |
| **Stop lingering effects** | Clearing effects that stay on the map. | Nothing. |
| **Weather preset on or off (FXMaster)** | Rain, fog, snow on the scene. Several presets can run at once. | Pick a preset from the list. Needs FXMaster. |
| **Weather exactly as now (FXMaster)** | A step for sequences and moods: exactly these presets. | **Use what's on now**. Needs FXMaster. |
| **Clear all weather (FXMaster)** | Stopping every weather effect on the scene. | Nothing. Needs FXMaster. |
| **Set a playlist's volume** | Turning the music down for a speech. Every player hears the change. | Pick a playlist. **Volume**. |
| **Token effect on or off (Token Magic FX)** | A glow on the chosen one, flames on a burning creature. | **Preset name** (as in Token Magic, e.g. `glow`, `fire`). **On**: Selected tokens or Targets. **Effect**: Toggle, On or Off. |
| **Clear token effects (Token Magic FX)** | Removing every Token Magic effect from a token. | **On**: Selected tokens or Targets. |

The FXMaster keys only appear in the menu when FXMaster is active.

**Making effect keys the easy way.** You don't need to type effect paths:

1. Go to **Scene > Effects** and search, for example `fire bolt`.
2. Choose **On selected** or **On targets**. The **On:** line shows who the effect will play on. Use the token list next to it to select or target a token without leaving the tab.
3. Under **"Key" buttons add to**, pick the page (or **Pinned hotbar**) the new keys should go on.
4. Tap a result to try it. Tap **Key** next to it to add it to that page.

The new key plays that effect on selected tokens or targets, whichever you chose. Sound results make a key that just plays the sound. To undo, open the Deck tab, tap **Edit deck**, then **Undo**.

### Advanced settings

The **Advanced: raw parameters** box shows the key's settings as text (JSON). Most people never need it. One thing only works there today:

- **Macro arguments.** Add `"args": { "amount": 5 }` to a **Run a macro** key. See [Pass settings to a macro](#pass-settings-to-a-macro).

In an exported layout file you can also use other actions from [PROTOCOL.md](PROTOCOL.md) that aren't in the menu. The editor shows these as "(custom)". This is for tinkerers: there's no form for them.

---

## 6. Macros

A macro is a small saved command in Foundry. If the deck can't do something by itself, a macro can, and the deck can run it.

### Make a macro in Foundry

1. In Foundry, click an empty slot on the macro hotbar at the bottom of the screen. (Or open the Macro Directory and create a macro there.)
2. Give it a **name**. Pick an **image** if you like: the deck uses it.
3. Choose the **type**:
   - **Chat** sends its text to chat as if you typed it. Example: `/gmr 1d20` or a line of narration.
   - **Script** runs JavaScript. Copy one from a trusted source, or see the examples below.
4. Write the command. Save.

### Three ways to run macros from the deck

1. **All macros page.** Every world macro, A to Z, with search. Open the **All macros** tab on the Deck. Nothing to set up.
2. **Your Foundry hotbar.** Tap **Macros** at the right end of the bottom bar to see your Foundry hotbar, live. It follows the hotbar of the GM logged in on the computer running the bridge.
3. **A macro key.** In the key editor, choose **Run a macro** and tap the macro in the list. The key takes the macro's name and picture. Put it on any page, or on the pinned hotbar.

Want the whole Foundry hotbar as a page? Tap **Copy Foundry hotbar** in edit mode.

### Where macros run

Macros run in **your GM browser tab**, as the GM, just as if you clicked them in Foundry. So:

- The GM's Foundry tab must be open, with the deck connected.
- A popup or dialog the macro opens appears on the GM's screen, not on the tablet.
- Error messages from the macro appear in Foundry too.

### Macros that need a selected token or a target

When the deck runs a macro, `token` and `actor` mean the **first token selected in Foundry**. If nothing is selected, they are empty.

Ways to select a token without touching Foundry:

- Tap a **token key** on the deck.
- Pick the token on the **Token** tab.

Targets are your GM targets in Foundry (`game.user.targets`). To target from the deck, press and hold a token in the Token tab's picker or in the combat tracker. A **Clear targets** key drops them all.

Make your macro say something useful when nothing is selected:

```js
// Give the selected token 5 temporary hit points (D&D 5e)
if (!actor) return ui.notifications.warn("Select a token first");
await actor.update({ "system.attributes.hp.temp": 5 });
```

### Pass settings to a macro

One macro can serve several keys. Add arguments in the key's **Advanced: raw parameters** box:

```json
{ "id": "...", "name": "Temp HP", "args": { "amount": 10 } }
```

Leave the `id` and `name` that are already there. In the macro, the value is available as `args.amount` (and also as `amount`):

```js
const amount = args?.amount ?? 5;
if (!actor) return ui.notifications.warn("Select a token first");
await actor.update({ "system.attributes.hp.temp": amount });
```

Then duplicate the key and change only the number: "Temp HP 5", "Temp HP 10", "Temp HP 20".

### Macro tips

- **Name macros clearly.** The key label and the All macros list use the name.
- **Give macros an image.** It becomes the key's icon.
- **Renaming is safe** for keys you made from the list: they remember the macro itself. Keys where you typed a name need the name to match. (Typing in the name box after picking from the list switches the key to the typed name.)
- **Compendium macros don't show.** Only macros in your world appear. Import a compendium macro into the world first.
- **Very large worlds:** the deck lists the first 300 macros, A to Z.

---

## 7. Set up your scenes so the Scene tab is useful

The Scene tab always shows the scene you are **viewing** in Foundry. That may not be the scene the players are on. Every door, light, ambient sound and playlist shows up with no setup. The steps below make them easier to find and group.

### Map notes give you areas and names

Map notes (the journal pins on the Notes layer) do three jobs on the deck:

1. **They name doors and lights.** A door near a note called "Throne Room" is listed as "Door · Throne Room". If several doors share a room they are numbered, left to right and top to bottom: "Door 1 · Throne Room", "Door 2 · Throne Room". Without a nearby note, the name uses a compass direction like "Door · NW".
2. **They make light areas.** Every light belongs to the nearest note within 10 grid squares. The **Scene > Lights > Areas** list switches all of an area's lights at once. For a key, choose **Area lights on or off** and pick the area. Page from this scene makes a key for each area.
3. **They list rooms in Journals.** Notes linked to a journal appear under **On this scene** on the Journals tab.

How to set it up:

1. In Foundry, open the **Journal Notes** layer.
2. Place a note in each room or area. Link it to the room's journal page if you have one.
3. Give the note a short label, like `J13. Coral Maze` or `Kitchen`. If there's no label, the deck uses the linked page's name, then the journal's name.

Tip: many published adventures already have notes on every room, so areas work on them straight away.

### Light groups

A light group is a set of lights you switch together, like "Torches" or "Alarm". There are two ways to make one:

- **With Tagger:** give the lights the same tag.
- **Without Tagger:** open a light's settings. At the bottom of the Basic tab is a **Touch Deck group** field. Type a group name. To put a light in more than one group, separate the names with commas: `Torches, Hall`.

Groups appear under **Scene > Lights > Light groups**. To make a key, choose **Light group on or off** and pick the group from the list. You can also type a group name (capital letters don't matter).

Good to know: the deck turns a light "off" by hiding it in Foundry, and "on" by showing it. A light you hid in Foundry counts as off.

### Doors

Every door on the scene shows up. With a token selected, the nearest doors come first.

- To give a door its own name, give it a Tagger tag. The first tag becomes its name.
- **Doors by tag** keys need Tagger: tag every door you want to move together, like `Cells` or `Portcullis`.
- Secret doors show a **Reveal to players** button.
- There is no Touch Deck field for doors (only for lights).

### Sound

- **Playlists:** every playlist in the world shows on **Scene > Audio**. Open one to play single tracks.
- **Ambient sounds** on the scene show as toggles. They're named after the sound file, or after their first Tagger tag if they have one. Rename the file or tag the sound to get a clearer name.

### Monk's Active Tiles

With Monk's Active Tiles on, **Scene > Triggers** lists every tile that has at least one action. Give tiles a name in their Active Tiles settings so they're easy to find. Tiles fire with the selected tokens as the trigger, and inactive tiles are shown dimmed.

### Regions

**Scene > Triggers > Regions** lists every region that has at least one behavior. Tap a behavior to turn it on or off. Name your regions and behaviors in Foundry so the list makes sense.

### Scenes list

**Scene > Scenes** shows scenes that are in Foundry's navigation bar, plus the active and viewed scenes. **View** changes only your view. **Hold: activate** moves the players.

---

## 8. Who counts as the party

The Party tab and party rolls (on the Party tab and from keys) use the same list. The deck picks it like this:

1. **Characters assigned to players.** In Foundry: **Settings > Users >** the player **> Character**. (Right-clicking a player in the Players list and choosing **User Configuration** works too.) This is the best way.
2. Also, any linked player-owned character token on the scene you're viewing (a sidekick, for example).
3. If no one has a character assigned: every player-owned character.
4. If no one owns anything yet (a prep world): characters with a token on the scene.

Up to 16 characters show. A dot shows whether each player is online.

If the Party tab is empty, assign each player a character. That's usually all it takes.

---

## 9. Journals

The Journals tab needs no setup.

- **Search** looks at journal titles and page text.
- **On this scene** lists the scene's map notes that link to a journal. Each shows the linked page's title, with the pin's own label (like "Pin 02.1") underneath. Tap one to read it, or the target button to pan your Foundry view there.
- **Show players** shows the open page. **Show whole journal** shows the whole journal.
- Links between journals work. Inline rolls in the text roll in Foundry.

**Hidden journals.** Some modules store their data in journals. The deck hides journals whose name starts with `_`, or is one joined-up word with capitals in the middle, like `sequencerDatabase`. If one of your own journals is named like that (say `bossNotes`), it won't show while you browse. Search its exact name to find it, or rename it with a space.

To make a key that shows a handout, use **Show a journal to players** and type the journal's exact name.

---

## 10. Optional modules and what they add

None of these are required. Each feature appears only when its module is active in your world.

| Module | What it adds |
|---|---|
| **Tagger** | Tags become light groups, door groups (for **Doors by tag** keys) and names for doors, lights and ambient sounds. |
| **Monk's Active Tiles** | **Scene > Triggers** tile list and **Trigger a tile** keys. |
| **Sequencer** (with JB2A, psfx or another effects pack) | **Scene > Effects** browser (with a **Key** button to make effect keys), and **Play an effect** / **Stop lingering effects** keys. |
| **FXMaster** | **Scene > Weather**: every weather preset as a toggle, plus Clear all. **Weather preset** and **Clear all weather** keys. |
| **Monk's TokenBar** | **Group roll** keys, **Award XP** on the Party tab, and "make lootable" on the Token tab. |
| **Item Piles** | Turn a token into a loot pile from the Token tab, then open, lock, rattle, show or revert it. The panel lists what's **in the pile** (items and coins, updated live) with **−1** / **All** to take things out. **Add to pile** opens: **Items** (search your world and every item compendium, pick ×1/×2/×5/×10, tap **Add**), **Coins** (amount per coin, **Add coins** or **Take away**) and **Loot table** (roll any roll table ×1–×5 into the pile: item results become items, coin results coins). |
| **Monk's Break Time** | A **Call a break** key next to Pause on the Party tab. |
| **DFReds Convenient Effects** | Every convenient effect in the Token tab's Conditions list and in the condition key's list. |
| **Midi-QOL** (D&D 5e) | Attack buttons run the full Midi workflow. Turn it off in the module settings with **Use Midi-QOL for attacks**. When Midi is set not to apply damage itself ("no card" or "player characters only"), the Rolls tab lists **Waiting for you**: each target's damage with **Apply**, **½**, **×2** and **Skip**. Note: Midi-QOL 14.0.21 needs dnd5e 5.x; it won't load in a dnd5e 6 world. |
| **Monk's Enhanced Journal** | Journals open through core Foundry. **Slideshows** appear at the top of the Journals list: play for everyone, pause, next, previous, stop. Also a **Slideshow** key. |
| **Monk's Common Display** | **Table display** on the Party tab (under Players' view): what the display player shows (**My view**, **Whole scene**, **Combat**, **My token**) and which token it focuses on. Also a **Table display** key. |
| **Syrinscape Control** | **Syrinscape** in Scene > Audio: search moods and sounds, **Play**, **Key** (make a key), **Hold: stop all**. Needs Syrinscape signed in from that module's settings. |
| **Seasons & Stars** or **Simple Calendar Reborn** | The Party tab's clock shows the calendar's date. **Move time on** and rests move it. Without one, the clock reads "Day 3 · 14:05". |
| **Token Magic FX** | **Token FX** on the Token tab: every preset, tap to turn it on or off on the selected tokens. **Token effect** and **Clear token effects** keys. |
| **Scene Transitions** | **Title card…** on each scene in **Scene > Scenes**, and **Title card** keys. |

---

## 11. Back up and share your layout

Your whole deck (every page, the pinned hotbar and your moods) can be saved to a file.

### Export (back up)

1. Tap **Edit deck**.
2. Tap **Export layout**. The browser downloads `touch-deck-layout.json`.

Do this before big changes, and keep a copy somewhere safe.

### Import

1. Tap **Edit deck**, then **Import layout**.
2. Choose a layout file.
3. The deck asks what to do:
   - **Add pages** adds the file's pages after yours, and any of its moods you don't have yet. Your pinned hotbar stays as it is.
   - **Replace deck** swaps your pages and moods for the file's. If the file has a pinned hotbar, that's replaced too.
   - **Cancel** does nothing.

Made a mistake? Tap **Undo**.

### Starter layouts

**Edit deck > Add pages ▾ > Ready-made layouts** lists ready-made layouts, your world's system first. Pick one, then choose **Add pages** or **Replace deck** (Undo takes it back). The same files are here to download or share:

- [`examples/starter-any-system.json`](examples/starter-any-system.json): a **Combat** page (start, add, initiative, turns, Prone, clear targets, pause) and a **Table** page (GM dice, darkness, lights, stop audio). Works in any system.
- [`examples/starter-table.json`](examples/starter-table.json): **Table tools**: time steps, rests, Reveal & fight, bring players here, Look here, daylight and night. Any system.
- [`examples/starter-dnd5e.json`](examples/starter-dnd5e.json): a **Checks** page (secret party rolls and checks for the selected token) and a **Conditions** page. For D&D 5e.
- [`examples/starter-pf2e.json`](examples/starter-pf2e.json): secret Perception, Stealth and Recall Knowledge, Fortitude/Reflex/Will, Rest for the Night, and Off-Guard, Frightened, Grabbed and more. For PF2e.

### Sharing with other GMs

A layout file works in another world, but keys that point at your world's things won't find them there. Macro, playlist, tile, table and token keys will show **Missing** until the other GM picks their own. Moods keep their darkness, but their lights, sounds and music need recording again. Combat, darkness, dice and condition keys work anywhere.

---

## 12. Recipes: ready-made page ideas

Each recipe lists keys to add. "Setup" says what you need in Foundry first. Add only the keys you'll use.

### Combat page

Setup: none.

| Key | Action | Settings |
|---|---|---|
| Start | Start combat | |
| Add selected | Add selected tokens to combat | |
| NPC init | Roll initiative for NPCs | |
| Previous | Previous turn | |
| Next | Next turn | |
| Prone | Condition on the selected tokens | Prone, Toggle |
| Clear targets | Clear targets | |
| End | End combat | (needs a hold) |

Tip: put **Previous** and **Next** on the pinned hotbar too, so they're on every tab. The starter file `starter-any-system.json` has this page ready.

### Boss fight page

Setup: the boss token is on the scene. A boss playlist. Optional: Sequencer, a light group.

| Key | Action | Settings |
|---|---|---|
| (boss name) | Token key | Pick the boss token. Shows its HP. |
| Boss music | Play or stop a playlist | Pick the playlist |
| Lair lights | Light group on or off | Your group name, Toggle |
| Phase 2 | Several actions in order | Set darkness 75%, then **Play only these tracks** (the phase 2 track), then **Play an effect** |
| Roar | Run a macro | A macro that plays a sound or posts text |
| Blast | Play an effect | Easiest: **Key** in Scene > Effects, with On targets |
| Next | Next turn | |

### Session start and end page

Setup: a recap journal, an intro playlist, a lobby scene.

| Key | Action | Settings |
|---|---|---|
| Lobby | Activate a scene | Your lobby scene name (needs a hold) |
| Intro music | Play or stop a playlist | Pick the playlist |
| Recap | Show a journal to players | Your recap journal's name |
| Pause | Pause or resume the game | Toggle |
| Wake up | Secret party roll | Skill, `prc` (or any check you like) |
| Stop audio | Stop all audio | (needs a hold) |
| Start session | Several actions in order | Activate the lobby scene, play the intro music, wait 3 s, show the recap (needs a hold, because activating does) |

### Tavern or town scene page

Setup: a tavern playlist, a handout journal, a rumours table. Optional: a light group on the hearth.

Fastest start: view the scene in Foundry and tap **Page from this scene**. Then set the tavern up for the evening (hearth lit, darkness, music) and capture it as a mood under **Scene > Moods**. Then add:

| Key | Action | Settings |
|---|---|---|
| Tavern music | Play or stop a playlist | Pick the playlist |
| Hearth | Light group on or off | `Hearth`, Toggle |
| Evening | Apply a mood | Your evening mood (darkness, hearth, music in one tap) |
| Menu | Show a journal to players | Your handout's name |
| Rumour | Roll a table | Your rumours table, GM only |
| (barkeep) | Token key | Pick the NPC token |

### Dungeon crawl page

Setup: lights in groups or map notes. Optional: Tagger tags on doors, Monk's Active Tiles traps, a wandering monster table.

| Key | Action | Settings |
|---|---|---|
| Dark | Set darkness | 100% |
| Torches | Light group on or off | `Torches`, Toggle |
| (room name) | Area lights on or off | Pick the room's area |
| Portcullis open | Doors by tag | `Portcullis`, Open |
| Portcullis shut | Doors by tag | `Portcullis`, Locked |
| Trap | Trigger a tile | Pick the trap tile |
| Search | Secret party roll | Skill, `prc` |
| Wandering | Roll a formula | `1d6`, label "Wandering check", GM only |
| Monsters | Roll a table | Your encounter table, GM only |

### Travel and weather page

Setup: travel music, a random encounter table, an overworld scene. Optional: FXMaster.

| Key | Action | Settings |
|---|---|---|
| Overworld | Activate a scene | Your map scene name (needs a hold) |
| Road music | Play or stop a playlist | Pick the playlist |
| Day | Set darkness | 0% |
| Night | Set darkness | 100% |
| Navigate | Secret party roll | Skill, `sur` |
| Weather | Roll a formula | `1d20`, label "Weather", GM only |
| Encounter | Roll a table | Your encounter table |

With FXMaster, add **Weather preset on or off** keys (Rain, Fog...) and a **Clear all weather** key. Better still, make **Day** and **Night** moods: each sets darkness, the right music and its weather in one tap.

### Stealth and heist page

Setup: optional Tagger tags on doors and guard lights.

| Key | Action | Settings |
|---|---|---|
| Party Stealth | Secret party roll | Skill, `ste`, Blind |
| Stealth | Check for the selected token | Skill, `ste` |
| Guard lamps | Light group on or off | `Guards`, Toggle |
| Blackout | Every light on or off | No (needs a hold) |
| Lock down | Doors by tag | `Vault`, Locked |
| Alarm | Run a macro | A macro that plays a sound |
| Clear targets | Clear targets | |

---

## 13. Troubleshooting

### Start with the status page

Tap the **dot** next to the world name in the header. The status page shows:

- whether the deck reaches the relay and the relay reaches Foundry (with the delay in milliseconds);
- the deck, relay and Foundry module versions, with a note when they don't match (update the one that's behind);
- which optional modules Foundry has active;
- every key that says **Missing**, and why in words ("No lights in the group “Alarm” on “Goblin Cave”", "Needs FXMaster, which isn't active in this world").

### Taps during a Wi-Fi drop

If the deck loses Foundry for a moment, taps that change the game (doors, lights, combat, HP, music…) are held and sent when it's back, with a message saying how many. Taps older than 30 seconds are dropped rather than sent late. **Discard** in that message drops them straight away.

### A key shows a red message, or does nothing

The deck shows Foundry's reason in a message at the top. The common ones:

| Message | What to do |
|---|---|
| **Select a token first** | The key needs a selected token. Select one in Foundry, tap a token key, or pick one on the Token tab. |
| **No targets** / **Target a token first** | Target a token: press and hold it in the Token tab's picker or combat tracker. |
| **No active combat** | Start a combat first. |
| **Macro not found** | The macro was deleted or renamed. Edit the key and pick it again from the list. |
| **No lights in group "..."** | The group isn't on the scene you're viewing, or was renamed. Edit the key and pick the group (or area) from the list again. For a map-note area, use **Area lights on or off**, not Light group. |
| **No doors tagged "..."** | Check the Tagger tag on the doors. |
| **Unknown condition** | The key's condition isn't in this system (it may come from another system or a module that's off). Edit the key and pick a condition from the list. |
| **Playlist / Scene / Journal not found** | The name must match exactly. Pick from the list where there is one. |
| **No scene is being viewed** | Open a scene in Foundry. |
| **Foundry did not answer in time** | Foundry was busy, or a dialog is waiting on the GM screen. Look at the Foundry tab. |
| **Hold to confirm** | This key needs a press and hold. |

### A key has a "Missing" tag

It can't find what it points at on the scene you're viewing (a token, light group, playlist or macro). Maybe it's on another scene, or it was renamed or deleted. Edit the key and pick it again.

### A macro runs but nothing happens

- Look at the Foundry tab. The macro's errors and popups appear there.
- Does the macro use `token` or `actor`? Select a token first.
- Does it use targets? Target a token first.
- Try running it from Foundry's hotbar. If it fails there too, the problem is the macro.

### A macro isn't in the All macros list

- Only world macros are listed. Import compendium macros into the world.
- The list holds the first 300 macros, A to Z.

### The Macros button isn't on the bottom bar

It only appears when the pinned hotbar has keys **and** your Foundry hotbar has macros. If the pinned hotbar is empty, the bottom bar shows your Foundry hotbar by itself. If both are empty, there's no bottom bar.

### Page from this scene made only a few keys

The page is built from the scene's light groups, map notes, playlists and combatants. Add groups and notes (see [Set up your scenes](#7-set-up-your-scenes-so-the-scene-tab-is-useful)), then tap **Rebuild from this scene**.

### The Scene tab shows the wrong scene

It follows the scene you are **viewing** in Foundry. Switch scenes in Foundry, or use **Scene > Scenes > View** on the deck.

### The Party tab is empty or wrong

Assign each player their character in Foundry. See [Who counts as the party](#8-who-counts-as-the-party).

### The deck switched pages by itself

That page is linked to the scene that just came up (it has a pin icon). See [Pages for a scene](#pages-for-a-scene-opens-by-itself). To stop it, set **Follow scene** to **Off** on that device, or remove the page's link.

### A page tab disappeared

It's set to **Hide on other scenes**. Go to its scene, or tap **Edit deck** to see every page.

### Undo is missing

Undo shows only in edit mode, and only after you've changed something on this device since the page loaded.

### My edit didn't save

- "Deck was changed on another device — reloaded": someone edited the deck on another device at the same time. The deck loaded their version. Make your change again.
- "This layout is too big to save": the layout is over 512 KB. This usually comes from pasting a picture as a `data:` image in an icon. Use an image path or web address instead, or remove some pages.

### The deck won't connect

Look at the dot and text in the deck's header:

| Header says | What to do |
|---|---|
| **Relay offline** / **Connecting to the relay...** | The relay isn't running, or the tablet can't reach it. Start the relay. Check the tablet is on the same Wi-Fi. On Windows, allow Node.js on private networks in the firewall. |
| **Waiting for Foundry: log in as GM with the module on** | Open your world in the GM's browser **on the computer running the relay**. Check the module is enabled. If Chrome asks about local network access, click **Allow**. If Foundry asks to pair, tap **Allow** on the deck. |
| Your world's name | You're connected. |

Also check:

- Only one GM browser connects: the one Foundry treats as the active GM. If two GMs are logged in and the deck keeps waiting, try again with only the GM on the relay computer logged in.
- In Foundry, **Configure Settings > Foundry Touch Deck**: **Enable Touch Deck bridge on this browser** is on, and **Relay URL** is `ws://127.0.0.1:30500/ws` (unless you changed the port).

More install and connection help is in the [README](../README.md).
