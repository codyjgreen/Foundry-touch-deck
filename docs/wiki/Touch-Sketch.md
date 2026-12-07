# Touch Sketch

Draw on the map from your tablet, and it appears on the map in Foundry. It's great for a TV or table screen:

- Circle where the ambush is.
- Point at something with a laser that fades away.
- Drop a spell area ("Fireball here") sized in feet, or number the spots of an ambush plan.
- Sketch a room the players just found, and turn it into real walls and doors.

Your sketches are normal Foundry drawings, so everyone at the table sees them, unless you turn on **GM only**.

## Open it

On the deck, tap **Scene**, then **Sketch**.

You see the scene you're viewing in Foundry, with its map and tokens. If it says **No scene on the canvas**, open a scene in Foundry first.

![Touch Sketch on an iPad: the drawing tools above the map, and a red route drawn from the entrance to a circled room](images/sketch-tablet.png)

On a phone, the tools, buttons and colours each sit on one row. Swipe a row sideways to see the rest; a fade at the edge shows there's more. That leaves most of the screen for the map.

<img src="images/sketch-phone.png" alt="Touch Sketch on a phone: one row each of tools, buttons and colours, with the map filling the rest of the screen" width="300">

## Move around the map

- **One finger:** draws with the tool you picked.
- **Two fingers:** pinch to zoom, drag to move around.
- **Fit map** puts the whole map back in view.

### Apple Pencil (Pencil mode)
Turn on **Pencil** and only the pencil (or any stylus) draws. One finger drags the map and two fingers zoom, so a palm resting on the glass leaves no marks. The deck turns Pencil mode on by itself the first time it sees a pencil; tap **Pencil** to turn it off.

## The tools

| Tool | What it does |
|---|---|
| **Pen** | A solid line. Pick a colour and a size: **S**, **M** or **L**. |
| **Marker** | A wide see-through highlighter, good for shading an area. |
| **Line** | A straight line from where you touch to where you let go. |
| **Laser** | A line that fades away by itself after a couple of seconds. Use it to point at things. |
| **Spell area** | Pick **Circle**, **Cone** or **Line**, then drag from where the spell starts. It snaps to whole squares (5 ft, 10 ft…), shows its size as you drag, and appears in Foundry as a spell area with its measurements. |
| **Stamp** | Tap to drop a marker: numbers that count up (**1 2 3**, with **restart**), **✕**, **!**, **?**, **★**, or a short **Label** you type first. |
| **Eraser** | Rub over a line or stamp to remove it. For a spell area, rub across its middle or its edge. It only removes what the deck made, never your other drawings. |
| **Ping** | Tap a spot to ping it for everyone, like Foundry's own ping. |
| **Walls** | Draw a line and it becomes walls in Foundry, straightened a little. Choose **Wall**, **Door** or **Secret door** first. With **Snap to grid** on, the ends land on the grid. |
| **Room** | Drag from corner to corner: four walls around the room, on the grid. |
| **Door** | Tap a wall you sketched to put a door (one square wide) in it. Choose **Door** or **Secret door**. Tap a door again to make it a wall. |
| **Trap** | Only when [Trapwright](https://github.com/codyjgreen/trapwright) is on in the world. Pick a trap and its level (it starts at your players' average level), then tap the map to place it at its own size, or drag corner to corner to choose the size. It's a real Trapwright trap, hidden from players until they find it, so it works exactly like one placed in Foundry. Traps always land on the map. |

**GM only:** new lines, stamps and spell areas are only seen by GMs in Foundry, not on the players' screens or a TV signed in as a player. On the deck they look faded and dashed.

The deck remembers your tool, colour, size, spell area shape and toggles.

## Undo and clear

- **Undo** takes back the last thing you made from the deck: a line, stamp, spell area, set of walls, room, door or trap. It greys out when there's nothing left.
- **Hold: clear sketches** removes every deck sketch, stamp and spell area on this scene. Press and hold until it fills. Walls you sketched and traps stay.
- The **refresh** button reloads the map if it looks out of date.

## Sketching a room in three taps

1. Tap **Room** and drag from one corner of the room to the other.
2. Tap **Door**, then tap the wall where the door goes.
3. In Foundry, the room now blocks vision and movement, and the door opens like any other door.

For odd shapes, use **Walls** and trace the outline instead.

Walls drawn this way show on the deck in orange (walls), green (doors) and purple (secret doors).

## Placing traps

With Trapwright on, every trap on the scene shows on the deck map as a box with its name: red and dashed while hidden, amber once revealed, green when disarmed and grey after it has gone off. The eraser and **Hold: clear sketches** never remove a trap; use **Undo** straight away, or delete it in Foundry. Arm, disarm and fire traps from Trapwright's Scene Traps list in Foundry (Trapwright Premium also adds deck key actions for them).

## Good to know

- Sketches stay with the scene until you erase or clear them. Clear them at the end of a fight if you don't want them next session.
- Only GM screens can make walls, rooms and doors, and clear the map.
- Undo is kept by Foundry on the GM's computer: it's shared by every deck screen and starts empty when Foundry reloads.
- The Sketch tab follows the scene you're viewing in Foundry, not necessarily the one your players are on.
- If the tab says **Update the Touch Deck module**, update the module in Foundry and reload (see [Updating](Updating.md)).
