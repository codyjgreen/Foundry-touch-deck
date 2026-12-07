# Touch Sketch

> Draw on your phone or tablet, and it appears on the map at the table.

Built on the `feat/touch-sketch` branch and merged into `main` on 2026-12-06: **Scene › Sketch** in the deck. Actions are listed in [PROTOCOL.md](PROTOCOL.md).

## What shipped (0.14.0)
Pen, marker, a fading laser (2.5 s), ping, a swipe eraser that only removes deck sketches, undo, hold-to-clear, and **Walls** (a drawn line becomes walls, a door or a secret door, straightened). Strokes are native Foundry Drawings flagged `flags.foundry-touch-deck.sketch`, so players see them and they're saved with the scene. Two-finger pinch zooms and pans. Clearing and making walls are GM-screen only. The user guide is [docs/wiki/Touch-Sketch.md](wiki/Touch-Sketch.md).

## Why
General drawing tools on Foundry v14 are already covered by Canvas Scribble (free) and Gambit's Enhanced Drawing (paid). What's missing is **touch-first drawing for in-person and hybrid tables**: the GM sketches with a finger or Apple Pencil on the deck, and it shows on the TV or table screen.

## First ideas (not scoped yet)
- A **Sketch tab** in the deck: the current scene as the background, draw on top, and strokes stream to Foundry (as native Drawings or a temporary overlay).
- Pen, highlighter, eraser, a fading laser or ping, shapes, text, colours and styles that stick.
- **Improvised rooms:** turn drawn lines into walls or doors with one tap.
- Later: players sketch from their own phones, with GM approval.

## Open questions
- Native Foundry Drawings (saved with the scene) or a temporary overlay?
- Free vs Pro split (first guess: pen, eraser and laser are free; shapes, text, sketch to walls and saved sketches are Pro).
- Should it work with Canvas Scribble when that's installed?
