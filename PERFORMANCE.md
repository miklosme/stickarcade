# Performance

Read this before a release, before changing how a frame is drawn (`src/game/render.ts`,
`src/game/cast.ts`), and before adding or growing a 3D model or a texture. It holds the budgets, the
tools that measure the game against them, how to read what they print, and the last review's
results.

## Tools

All four scripts write to `.cache/perf/` (git-ignored). None changes the game.

| Command                | What it measures                                                                                                                                                                                                                                                    | Needs         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `bun run perf:models`  | Every GLB in `blender/models/`: triangles, vertices, draw calls, nodes, download size (raw and gzip), embedded textures, height in game px, triangle density, and which budget it is over. Static, no browser.                                                      | nothing       |
| `bun run perf:run`     | The production build (`vite build`, served by `vite preview`) played by a bot in headless Chrome under six device profiles: load timings, frame times, the game's JS and GPU time per frame, draw calls, triangles, 3D actor passes, shader compiles, stalls, heap. | Chrome, a GPU |
| `bun run perf:dev`     | Two checks that need the dev build's hooks: redundant redraws (frames that draw the same game tick again) and which parts of the Original's atlas pages the 3D game still draws.                                                                                    | Chrome, a GPU |
| `bun run perf:profile` | Summarizes the CPU profile that `perf:run --profile` writes: the slowest functions, by their own time and with their callees.                                                                                                                                       | a profile     |

### `perf:run` in detail

```sh
bun run perf:run                                   # all six profiles, 60 s of play each (~9 min)
bun run perf:run --seconds 30 phone phone-cpu4x    # some profiles, shorter
bun run perf:run --no-build ...                    # reuse .cache/perf/dist
bun run perf:run --seed 3 phone-cpu4x              # other enemies (the default seed is 12345)
bun run perf:run --passes phone software           # GPU time per render target
bun run perf:run --profile phone-cpu4x             # + CPU profile, unminified build
bun run perf:run --cdp http://127.0.0.1:9222 --port 4173   # a real phone, see below
```

**How it measures.** A probe script (`PAGE_PROBE` in `scripts/perf-run.ts`) is injected before the
page loads. It wraps `WebGL2RenderingContext` methods to count, per animation frame: draw calls,
triangles, clears, framebuffer binds, MSAA resolves (`blitFramebuffer`), shader program links and
texture uploads. It wraps `requestAnimationFrame` to time the game's frame callback (the "JS"
column) and brackets the callback with an `EXT_disjoint_timer_query_webgl2` query (the "GPU"
column: GPU time spent on the game's commands, not the vsync wait). Its own rAF loop cuts frames,
so "frame ms" is the time between two displayed frames. Because the game skips rendering on display
frames whose state has not changed, the summary reports the share of animation frames that drew
(`drew %`) and computes the draw-related columns (JS ms, GPU ms, draw calls, triangles and 3D actor
passes) over frames that drew (`draws > 0`) rather than letting skipped frames distort the medians.
The `fight` table is the play phase cut where the picture stops changing, which is where the bot's
Stickman has died. It gives the work of one second of play (`JS ms per s`, `GPU ms per s`,
`draw calls per s`). Use it to compare two builds that draw a different share of the frames: a
per-frame median hides that one of them draws half as often.
With `--passes` it times each render target instead of the whole frame (`fbN WxH`, `msaa` for the
Cast's multisampled target, `resolve` for its MSAA resolve, `canvas` for the screen) and averages
over drawn frames.

**Why runs repeat.** The probe seeds `Math.random` (`--seed`) and sets a 5000 high score in
`localStorage`, so the tutorial is skipped and the same enemies come. The bot only presses keys
(Enter, then turns every 2 s and alternates punch and kick every 300 ms), so it plays the shipped
game without any hook. How well it plays depends on frame timing, and the bot plays badly: it
usually loses within 20 s, and the rest of the play phase shows a picture that stands still. Compare
a profile with itself across commits, not two profiles with each other.

**When runs stop repeating.** three.js takes the ids of its objects from the same `Math.random`. A
commit that changes how many three.js objects are made before or during play therefore brings other
enemies, and the fight is another one. The commits after the first review did that (the warm-up
makes objects while loading). Then compare what does not depend on the fight: the work per second
in the `fight` table at a like number of actors, and the fit of GPU time against actors.

**Profiles.**

| Profile       | Device it stands for                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `desktop`     | GPU, 1280x720 at 1x                                                                               |
| `phone`       | GPU, 844x390 landscape at 3x DPR (the game caps the canvas at 2x: 1386x780 px), touch             |
| `phone-cpu4x` | `phone` with the CPU slowed 4x by DevTools: a mid-range phone's JS speed                          |
| `phone-cpu6x` | `phone` with the CPU slowed 6x: a low-end phone's JS speed                                        |
| `uncapped`    | `desktop` with vsync and the frame-rate limit off (see below)                                     |
| `software`    | `phone` on SwiftShader (no GPU). Shader and fill-rate cost, magnified; a worst case, not a device |

`uncapped` showed the headroom as its fps while the game drew on every animation frame. The game now
draws once per tick, 30 times a second, so this profile's fps says nothing. The headroom is the JS
plus GPU time of a drawn frame against the 33.3 ms between two ticks.

CPU throttling slows JS only. **No profile slows the GPU**, so the GPU column is the development
machine's GPU. A phone's GPU must be measured on the phone.

**On a real Android phone.** Chrome on the phone, a USB cable, `adb`:

```sh
adb forward tcp:9222 localabstract:chrome_devtools_remote   # the phone's DevTools on this machine
adb reverse tcp:4173 tcp:4173                               # the phone's localhost:4173 is this machine
bun run perf:run --cdp http://127.0.0.1:9222 --port 4173 --seconds 60
```

It opens a tab in the phone's Chrome and measures it as it is (profile `device`, no emulation). Keep
the phone on the charger and the screen on. The GPU column needs `EXT_disjoint_timer_query_webgl2`,
which many Android GPUs offer; where it is missing the column shows `-` and the frame times still
hold. iPhones cannot be driven this way; use Safari's Web Inspector (Timelines) by hand.

**Reading a run.** `.cache/perf/<profile>.json` holds every frame. Useful checks:

- _Stalls:_ frames with `dt > 50`. If `programs > 0` in that frame or the one before, it was a
  shader compile. If `js` and `gpu` are both small, the stall was outside the game's frame. One such
  stall of 70–170 ms comes in every run on the frame after the game's last drawn frame, when the
  fight is over and the end screen opens over the canvas. The `fight` table leaves it out.
- _GPU per 3D actor:_ fit `gpu` against `blits` (one MSAA resolve per 3D actor drawn); the slope is
  the cost of one actor's pass.

### `perf:dev` in detail

It starts the dev server and Chrome as `game:shot` does. **Redundant redraws:** it wraps WebGL draw
calls before the page loads, presses Enter, then watches `window.stickarcadeSnapshot().tick` and
the frame's draw count on every animation frame for 5 s, printing how many frames drew and how many
of those drawn frames had the same tick as the previous drawn frame. **Atlas use:** it imports
`/src/game/render.ts` inside the page (the same module instance the game uses), wraps
`Batch.prototype.quad` (the only path that samples an Original atlas page) and shows every UI screen
in both tutorial variants plus the scripted run of `src/shot.ts` at ticks 100 to 4000. A sprite drawn
only in a state none of these reach would be missed.

## Budgets

The game must hold **60 fps on a mid-range phone** in a busy fight. Per frame, that is 16.7 ms
for everything. The budgets below leave room for the browser and for slower devices.

| What                                    | Budget                                    | Why                                                     |
| --------------------------------------- | ----------------------------------------- | ------------------------------------------------------- |
| Game JS per frame                       | 4 ms p95 at `phone-cpu4x`                 | a quarter of the frame                                  |
| GPU per frame                           | 8 ms p95 on a mid-range phone             | half the frame; tile GPUs throttle when hot             |
| Stall                                   | none over 50 ms in play                   | a skipped beat in a 30 Hz action game                   |
| Triangles per frame                     | 300k in the busiest scene                 | comfortable for a 2021 mid-range phone                  |
| Character model                         | 10k triangles, 20 draw calls, 250 KB gzip | five enemy kinds, several on screen                     |
| Prop model (pick-ups, crate, saw wheel) | 3k triangles, 6 draw calls, 100 KB gzip   | about 50 game px tall on screen                         |
| Download before the first frame         | 3 MB                                      | about 2.5 s on a 10 Mbit/s mobile link                  |
| GPU memory                              | 256 MB                                    | iOS Safari kills heavy tabs well below the device's RAM |

Model budgets live in `BUDGET` in `scripts/perf-models.ts`.

## Review of 2026-12-09 (commit ac1b0bb)

Machine: Intel i7-14700KF, NVIDIA RTX 4070 Ti (Chrome 157, ANGLE on Vulkan), 60 Hz. Bun 1.4.6. No
phone was available, so the phone results below are emulated (JS only, see Profiles).

### Verdict

The game runs fast on this machine: 60 fps in every GPU profile, 0.5 ms of game JS and 2–3 ms of
GPU per frame. Even at 6x CPU slowdown the median frame is on time (55 fps, 4.6% of frames late).
Two budgets are already missed: about 5.7 MB downloads before the first frame (budget 3 MB), and
textures plus the Cast's render target take about 250 MB of GPU memory (budget 256 MB). What is not known is the GPU
cost on a phone, and three measured things point to it being the risk:

1. **Every frame is drawn twice.** The game ticks at 30 Hz and its picture depends only on the
   tick, yet the canvas is redrawn on every display refresh: half the frames at 60 Hz (measured),
   three quarters at 120 Hz.
2. **Each 3D actor costs a full-screen pass.** `CastRenderer.renderActor` draws each actor alone into
   a full-screen 4x MSAA half-float target, clears it, resolves it and composites it full-screen.
   That is about 0.18 ms of GPU per actor on an RTX 4070 Ti, with up to 17 actors on screen. On
   SwiftShader the actor passes are 60% of the GPU time.
3. **Shaders compile in the middle of play**, the first time an enemy, effect or variant appears. At
   4x CPU slowdown, all four stalls over 50 ms (53–90 ms) were frames that linked a shader.

The models are over the budget on triangles and size (below), but the measurements show the
triangles are not what costs: one actor's pass costs the same whatever the model.

### Measurements

`bun run perf:run` (60 s of play per profile):

| Profile     | fps  | frame ms p50 / p95 / max | JS ms p50 / p95 | GPU ms p50 / p95 | draws p50 / max | triangles p50 / max | 3D actors p50 / max | stalls > 50 ms (shader) |
| ----------- | ---- | ------------------------ | --------------- | ---------------- | --------------- | ------------------- | ------------------- | ----------------------- |
| desktop     | 59.9 | 16.7 / 16.8 / 143        | 0.5 / 0.7       | 2.4 / 3.3        | 47 / 121        | 15k / 52k           | 3 / 5               | 1 (0)                   |
| phone       | 60.0 | 16.7 / 16.8 / 77         | 0.5 / 0.7       | 1.9 / 3.1        | 55 / 105        | 16k / 43k           | 2 / 5               | 1 (0)                   |
| phone-cpu4x | 59.4 | 16.7 / 18.6 / 90         | 2.8 / 4.4       | 2.6 / 5.2        | 104 / 238       | 67k / 176k          | 8 / 17              | 4 (4)                   |
| phone-cpu6x | 55.3 | 16.9 / 25.1 / 54         | 4.0 / 7.9       | 2.7 / 6.2        | 81 / 349        | 48k / 322k          | 7 / 17              | 1 (0)                   |
| uncapped    | 384  | 2.6 / 3.4 / 160          | 0.4 / 0.5       | 0.3 / 0.4        | 74 / 102        | 34k / 43k           | 4 / 5               | 1 (0)                   |
| software    | 3.2  | 326 / 450 / 1040         | 1.2 / 2.4       | 321 / 441        | 63 / 121        | 22k / 52k           | 3 / 7               | 187 (3)                 |

On the title screen (11 draw calls) every GPU profile holds 60 fps with 0.5–1.2 ms of GPU.
SwiftShader needs 80 ms for it, so the full-screen 2D layers are not cheap either.

GPU time against the number of 3D actors on screen (least squares over every play frame):

| Profile     | GPU ms per frame      |
| ----------- | --------------------- |
| desktop     | 1.90 + 0.180 × actors |
| phone       | 1.54 + 0.190 × actors |
| phone-cpu4x | 1.45 + 0.164 × actors |

GPU time by render target (`perf:run --passes`, 30 s, menu and play together):

| Render target                                                                     | phone (RTX), ms/frame | software, ms/frame |
| --------------------------------------------------------------------------------- | --------------------- | ------------------ |
| worldTarget, 1386x780 (stage, sprites, actor composites, ground, shadows, lights) | 1.23                  | 67.8               |
| Cast MSAA resolve                                                                 | 0.41                  | 57.4               |
| Cast MSAA target (the actors' meshes)                                             | 0.30                  | 60.1               |
| canvas (grayscale blit, UI)                                                       | 0.11                  | 6.7                |
| mud band, 1386x78                                                                 | 0.11                  | -                  |
| light-system targets (two small ones)                                             | 0.17                  | 11.7               |

Stalls. On the GPU profiles there was one stall of 77–160 ms per run in which the game's JS
(0.5 ms) and GPU time (2.4 ms) were normal. It was outside the game's frame, probably the browser
or the test harness; confirm it on a phone before acting on it. The shader-compile stalls are the
game's: 8 programs are linked during play in every run. At full CPU speed the worst took 25 ms of
JS, and 26 ms at 4x slowdown.

CPU profile (`perf:run --profile phone-cpu4x`, 30 s, `perf:profile`): the game's frame callback is
11.7% of the run; garbage collection 0.2%. `GameRenderer.render` is 11.3%, and 7.3% of that is
`CastRenderer.renderActor`, mostly three.js scene traversal and `setProgram` for each actor's own
`gl.render`. The game simulation does not show up. JS is not the bottleneck.

`bun run perf:dev`:

- Redundant redraws: **150 of 301** frames in 5 s showed the same tick as the frame before (30.0
  ticks per second).
- The Original's atlases: the 3D game draws **4.8%** of their pixels. Four sprites, all on
  `atlas-1.png`: `s_glow_immortal`, `s_hero_highlight`, `s_pause_fade`, `s_tutorial_fade`. Pages 0, 2,
  3, 4 and 5 are never sampled, yet all six load before the first frame and stay on the GPU.

Download and memory (static, from `.cache/perf/dist`):

| Before the first frame                  | Bytes                               |
| --------------------------------------- | ----------------------------------- |
| JS + CSS                                | 1.57 MB (0.43 MB gzip)              |
| the Original's atlases (6 PNG)          | 2.44 MB, of which `atlas-1` 0.73 MB |
| remade UI, new-style art, logo          | 1.35 MB                             |
| painted stage                           | 0.92 MB                             |
| sound effects                           | 0.48 MB                             |
| **total**                               | **about 5.7 MB (gzip JS)**          |
| after it: 3D models (14 GLB)            | 2.61 MB (1.25 MB gzip)              |
| after it: music (`neon-chainsaw` stems) | 3.60 MB, streamed                   |

`public/music/brazilian-phonk/` (0.93 MB) is deployed but the game does not play it.

Texture memory, RGBA8, with mipmaps where the game makes them: **186 MB**. 96 MB of it is the six
atlases, of which 80 MB are never sampled. The Cast's render target adds about 60 MB at 1386x780:
4x MSAA half-float colour, depth, and the resolve texture.

### Models

`bun run perf:models`:

| Model          | Triangles  | Draws  | Nodes | gzip       | Height px | Over budget                                               |
| -------------- | ---------- | ------ | ----- | ---------- | --------- | --------------------------------------------------------- |
| bean           | 9,132      | 18     | 16    | 81 KB      | 46 (body) | -                                                         |
| crate          | 6,564      | 1      | 1     | 53 KB      | 86        | triangles 2.2x                                            |
| octopus        | 8,336      | 6      | 14    | 72 KB      | 85        | -                                                         |
| powerup-bonus  | 4,036      | 2      | 1     | 56 KB      | 50        | triangles 1.3x                                            |
| powerup-hp     | 5,512      | 3      | 1     | 44 KB      | 60        | triangles 1.8x                                            |
| powerup-shield | 8,108      | 4      | 1     | 90 KB      | 47        | triangles 2.7x                                            |
| powerup-wheel  | 7,328      | 4      | 1     | 167 KB     | 98        | triangles 2.4x, gzip 1.7x (three 512² textures)           |
| sheep          | 10,316     | 17     | 16    | 125 KB     | 46 (body) | triangles 1.03x                                           |
| **skeleton**   | **28,384** | **24** | 21    | **447 KB** | 155       | **triangles 2.8x, draws, gzip 1.8x** (four 512² textures) |
| stickman       | 14,968     | 28     | 28    | 135 KB     | 172       | triangles 1.5x, draws                                     |

102,684 triangles and 1.27 MB gzip for all ten models. No GLB uses mesh compression or quantization
(the only extension is `KHR_materials_clearcoat`). The rigs move rigid parts (only the octopus's tentacle is skinned), so the
node counts are the animation's CPU cost, and that is small.

### Recommendations, in order

1. **Measure on a phone before release** (`perf:run --cdp`, above), at least a mid-range Android and
   an iPhone through Safari's Web Inspector. Everything below is ranked on this machine's evidence.
   The size of the phone GPU numbers decides how much of the rest is needed.
2. **Draw only when the tick changes.** In `Scene`'s `useFrame` (`src/App.tsx`), skip
   `renderer.render` when nothing it reads has changed since the last draw. That means the tick,
   the canvas size, the menu state, `hideUI`, `sprites`, `promptOpen`, `tutorialVariant` and the
   Cast having loaded. A canvas that is not drawn keeps showing its last frame. This halves the GPU
   and render-JS work at 60 Hz, cuts three quarters at 120 Hz, and saves battery. It is rendering
   only: the simulation still advances on every frame.
3. **Compile every shader while loading.** After the Cast loads, compile the scene's programs with
   each model, variant, the bean's ink, the auras, smoke and mud in view, using
   `renderer.compileAsync`. This removes the 8 mid-play program links and the stalls they cause on
   slow CPUs.
4. **Make an actor's pass the size of the actor, not the screen.** In `CastRenderer.renderActor`, set a
   scissor rectangle to the actor's screen bounds (its reach is already known: `OFFSCREEN_REACH`)
   for the clear, the draw, the MSAA resolve and the composite. In WebGL 2 the scissor test
   also limits `blitFramebuffer`; check that three.js leaves it on during its resolve. The picture does not change; the per-actor cost (0.18 ms each here, 60% of the GPU
   time on SwiftShader) shrinks with the screen area an actor covers.
5. **Load only `atlas-1` up front.** The 3D game samples only four overlay sprites, all on page 1. Load
   the other five pages only when the Original's sprites are needed (the Cast failed to load, or
   `GameRenderer.sprites` for `game:shot`). That saves 1.7 MB of the first download and 80 MB of
   GPU memory. Repacking the four overlays into a small page would save more.
6. **Compress the models.** Run the GLBs through mesh quantization and meshopt compression
   (`gltf-transform`, three's `MeshoptDecoder` in `cast-load.ts`) when exporting. Expect the
   1.25 MB (gzip) to shrink to roughly a third, with no visible change.
7. **Bring the Skeleton within budget.** It is the heaviest model: 28k triangles, 24 draw calls,
   447 KB gzip and four 512² textures. Decimate the body (at 155 px tall its triangles are a pixel
   or two across on a 2x screen) and merge parts that share a material. The power-ups (4–8k triangles at about 50 px)
   can come down too, but they are rarely more than one or two on screen.
8. **Drop `public/music/brazilian-phonk/`** from the deploy if it stays unused.

Measure again with `bun run perf:run` after each of 2–4, with the same profiles, and add the new
results below the old ones rather than replacing them.

## After recommendations 2–7 (2026-12-09)

Same machine and tools as the review above. Recommendations 2 to 7 are done; 1 (a real phone) and 8
are open. What each one changed is in `RENDERING.md` (redraws, warm-up, scissor rectangle), `ART.md`
(atlas pages) and `MODELS.md` (compression, the Skeleton).

### What changed, measured

| Recommendation                | Before                                        | After                                                                                                                        |
| ----------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2. Draw only on a new tick    | 150 of 301 frames drew a tick again           | 0 of 151 drawn frames; 50% of the frames draw at 60 Hz                                                                       |
| 3. Compile shaders at load    | 8 programs linked in play, stalls of 53–90 ms | 0 programs linked in play in every profile, no stall over 50 ms in a fight                                                   |
| 4. Actor pass sized to actor  | full-screen clear, resolve and composite      | GPU per actor 0.52–0.58 → 0.22–0.26 ms on the RTX (0.54 → 0.45 ms at 4x CPU); SwiftShader actor passes 117 → 25 ms per frame |
| 5. Only `atlas-1` up front    | 6 pages, 2.44 MB, 96 MB of texture memory     | 1 page, 0.73 MB, 16 MB; the other five load when the Original's sprites show                                                 |
| 6. Compress the models        | 14 GLB, 2.61 MB (1.25 MB gzip)                | 0.95 MB (0.54 MB gzip) as served, with the Skeleton change                                                                   |
| 7. The Skeleton within budget | 28,384 triangles, 447 KB gzip, 512² textures  | 9,802 triangles, 176 KB gzip (about 120 KB as served), 256² textures, 24 draws                                               |

The picture, in `bun run game:shot` views before and after: recommendations 2 to 5 together gave
the same pixels in 32 views (3D and 2D). Recommendations 6 and 7 change it slightly: single levels
of colour and single edge pixels from the quantized normals and colours, and the Skeleton's new mesh.

### Measurements

The bot's fight is not the review's fight (Tools, "When runs stop repeating"), and it is short: the
bot loses after 10 to 13 s. So the first table is the work of one second of the fight, where the
review's runs and these have a like number of 3D actors (`desktop`, `phone`: 3 at the median, 5 at
most in both). The "before" numbers are the review's frames, cut the same way.

| Profile | JS ms per s | GPU ms per s | draw calls per s | programs linked |
| ------- | ----------- | ------------ | ---------------- | --------------- |
| desktop | 35.4 → 23.5 | 144 → 67     | 4,390 → 2,550    | 8 → 0           |
| phone   | 35.5 → 22.2 | 123 → 82     | 4,170 → 2,560    | 8 → 0           |

`bun run perf:run`, the `fight` table (60 s of play asked for; JS, GPU and actors are over frames
that drew):

| Profile     | fight s | drew % | frame ms p95 / max | JS ms p50 / p95 | GPU ms p50 / p95 | 3D actors p50 / max | stalls > 50 ms (shader) | programs linked |
| ----------- | ------- | ------ | ------------------ | --------------- | ---------------- | ------------------- | ----------------------- | --------------- |
| desktop     | 13.4    | 50.3   | 16.8 / 17.6        | 0.7 / 1.1       | 2.1 / 3.8        | 3 / 5               | 0 (0)                   | 0               |
| phone       | 13.4    | 50.4   | 16.8 / 23.6        | 0.7 / 0.9       | 2.5 / 4.3        | 3 / 5               | 0 (0)                   | 0               |
| phone-cpu4x | 12.3    | 50.5   | 17.3 / 29.8        | 2.3 / 3.3       | 2.6 / 4.6        | 3 / 5               | 0 (0)                   | 0               |
| phone-cpu6x | 9.8     | 50.1   | 18.6 / 33.8        | 3.0 / 4.7       | 2.3 / 4.0        | 3 / 3               | 0 (0)                   | 0               |
| uncapped    | 13.4    | 41.8   | 17.3 / 17.9        | 0.7 / 1.1       | 2.1 / 4.0        | 3 / 5               | 0 (0)                   | 0               |
| software    | 59.7    | 97.5   | 455 / 523          | 1.7 / 3.2       | 227 / 452        | 3 / 11              | 234 (0)                 | 0               |

How to read it against the review:

- **JS per drawn frame is not lower** (0.7 ms against 0.5 ms). The review's median mixed frames
  with a new tick and cheaper frames that drew the old tick again; only the first kind is left.
  The work per second is what fell, by about a third.
- **The scissor rectangle halves an actor's GPU cost at full CPU speed** (17% less at 4x CPU
  slowdown), measured on the same build and the same
  fight with the rectangle switched off by hand (table below). The fit against the review's runs
  does not show it (0.22 to 0.45 ms per actor now, 0.16 to 0.26 ms then): a GPU that works on half
  the frames takes longer for the same commands, so GPU times of a drawn frame cannot be compared
  across the redraw change. A phone's tile GPU is limited by the pixels it fills more than an RTX
  4070 Ti is, so it is expected to gain more, as SwiftShader does, but this is not measured.

  | Profile     | GPU ms per actor, off → on | GPU ms per s of fight, off → on |
  | ----------- | -------------------------- | ------------------------------- |
  | desktop     | 0.52 → 0.22                | 100 → 67                        |
  | phone       | 0.58 → 0.26                | 124 → 82                        |
  | phone-cpu4x | 0.54 → 0.45                | 119 → 86                        |

- **The busy fight was not measured again.** In the review the 4x and 6x runs reached 17 actors
  and 4.4 ms and 7.9 ms of JS at p95. These fights stop at 5 actors (four other seeds at 4x: the
  same). JS per actor on a drawn frame is about as before (0.31 ms against 0.30 ms at 4x, 0.66 ms
  against 0.52 ms at 6x), so the JS budget of 4 ms p95 at `phone-cpu4x` is probably still missed
  with 17 actors on screen, on half as many frames.
- **One stall per run is left**, 70 to 150 ms, on the frame after the fight's last drawn frame (the
  end screen opens over the canvas). The review saw the same stall and could not place it. The game
  is not being played at that moment.
- `software`: 4.0 fps with up to 11 actors against 3.2 fps with up to 7. Its title screen is as
  slow as before (13 fps): at that speed every frame has a new tick to draw.

GPU time by render target (`perf:run --passes`, 30 s, per drawn frame; the share of menu and play
frames is not the same as in the review):

| Render target                         | phone (RTX), ms/frame | software, ms/frame |
| ------------------------------------- | --------------------- | ------------------ |
| worldTarget, 1386x780                 | 1.23 → 1.21           | 67.8 → 64.6        |
| Cast MSAA resolve                     | 0.41 → 0.12           | 57.4 → 1.4         |
| Cast MSAA target (the actors' meshes) | 0.30 → 0.42           | 60.1 → 23.3        |
| canvas (grayscale blit, UI)           | 0.11 → 0.19           | 6.7 → 5.9          |
| mud band, 1386x78                     | 0.11 → 0.06           | - → 1.6            |
| light-system targets (two small ones) | 0.17 → 0.30           | 11.7 → 12.2        |

On the RTX the resolve is what the scissor rectangle saves. The other rows rise a little (the
Cast's MSAA target 0.30 → 0.42 ms): a GPU that works on half the frames takes longer for the same
commands, as said above, so only the software column shows the pixels saved.

`bun run perf:dev`: 0 of 151 drawn frames drew a tick again (301 animation frames in 5 s, 30.2
ticks per second). The Original's atlases are sampled as before: four sprites, all on `atlas-1.png`.

Download and memory (static, from `.cache/perf/dist`):

| Before the first frame             | Bytes                                   |
| ---------------------------------- | --------------------------------------- |
| JS + CSS                           | 1.60 MB (0.44 MB gzip), +8 KB gzip      |
| the Original's atlases (`atlas-1`) | 0.73 MB (was 2.44 MB for six pages)     |
| remade UI, new-style art, logo     | 1.35 MB                                 |
| painted stage                      | 0.92 MB                                 |
| sound effects                      | 0.48 MB                                 |
| **total**                          | **about 4.0 MB (gzip JS), was 5.7 MB**  |
| after it: 3D models (14 GLB)       | 0.95 MB (0.54 MB gzip), was 2.61 (1.25) |

The JS grew by the meshopt decoder. Texture memory is about 100 MB (was 186 MB): the five pages
that are not sampled are 1x1 placeholders, and the Skeleton's four textures are 256². With the
Cast's render target that is about 160 MB of GPU memory against the budget of 256 MB.

Load: the first frame is drawn 350 to 410 ms after navigation on the GPU profiles at full CPU
speed, 1.0 s at 4x and 1.4 s at 6x CPU slowdown (local server, so no download time). The shaders
compile after that, in the background, one step per animation frame.

### Models

`bun run perf:models` reads the source GLBs in `blender/models/`. Only the Skeleton changed:

| Model    | Triangles      | Draws | gzip (source)   | Over budget   |
| -------- | -------------- | ----- | --------------- | ------------- |
| skeleton | 28,384 → 9,802 | 24    | 447 KB → 176 KB | draws 24 > 20 |

84,102 triangles and 999 KB gzip for all ten models as sources; the game downloads them compressed
(0.54 MB gzip). The Skeleton's 24 draw calls stay: its parts are separate meshes because the rig
moves them one by one and the renderer finds materials by name, so merging them would change both.

### Still open

1. **Measure on a phone** (recommendation 1). It also shows how much the scissor rectangle
   gains on a tile GPU.
2. **The first download is 4.0 MB**, 1 MB over the budget. The four overlay sprites on `atlas-1`
   would fit a small page (0.7 MB less); the rest is the remade UI and the stage.
3. **A busy fight at 4x CPU** was not reached by the bot. Measure one before trusting the JS budget.
4. Models over their budgets: the Stickman (14,968 triangles, 28 draws), the Skeleton's draws, the
   sheep by 3%, and the triangles of the crate and the four props.
5. `public/music/brazilian-phonk/` is still deployed and unused (recommendation 8).
