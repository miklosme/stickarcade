# The video's sources

`brag-output/brag.mp4` is rendered from this folder. The render, the captured frames and the
soundtrack are not checked in (`brag-output/.gitignore`): they are about 5 GB, and the scripts here
make them again. `brag-plan.md` has the storyboard and the source of each number on screen.

Run everything from the repository root.

| Folder | What is checked in | What it writes |
| --- | --- | --- |
| `gameplay/` | The recorder and its bot (`README.md` there) | The game's frames, one per tick, and `events.json` |
| `blender/` | Blender scripts (`README.md` there) | Blender's window with each model, and turntables |
| `rig/` | The capture of sprite, rig pose and 3D pose (`README.md` there) | `layers/`, `review/` |
| `art/` | The chapter illustrations as WebP, their prompts and jobs (`README.md` there) | PNG originals and candidates |
| `widgets/` | The captures of the repo's inline previews, and four stills of them | `anim-skeleton/`, `model-skeleton/` |
| `concepts/` | Concept renders from `concept-art/renders/`, scaled for the video | |
| `audio/` | `sfx.ts` and `build.ts` | The soundtrack and the meters' levels |
| `comp/` | The composition: `index.html`, `main.js`, `config.js`, and `render.ts` | Stills and the video |

## Making the video again

```sh
# 1. Gameplay: the whole run with the HUD, then each captioned clip without it (config.js: CLIPS)
bun brag-output/work/gameplay/record.ts --seed 52 --from 0 --to 4500 --width 1920 --height 1080 --hud on --out brag-output/work/gameplay/run
bun brag-output/work/gameplay/record.ts --seed 52 --from 3600 --to 3740 --width 1920 --height 1080 --hud off --out brag-output/work/gameplay/light
#    the same for hook (2860, at 2688x1512), face (3500, and face4k at 3840x2160), music (1600),
#    stage (1320) and numbers (4290), 110 ticks each

# 2. Blender and rig frames: see blender/README.md and rig/README.md

# 3. The inline previews
bun run viewer:widget skeleton && bun brag-output/work/widgets/capture.ts skeleton
bun run anim:widget skeleton && bun brag-output/work/widgets/anim.ts skeleton

# 4. Soundtrack, stage layout, then the render
bun brag-output/work/audio/sfx.ts && bun brag-output/work/audio/build.ts
bun brag-output/work/comp/stage-layout.ts
bun brag-output/work/comp/render.ts --stills 60,900,2000
bun brag-output/work/comp/render.ts --video --poster 60 --poster-out brag-output/brag.jpg --out brag-output/brag.mp4
```

Made by hand, with no script: `comp/backdrop.jpg` (from `art/backdrop-dark`), `concepts/`
(ImageMagick resizes), `widgets/stills/` (frames of the captures, and `widgets/still.ts` for the
stage and music previews), and `gameplay/face/head.json` (the stickman's head on each frame of the
face clip, worked out from the rig data; its script was not kept).

The illustrations in `art/` were rendered as PNG. The WebP copies here are what `comp/index.html`
loads; the delivered video was rendered from the PNG originals.
