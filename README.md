<h1 align="center">
  <a href="https://www.youtube.com/watch?v=xacehCHnFrA"><img src="https://img.youtube.com/vi/xacehCHnFrA/maxresdefault.jpg" alt="Watch on YouTube: I asked an agent swarm to make me a game" width="100%" /></a>
</h1>

<h1 align="center">
  <b>StickArcade</b>
</h1>

<p align="center">
  <b>Stick-figure arcade game in 3D.</b><br />
</p>

<h2 align="center">
  <a href="https://miklosme.github.io/stickarcade/"><b>▶ Play it in your browser ◀</b></a>
</h2>

<p align="center">
  <img src="public/share/2.jpg" alt="The stickman punches the Skeleton's shield in front of the windmill" width="32%" />
  <img src="public/share/3.jpg" alt="The stickman punches a falling crate to splinters" width="32%" />
  <img src="public/share/4.jpg" alt="The stickman stands surrounded by the Skeleton, beans, a sheep and an octopus" width="32%" />
</p>

[StickArcade](https://github.com/miklosme/stickarcade-legacy) is an arcade game I made in highschool. The
original was a GameMaker project. [`miklosme/stickarcade-legacy`](https://github.com/miklosme/stickarcade-legacy)
is its faithful browser port, built with `GPT-6 Astra`.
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

The gameplay stays the same. The graphics, sound effects and music are new.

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

## Run

```sh
bun install
bun run dev      # the game
bun run rig      # the rig review page (/rig.html)
bun run viewer   # the viewer for the models made in Blender (/viewer.html)
```

The dev server runs behind [portless](https://portless.sh), at
`https://stickarcade.localhost`. In a git worktree the branch name comes first, as in
`https://my-branch.stickarcade.localhost`, so several checkouts run side by side. To play on a
phone on the same Wi-Fi, run `PORTLESS=0 bun run dev` and open the Network URL printed by Vite.
The server listens on all interfaces for this.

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

## Install on a phone

In Safari on iPhone, open the game, tap Share, choose Add to Home Screen and leave Open as Web App
on if offered. Launch from the icon while online and wait for **Ready offline** before going
offline. The Global board needs a connection to refresh. Local scores stay in the current browser
or installed app.

The production build generates `sw.js` from the game files in `dist/`. A new version waits for
open games to close. To check offline play locally, use `bun run build` and `bun run preview`
on localhost, wait for the service worker to activate, then reload offline. The dev server skips
registration.

## Controls

- **Left/right arrows:** move.
- **S:** punch; **D:** kick.
- **Escape:** pause/resume. The original pause/continue/back buttons also work.
- **Touch:** slide on the left half and hold the thumb down to move; lift to
  stop. A thumbstick appears under the thumb while it moves the stickman, until
  the player has the hang of holding it. Tap the right
  playfield above the ground line to punch or below it to kick (the split is
  `GROUND_LEVEL - 70`). Movement and attacks support simultaneous touches.
  The whole screen takes touches: the black margins beside the game count as
  the side they are on.
- **Full screen:** on phones, the menu and the pause screen have a full-screen
  button next to the sound button where the browser supports it. On iPhone,
  whose Safari has none, add the game to the Home Screen to play it full screen.

The tutorial plays automatically until a run has scored 3,000, the Original's
threshold, and met all four enemies, each with its lesson. That is remembered in `localStorage` as
`stickarcade.tutorial-done.v1`; a new tutorial bumps the key's version, so
everyone plays it again.
Move more than 400 game pixels in both directions to complete the movement
lesson. The original tutorial artwork says “swipe”; this port's touch lesson
says “slide and hold” and shows the thumbstick; keyboard players use the
arrow keys. The separate tutorial button clears the flag and starts the game,
so runs are tutorial runs again until that happens once more.

The ten-entry scoreboard is saved to `localStorage` at death, before the death
animation finishes. The original name prompt then updates that entry. Reloading
keeps the scoreboard and last player name. Keys: `stickarcade.highscores.v1` and
`stickarcade.player-name`. Scores are local to this browser and origin. If storage
is unavailable, the current session remains playable with an in-memory board.

## Sound effects

The game plays one-shots from `public/assets/effects.mp3`. To edit a sound, change its recipe
in [scripts/sfx-build.ts](scripts/sfx-build.ts) and run `bun run sfx:build` with FFmpeg and
libmp3lame installed. Commit the MP3 and its clip times in `src/game/effects.json` together.
Both are included in the repository so normal builds need no audio tools.

[SoundGame](src/game/sound-game.ts) listens to the original simulation steps. A swing plays
once when its animation reaches frame 3. A landed strike adds a punch or kick and the sound
of what it hit. Each enemy has its own take on the Original's three hit recordings. The saw
wheel adds a short metallic rip to each of those impacts. Grass steps
draw from twelve shuffled takes. [GameAudio](src/game/audio.ts) keeps that shuffle independent
of gameplay randomness and plays the effects through the same mute control as the music.

## Fidelity and source mapping

The original GameMaker project is archived in `vendor/StickArcade.gmz`. It supplies the
reference sprites, animation frames, bitmap fonts, menus and HUD graphics. Its WAVs remain
in `audio-src/`. The effects build layers new sounds over the five original crate
landings and four crate breaks. The game is built with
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
