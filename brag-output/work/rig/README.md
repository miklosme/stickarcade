# Rig & Animation Pipeline Promo Assets

Registered image sequences and real rig review tool captures for the StickArcade 3D animation pipeline scene (2D sprite → human-reviewed rig pose → 3D model playing those poses frame for frame).

## How to regenerate

Run from the repository root with Bun (uses a private Vite server with `configFile: false, watch: null` and headless Chrome over CDP; tries hardware Vulkan/ANGLE on the RTX 4070 Ti first and falls back to SwiftShader automatically):

```sh
# Regenerate everything (Deliverable A + checks + contact sheet + Deliverable B)
bun brag-output/work/rig/capture.ts

# Or run only one deliverable
bun brag-output/work/rig/capture.ts --only=a
bun brag-output/work/rig/capture.ts --only=b
```

### Scripts in this folder
- `capture.ts`: Bun orchestrator. Starts the private Vite server and headless Chrome, measures union bounds across sprite/rig/3D model for each animation, writes all `900×900` RGBA PNGs and `meta.json`, builds composite registration checks (`check-*.png`) and `contact.jpg`, and captures `rig.html` stills + kick sequence at DPR 1 (`1920×1080`) and DPR 2 (`3840×2160`).
- `capture.html` & `capture-page.ts`: Browser capture page loaded by `capture.ts`. Imports the repository's own `CastRenderer` (`src/game/cast.ts`), `loadCastLibrary` (`src/game/cast-load.ts`), `drawSprite` / `drawRig` (`src/rig/draw.ts`), and `poseOf` / `REST_FACE` (`src/game/face.ts`) directly.

## Deliverable A: Registered Triptych Layers (`layers/<sprite-name>/`)

Every frame of all 7 animations is exported as three `900×900` transparent RGBA PNGs (`srgba`, 8-bit straight alpha):
- `sprite_NN.png`: Original 2D atlas frame drawn via `drawSprite` at exact integer `pixelScale` (`imageSmoothingEnabled = false`). Stickman sprites (authored white in the atlas) are tinted black (`#000000`) exactly as the game tints them.
- `rig_NN.png`: Rig pose drawn via `drawRig` (`src/rig/draw.ts`) with bright review colours (`#ff4f5e` near, `#3fa9ff` far, `#ffd23f` center, dashed inferred bones, hollow inferred joints) on a transparent background with nothing underneath.
- `model_NN.png`: 3D model rendered via the game's own `CastRenderer` (`src/game/cast.ts`) with an orthographic side-view camera matched 1:1 to `drawSprite`/`drawRig`'s `(zoom, ox, oy)`. Uses the game's stage-painted sun key + hemisphere fill + stage PMREM environment, per-material Fresnel rims, stylized cartoon metal on the Skeleton, silhouette contours on Skeleton & Sheep, ground clipping plane on the Octopus, `NeutralToneMapping` + linear-to-sRGB after un-premultiplying alpha (zero dark fringe), and the game's Stickman face expressions (`angry` on punch & kick, `strain` on kick frames 4–6, `deadpan` on run).
- `meta.json`: Frame count, `imageSpeed` (frames per 30 Hz game tick), `ticksPerFrame`, `fps`, `mode` (`once`/`loop`), `alternate` flag, `hitFrames`, `pixelScale`, `originX`, `groundY` (feet/ground line y in the `900×900` frame), and renderer notes.

| Animation | Frames | `imageSpeed` | Ticks/frame | FPS (30 Hz) | Mode | `pixelScale` | `originX` | `groundY` | Min edge margin |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| `s_stickman_kick` | 8 (`00`–`07`) | `0.6` | `1.6667` | 18 | `once` | 4 | 388 | 786 | 106 px |
| `s_stickman_punch` | 10 (`00`–`09`) | `0.5` | `2` | 15 | `once` | 4 | 395 | 785 | 105 px |
| `s_stickman_run` | 4 (`00`–`03`) | `0.5` | `2` | 15 | `loop` (`alternate: true`) | 4 | 460 | 770 | 126 px |
| `s_skeleton_attack` | 12 (`00`–`11`) | `0.5` | `2` | 15 | `once` | 3 | 379 | 735 | 100 px |
| `s_oct_attack` | 26 (`00`–`25`) | `0.5` | `2` | 15 | `once` | 3 | 277 | 580 | 127 px |
| `s_sheep_run` | 13 (`00`–`12`) | `0.5` | `2` | 15 | `loop` | 6 | 449 | 713 | 119 px |
| `s_bean_bite` | 11 (`00`–`10`) | `0.5` | `2` | 15 | `once` | 9 | 385 | 689 | 110 px |

Total Deliverable A images: **84 frames × 3 layers = 252 PNGs**.

Note on `s_bean_bite`: per `ANIMATION.md`, the Bean's 3D body and jaw track the rig silhouette, while its stubby limbs are animated procedurally in 3D (so the body registers directly onto the 2D sprite/rig while the 3D arms/legs follow the procedural cycle).

## Deliverable B: Real Rig Review Page (`review/`)

Captured directly from `/rig.html` via its own UI controls (character `<select>`, animation nav buttons, and `.timeline button.cell` frame buttons), keeping the full authentic tool chrome:
- `review/still-stickman.png`: `1920×1080` (DPR 1) — Stickman `s_stickman_punch` frame 6 (hit frame with bright red punch hitbox, stretched-arm bone flag).
- `review/still-skeleton.png`: `1920×1080` (DPR 1) — Skeleton `s_skeleton_attack` frame 6 (downward slash hit frame with inferred dashed bones & notes).
- `review/still-octopus.png`: `1920×1080` (DPR 1) — Octopus `s_oct_attack` frame 13 (tentacle strike hit frame with full 7-point tentacle).
- `review/stickman-kick/f_000.png` … `f_007.png`: `1920×1080` (DPR 1) — every frame (0–7) of Stickman `s_stickman_kick`.
- `review/2x/`: identical stills and 8-frame `stickman-kick` sequence captured at `deviceScaleFactor: 2` (`3840×2160`) for zoom/punch-in shots.

## Verification Artifacts

- `check-<sprite-name>.png` (7 files, `900×900`): composite registration proof on `#6b6e73` grey with `sprite` at 50% opacity over `model`, and `rig` on top at 100%.
- `contact.jpg`: dark grey contact sheet showing all 7 animations (one row per animation, 6 evenly spaced frames each, with `sprite | rig | model` grouped per frame).
