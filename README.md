<h1 align="center">
  <img src="public/share/1.jpg" alt="StickArcade: a stick figure kicks a bean into the sky while four more charge at him across a farm" width="100%" />
</h1>

<p align="center">
  <b>A 2009 stick-figure arcade game, rebuilt with 3D graphics.</b><br />
  The gameplay stays frame-for-frame the original's. Everything you see is new.
</p>

<p align="center">
  <a href="https://miklosme.github.io/stickarcade/"><b>▶ Play it in your browser</b></a>
</p>

<p align="center">
  <img src="public/share/2.jpg" alt="The stickman punches the Skeleton's shield in front of the windmill" width="32%" />
  <img src="public/share/3.jpg" alt="The stickman punches a falling crate to splinters" width="32%" />
  <img src="public/share/4.jpg" alt="The stickman stands surrounded by the Skeleton, beans, a sheep and an octopus" width="32%" />
</p>

[StickArcade](https://github.com/miklosme/stickarcade) is an arcade game I made in highschool. The
original was a GameMaker project. [`miklosme/stickarcade`](https://github.com/miklosme/stickarcade)
is its faithful browser port, built with `GPT-6 Astra`; play it at <https://stickarcade.miklos.dev>.
This repo started as a copy of that port and gives it 3D graphics.

**Why:** I use this project to learn how to make state-of-the-art 3D graphics with coding agents.
AI agents write the code, the models and the animation data; I direct and review. The game is a
good test case because it is small, its art and gameplay are fixed, and the 3D result can be
checked against the original frame by frame. The workflow docs ([RIGGING.md](RIGGING.md),
[MODELS.md](MODELS.md), [AGENTS.md](AGENTS.md)) record what has worked so far.

The game draws the five characters and the crates as lit 3D models with soft contact shadows
([RENDERING.md](RENDERING.md)), pick-ups and particles as new-style 2D sprites ([ART.md](ART.md)),
and the stage as repainted 2D parallax layers ([STAGE.md](STAGE.md)). See [Roadmap](#roadmap).

## The cast

![The cast as 3D concept art: bean, sheep, stickman (the player), Skeleton, octopus and crate](concept-art/renders/02-cast/cast--hero-ring-head.webp)

_Concept art of the cast at their true relative sizes, made by an image model from the original
sprites. Left to right: bean, sheep, stickman (the player), Skeleton, octopus, crate. It set the
look the 3D models follow. More in [`concept-art/`](concept-art/README.md)._

## The stage

![The stage: a windmill, golden trees, a red barn and cypresses in the haze, over grass and red soil](concept-art/renders/04-scenes/scene-foliage.webp)

_The farm the fight takes place on. It is 2D on purpose: painted parallax layers cut out of concept
frames like this one ([STAGE.md](STAGE.md))._

## The idea

It stays the same 2D game. Only the graphics change.

- **Stays exactly as it is:** the gameplay. The simulation, coordinate system, collision masks,
  hitboxes, hit frames, timers and animation frame counts are the original's, because the game is
  balanced around them.
- **Becomes 3D:** the characters (stickman, Skeleton, octopus, sheep, bean) and the crates, drawn
  with WebGL. They play the original animations pose for pose. The pick-ups and the saw wheel are
  3D models too, and smoke is a particle system ([RENDERING.md](RENDERING.md)). The pick-up glow,
  planks, mud and the swing trail are redrawn as new-style 2D sprites ([ART.md](ART.md)).
- **Is repainted, in 2D:** the stage, the title logo, and the UI sprites (buttons, HUD panels,
  icons, score digits, prompts and tutorial hands). The camera only scrolls sideways, so a 3D stage
  would show nothing a painting does not; its parallax layers are cut out of the concept art with
  an image model ([STAGE.md](STAGE.md)), and the UI sprites are remade in the wood-graffiti logo's
  look at 2× game size ([ART.md](ART.md)). The high-score bitmap fonts and single-colour fade
  overlays stay the original's.
- **Target look:** the polished 3D look of a top-earning mobile game.

## Roadmap

Turning 2D drawings straight into 3D animation tends to come out unfaithful, so the animations go
through rigs that a human checks first.

1. **Rigs: done.** Every animated sprite (400 frames across the five characters and the crates)
   has a rig: one pose per original frame.
2. **Review: done.** I checked each pose over the original art in the rig review page and reported
   problems in words; an AI agent fixed the data. See [RIGGING.md](RIGGING.md).
3. **Concept art: done.** Image-model pictures of every object set the look. See
   [concept-art/](concept-art/README.md).
4. **3D models: in the game.** Models for all five characters and the crate are built in Blender through
   the Blender MCP server (`blender/models/`). See [MODELS.md](MODELS.md).
5. **Rigged 3D in the game: playable.** All six models are posed from their reviewed rigs, lit by the
   stage's sun, and drawn in the game with contact shadows, alongside new-style 2D sprites for
   pick-ups and particles. See [ANIMATION.md](ANIMATION.md) and [RENDERING.md](RENDERING.md).

## Run

```sh
bun install
bun run dev      # the game
bun run rig      # the rig review page (/rig.html)
bun run viewer   # the viewer for the models made in Blender (/viewer.html)
```

Open the local URL printed by Vite. To play on a phone on the same Wi-Fi, open
the Network URL printed by Vite. The server listens on all interfaces for this.

```sh
bun test
bun run build
bun run preview
```

`dist/` is the static production build. There is no server-side game state.

## Publish

The game is published to GitHub Pages at <https://miklosme.github.io/stickarcade/> by the "Deploy
to GitHub Pages" action, which only runs when started by hand (Actions, "Run workflow").

The X button on the score screen opens a post with the score and a link to one of four Share
pages, picked at random. Each page shows one of the illustrations at the top of this file as the
post's picture and sends the visitor on to the game. `bun run share:build` writes the pages and
their pictures from `concept-art/renders/09-share/`; the address and the post's text are in
`src/share.ts`.

## Controls

- **Left/right arrows:** move.
- **S:** punch; **D:** kick.
- **Escape:** pause/resume. The original pause/continue/back buttons also work.
- **Touch:** drag/swipe the left half to move; lift to stop. Tap the right
  playfield above the ground line to punch or below it to kick (the split is
  `GROUND_LEVEL - 70`). Movement and attacks support simultaneous touches.

The original tutorial automatically plays when the best score is below 3,000.
Move more than 400 game pixels in both directions to complete the movement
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

## License

© 2026 Miklos Megyes. StickArcade 3D (the code, the art, the 3D models, the music and the
original game in `vendor/`) is licensed under
[Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)](LICENSE).

- **You may** copy, share, modify and build on it, for any non-commercial purpose.
- **You may not** sell it, or use it or a modified version primarily for commercial advantage or
  money.
- **If you share it**, including a modified version, **you must** give credit: name StickArcade by
  Miklos Megyes, link to the original at <https://miklosme.github.io/stickarcade/> (where
  reasonably practicable), link to (or include) the license, and say if you changed it. Please put
  this credit where people will see it, such as your README and your game's credits or title
  screen.

The npm packages the game depends on keep their own licenses.
