# StickArcade 3D

The 3D graphics version of [StickArcade](https://github.com/miklosme/stickarcade), an arcade game I
made in highschool (2009).

The original was a GameMaker project. [`miklosme/stickarcade`](https://github.com/miklosme/stickarcade)
is its faithful browser port, built with `GPT-6 Astra`; play it at <https://stickarcade.miklos.dev>.
This repo started as a copy of that port and gives it 3D graphics.

**Work in progress.** Today it still plays and looks like the 2D port. The 3D graphics are not built
yet; see [Roadmap](#roadmap).

## The idea

It stays the same 2D game. Only the graphics change.

- **Stays exactly as it is:** the gameplay. The simulation, coordinate system, collision masks,
  hitboxes, hit frames, timers and animation frame counts are the original's, because the game is
  balanced around them. The menus, HUD and other UI also stay as the original 2D artwork.
- **Becomes 3D:** the characters (stickman, warrior, octopus, sheep, bean) and the props, drawn with
  WebGL. They play the original animations pose for pose.
- **Target look:** the miniature, gritty style of [Cinderwatch](https://github.com/kevintngo/cinderwatch):
  a scene drawn at about half resolution with an ordered dither, tilt-shift blur, vignette and film
  grain, lit by fire with moving shadows.

## Roadmap

Turning 2D drawings straight into 3D animation tends to come out unfaithful, so the animations go
through skeletons that a human checks first.

1. **Skeletons: done.** Every animated sprite (400 frames across the five characters and the crates)
   has one skeleton pose per original frame.
2. **Review: in progress.** I check each pose over the original art in the rig review page and report
   problems in words; an AI agent fixes the data. See [RIGGING.md](RIGGING.md).
3. **3D models and rendering: not started.** It starts once the skeletons are approved. The models
   will be driven by the reviewed poses, one per original frame, so gameplay timing can't drift.

## Run

```sh
bun install
bun run dev      # the game
bun run rig      # the rig review page (/rig.html)
```

Open the local URL printed by Vite. To play on a phone on the same Wi-Fi, open
the Network URL printed by Vite. The server listens on all interfaces for this.

In dev builds the game draws every character's skeleton over its sprite. Press **R** to hide the
skeletons and the game UI (for recording footage), and **R** again to bring them back. Production
builds never include the skeletons.

```sh
bun test
bun run build
bun run preview
```

`dist/` is the static production build. There is no server-side game state.

## Controls

- **Left/right arrows:** move.
- **S:** punch; **D:** kick.
- **Escape:** pause/resume. The original pause/continue/back buttons also work.
- **Touch:** drag/swipe the left half to move; lift to stop. Tap the right
  playfield above the ground line to punch or below it to kick (the split is
  `GROUND_LEVEL - 70`). Movement and attacks support simultaneous touches.

The original tutorial automatically plays when the best score is below 3,000.
Move more than 400 world units in both directions to complete the movement
lesson. The original tutorial artwork says “swipe”; keyboard players use the
arrow keys. The separate tutorial button always starts the tutorial.

The ten-entry scoreboard is saved to `localStorage` at death, before the death
animation finishes. The original name prompt then updates that entry. Reloading
keeps the scoreboard and last player name. Keys: `stickarcade.highscores.v1` and
`stickarcade.player-name`. Scores are local to this browser and origin. If storage
is unavailable, the current session remains playable with an in-memory board.

## Fidelity and source mapping

The original GameMaker project is archived in `vendor/StickArcade.gmz`. All artwork, animation
frames, sound effects, bitmap fonts, menus, and HUD graphics come from it. The game is built with
Vite, React, and React Three Fiber.

See [PORTING.md](PORTING.md) for numerical contracts, original source paths,
browser adaptations, and limits on comparing against the old runner.

The archived source is extracted to ignored `.cache/gamemaker/` by:

```sh
bun run import:original
```

This requires libarchive `tar` (included on macOS), which reads the 7-Zip GMZ
without GameMaker. It regenerates the lossless texture atlases in `public/assets/`
and the sprite/font metadata in `src/game/original.json`. These generated assets
are included, so ordinary install/build/play does not require extraction.

The simulation in `src/game/engine.ts` is separate from the renderer, which is why the graphics can
be replaced without touching gameplay. Vite dev
builds expose a read-only `window.stickarcadeSnapshot()` for coordinate inspection;
the production build omits it.
