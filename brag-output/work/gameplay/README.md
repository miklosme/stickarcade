# StickArcade 3D — Gameplay Capture (`brag-output/work/gameplay/`)

Deterministic frame-by-frame gameplay capture for the 60-second promo video, recorded from the real 3D WebGL renderer with zero modifications to any tracked repository file.

## Seed & Run Summary

- **Chosen seed:** `52`
- **Recorded range:** ticks `0..4499` (**4,500 frames** = 2 minutes 30 seconds at 30 fps)
- **Resolution & format:** `1920×1080` native WebGL backing store (JPEG quality 92, `run/t_000000.jpg` .. `run/t_004499.jpg`, HUD on)
- **Bot outcome:** Survived all 4,500 ticks (alive at tick 4499 with `10` lives), **17,300** score, **102** kills (`60` beans, `22` sheep, `17` octopuses, `3` Skeletons), **12** crates broken, max combo **5×**, all four power-ups collected/launched (`1` HP, `3` Shield/Immortal, `3` Bonus, `3` Saw Wheels), **5** full Octopus tentacle attacks, all Stickman face expressions triggered (`deadpan`, `alarmed`, `angry`, `strain`, `wince`, `dizzy`, `unimpressed`, `annoyed`, `furious`).
- **Player death:** Does not occur on Seed 52 (bot finishes alive with full lives).

## Files Produced

| File | Description |
| --- | --- |
| `record.ts` | Deterministic CLI recorder (self-contained Vite dev server + headless Chrome over CDP) |
| `page-driver.ts` | In-page tick stepper, event logger, and renderer readiness/sync helper loaded by Vite |
| `bot.ts` | Human-like deterministic gameplay bot calling only public inputs (`game.touchMove`, `game.attack`) |
| `scout-seeds.ts` | Headless Bun seed evaluator used to compare 80 seeds and select Seed 52 |
| `run/t_000000.jpg` .. `run/t_004499.jpg` | 4,500 native `1920×1080` JPEG frames (q=92, ~1.53 GB total) |
| `run/events.json` | 4,500 per-tick JSON records (score, lives/hp, combo, killed, shield/immortal, bonus, viewX, player state & expression, enemies in view, engine sounds, derived event flags) |
| `scout.mp4` | Full 4,500-frame review video at `960×540`, 30 fps (150.0s, ~31.1 MB) with tick number burned into the top-left corner |

## GL Backend & Performance

- **Hardware GL backend used:** `angle-gl-egl` — `ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 4070 Ti/PCIe/SSE2, OpenGL ES 3.2)`
  - Flags: `--use-gl=angle --use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist --enable-webgl --enable-unsafe-webgpu`
- **1920×1080 steady-state timing (full 4,500-frame run):** **`0.1200 s/frame`** (~8.3 fps, total `539.93 s`).
- **3840×2160 native test (2-frame range `745..746`):** `0.7872 s/frame` including initial WebGL shader compilation (`1.60 s` total); verified `3840×2160` native canvas & JPEG output.
- **SwiftShader comparison (`--gl swiftshader`, tick `745`):** `80.8 s/frame` (~500× slower); visually verified identical to `angle-gl-egl` output (light shafts, sun flare, tree shade, auras, smoke contours, plank lighting, mud splash, HUD).
- **Automatic fallback:** `record.ts` tries `angle-gl-egl`, then `angle-vulkan`, then falls back to `swiftshader` if hardware GL is unavailable. Pass `--gl egl|vulkan|swiftshader` to override.

## Commands

Run all commands from the repository root using Bun:

```sh
# 1. Full 4,500-frame 1080p capture (the command that produced run/)
bun brag-output/work/gameplay/record.ts \
  --seed 52 --from 0 --to 4500 --width 1920 --height 1080 --hud on \
  --out brag-output/work/gameplay/run

# 2. Re-capture any short highlight range at 4K (3840x2160) or with HUD off
bun brag-output/work/gameplay/record.ts \
  --seed 52 --from 3560 --to 3650 --width 3840 --height 2160 --hud off \
  --out brag-output/work/gameplay/clip_4k

# 3. Encode scout.mp4 (960x540, 30fps, burned-in tick number)
ffmpeg -y -framerate 30 -start_number 0 -i brag-output/work/gameplay/run/t_%06d.jpg \
  -vf "scale=960:540:flags=lanczos,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf:text='tick %{eif\:n\:d\:6}':x=14:y=14:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6" \
  -c:v libx264 -preset fast -crf 21 -pix_fmt yuv420p -movflags +faststart \
  brag-output/work/gameplay/scout.mp4

# 4. Optional: re-run seed scouting
bun brag-output/work/gameplay/scout-seeds.ts 1 80
```

## Determinism & Render-Time Clock Audit

- **Zero wall-clock visual effects:** Every render-time visual effect in `src/game/` is driven purely by `Game` simulation state (`tickCount`, `actor.frame`, `windmill`, `viewX`, `shield`, `bonus`, `shake`, `combo`):
  - Smoke puffs (`src/game/smoke.ts`), Bean mud splash (`src/game/mud.ts`), windmill wheel (`src/game/engine.ts:940`), rigid pick-up rocking/spin (`src/game/cast-props.ts`), Stickman auras (`src/game/cast-aura.ts:279` uses `aura.tick / 30`), light shafts/flare/tree shade (`src/game/light.ts`, `src/game/light-render.ts`), contact shadows (`src/game/shadow.ts`), and Stickman face expressions/gaze/blinks (`src/game/face.ts:197` advances from `g.tickCount`).
  - Only `src/game/music.ts` uses `AudioContext.currentTime`, which is muted (`--mute-audio`) and bypassed while `shot.current` is active (`src/App.tsx:80`). No `performance.now` / `Date.now` / rAF clock override was needed.
- **Range-skip determinism (`CastRenderer.loops`):** In the unmodified renderer, half-cycle `alternate` run animations track loop parity in `CastRenderer.loopOf` inside `renderActor()`. `record.ts` injects an in-memory Vite `transform` hook (`observeLoops`) called from `GameRenderer.observe(g)` on every simulated tick, keeping animation loop parity, `FaceDirector`, and `PlankVariantTracker` identical regardless of `--from`.
  - Verified bit-identical SHA-256 (`b6ff3287...`) on `t_000745.jpg` across three runs: two `--from 740 --to 750` captures and one `--from 745 --to 746` capture.
- **Native resolution & framing:** `Emulation.setDeviceMetricsOverride` uses `width × height` with `deviceScaleFactor: 1` (avoiding `<Canvas dpr={[1, 2]}>` capping at 4K), and the in-memory CSS rule `.game { width: 100vw !important; height: 100vh !important; }` removes the 0.75 px (1080p) / 1.5 px (4K) letterbox sliver from `VIEW_WIDTH = 853` (`853 / 480 = 1.7771` vs `16 / 9 = 1.7778`) while keeping `game.width === 853` unchanged.

## HIGHLIGHTS (Seed 52)

Every tick range below is 60–150 ticks (2–5 seconds at 30 fps) and was visually verified by inspecting frames in `run/`.

| Category | Ticks (`start-end`) | Length | Sampled Frame(s) | What Happens |
| --- | --- | --- | --- | --- |
| **Clear sun & flare + Bean kick combo #1** | `265-355` | 90 | `t_000288.jpg` | Full sun disc with star rays & lens ghosts in open blue sky (`viewX ≈ 660–740`); rapid 3-bean kick chain with stretching metaball ink bursts and floating `100`/`200` scores. |
| **Bean kick combo #2 (4× combo)** | `655-715` | 60 | `t_000682.jpg` | Mid-air sheep punch into back-to-back bean kicks climbing to a **4× combo**, blue/purple floating score digits, sheepball flying, ink staining the grass. |
| **Crate break (planks & smoke) + Shield / Immortal glow** | `710-795` | 85 | `t_000728.jpg`, `t_000745.jpg` | Uppercut crate smash (`t=722`) exploding into lit wooden planks and cartoon smoke clouds (`BONUS` popup), immediately collecting the 3D **Shield** (`t=742`) into the white-hot Immortal body glow & cool blue halo. |
| **Saw wheel rolling + Immortal aura** | `815-915` | 100 | `t_000863.jpg` | Crate smash (`t=820`), kicking the metallic 3D **Saw Wheel** (`t=859`) roaring across the stage leaving cartoon smoke puffs and mowing down a sheepball, bean, and sheep for a 4× combo while glowing Immortal. |
| **Sheep mid-air punch + Clear sun** | `1445-1555` | 110 | `t_001465.jpg`, `t_001532.jpg` | Sunlit combat (`viewX ≈ 530–640`): clean upper-body punch knocking a leaping **Sheep** out of mid-air beside a second leaping Sheep and emerging Octopus, flowing right into a **4× bean kick combo** (`t=1532`) with `300` & `BONUS` popups. |
| **Bonus red flame aura + Glaring face** | `1600-1700` | 100 | `t_001630.jpg` | Collecting the **Bonus** power-up (`t=1620`), igniting the licking red flame aura and `furious` brow glare right over two charging Beans (`t=1630`), double-bean kick (`t=1632`), and leaping Sheep punch (`t=1678`). |
| **Stacked Immortal + Bonus auras** | `2130-2220` | 90 | `t_002165.jpg` | Crate smash (`t=2140`) into **Shield** pickup (`t=2160`) while **Bonus** flames are still blazing — both auras stacked simultaneously with flying planks, kicking two Octopuses at once (`t=2172`). |
| **Octopus tentacle attack & death** | `2845-2955` | 110 | `t_002889.jpg` | Stickman glaring down at a blue **Octopus** whipping its curved tentacle (`s_oct_attack` frames 4–9, `t=2883–2892`), then kicking it and a Bean together (`t=2893`), followed by a 3-bean follow-up chain. |
| **Characters in trees' shade + Close glare** | `3115-3205` | 90 | `t_003165.jpg` | Golden tree crown eclipses the sun (`viewX ≈ 220–370`), casting cool green shade across the grass and dimming Cast speculars; Stickman glares angrily at a close Bean beside an attacking Octopus (`t=3164–3169`) and finishes both. |
| **Bonus aura + Sheep air-punch + Octopus tentacle (in shade)** | `3520-3610` | 90 | `t_003578.jpg` | Crate break (`t=3528`) -> **Bonus** red aura (`t=3548`) -> frantic 3-way fight in the trees' shade: punching a leaping Sheep mid-air directly above a lashing Octopus tentacle (`t=3578–3580`), then kicking the Octopus (`t=3595`). |
| **Skeleton duel #1 (Bonus flame aura)** | `3595-3665` | 70 | `t_003628.jpg` | Hero shot: furious red-flaming Stickman squaring up and punching a **Skeleton** swinging its gleaming metallic sword and shield right in front of the windmill, tree, barn, and bright sun (`t=3615–3632`). |
| **HP pickup + Immortal unimpressed walk** | `4145-4235` | 90 | `t_004195.jpg` | Crate break (`t=4151`) -> **Shield** (`t=4171`) -> heavy-lidded `unimpressed` Immortal Stickman strolling straight into a bobbing 3D **HP medkit** (`t=4198`, restoring `7 → 10` lives). |
| **Back-to-back Skeleton duels #2 & #3 + 5× climax** | `4300-4450` | 150 | `t_004322.jpg`, `t_004390.jpg`, `t_004406.jpg` | Grand finale: Immortal Stickman clashes head-on with **Skeleton #2** (`t=4309–4326`, clear sunlight) and immediately turns to punch **Skeleton #3** (`t=4377–4394`) with metallic sword/shield glints, then wipes two attacking Octopuses, a Bean, and a Sheep in a **5× combo** (`t=4409–4433`). |
