# Blender 3D Footage Captures (Promo Video Assets)

All assets in this folder were captured read-only from `blender/models/<name>/<name>.blend` using an isolated Blender 5.3.0 process on the RTX 4070 Ti GPU (never touching the shared `blender-mcp.service` on display `:99`, and never modifying or saving any `.blend` or tracked repo file).

## Folder Structure

- `ui/<model>/{wire,solid,material}/f_000.png .. f_149.png` — **Deliverable A**: 6 models (`skeleton`, `stickman`, `octopus`, `sheep`, `bean`, `crate`) × 3 shading passes × 150 frames, `1920x1080` RGB PNGs of the real Blender 5.3 dark-theme window (3D Viewport, Outliner, Properties Material tab, Timeline).
- `turntable/<model>/f_000.png .. f_089.png` — **Deliverable B**: all 10 models (`stickman`, `skeleton`, `octopus`, `sheep`, `bean`, `crate`, `powerup-hp`, `powerup-shield`, `powerup-bonus`, `powerup-wheel`) × 90 frames, `800x800` RGBA PNGs with transparent background (`film_transparent = True`), rendered in EEVEE.
- `contact-ui.jpg` — Contact sheet showing all 6 Deliverable A models across `wire`, `solid`, and `material` at frames `f_000` and `f_050`.
- `contact-turntable.jpg` — Contact sheet showing all 10 Deliverable B models at 4 evenly spaced angles (`f_000`, `f_022`, `f_045`, `f_067`).
- `scripts/` — All capture, render, inspection, and verification scripts:
  - `scripts/render_turntable.py` — Deliverable B EEVEE transparent turntable renderer.
  - `scripts/capture_ui.py` — Deliverable A Blender GUI orbit & `bpy.ops.screen.screenshot` capture driver (`bpy.app.timers`, `persistent=True`).
  - `scripts/run_ui_capture.sh` — Isolated Xvfb wrapper (display `:97`, invalid `WAYLAND_DISPLAY` so no window ever opens on the desktop; kills Xvfb and cleans its socket on exit).
  - `scripts/verify_and_contacts.py` — Audits exact frame counts, dimensions, alpha channels, motion diffs, and builds both contact sheets.
  - `scripts/inspect_models.py` — Read-only `.blend` inspector used during setup.

## Deliverable A Details (Real Blender Window Orbits)

- **Models (6):** `skeleton` (body + sword + shield), `stickman`, `octopus` (body + tentacle), `sheep` (body + fleece), `bean`, `crate`.
- **Resolution & Frames:** `1920x1080`, 150 frames (`f_000.png`–`f_149.png`), seamless 360° orbit (`azimuth = -38° + 360° * f / 150`, `elevation = 16°` downward tilt, perspective `50mm` lens).
- **Exact Registration:** For each model, `view_location`, `view_distance`, and `view_rotation` follow the identical path across `wire`, `solid`, and `material` so the video editor can wipe directly between passes with pixel-accurate alignment.
- **Shading Passes:**
  - `wire`: `WIREFRAME` with X-ray (`0.55`) and model meshes selected (orange Blender wireframe/selection).
  - `solid`: `SOLID` studio clay shading with cavity (`BOTH`, ridge/valley `1.15`), shadows, and orange selection outline.
  - `material`: `MATERIAL` preview (`forest.exr`, intensity `0.68`, `Khronos PBR Neutral`) with meshes deselected so clean materials show without outline.
- **In-memory presentation adjustments (never saved):**
  - Removed pre-existing helper objects (`Camera`, `Fill`, `Key` in `skeleton.blend`), hid `bean`'s internal `inkSphere` and `stickman`'s `0.001`-scaled expression marks so wireframe stays clean.
  - Lifted `crate` by `+43` in Z so it rests cleanly on the `Z=0` grid floor instead of being bisected by the grid (`MODELS.md`: crate origin is its centre, 43 px above ground).
  - Applied the same in-memory crate painted wood shader and octopus cerulean jelly tint as Deliverable B so the `material` pass matches the game's look.

## Deliverable B Details (Clean Alpha Turntables)

- **Models (10):** `stickman`, `skeleton`, `octopus`, `sheep`, `bean`, `crate`, `powerup-hp`, `powerup-shield`, `powerup-bonus`, `powerup-wheel`.
- **Resolution & Frames:** `800x800` RGBA (`srgba`, transparent background), 90 frames (`f_000.png`–`f_089.png`), seamless 360° loop (`angle = start_yaw + 360° * f / 90`; frame 90 equals frame 0).
- **Framing:** Centered on each model's evaluated mesh bounding box, camera `14°` above horizontal (`50mm` lens), distance solved per model so its widest/tallest projected extent across all 360° fills ~85% of the frame (`88%` for `skeleton`'s wide sword+shield span) with zero clipping.
- **Uniform Toy-Look Lighting (`DESIGN.md`):** Distance-scaled 5-light studio rig (warm upper-right key, cool sky fill, dual warm back rims for black-rubber silhouette separation, soft warm ground bounce) + stage-inspired sky/horizon/ground World shader (`Khronos PBR Neutral` tone mapping, 32 EEVEE TAA samples).
- **Runtime Material Fidelity Notes (`RENDERING.md` / `src/game/cast.ts` / `src/game/cast-crate.ts`):**
  - `crate`: `crate.blend` only has flat vertex colors (`wood`), because the game applies a procedural painted wood shader at runtime (`src/game/cast-crate.ts`, `honey` palette). In memory, we replaced `wood` with a Blender procedural painted honey-wood node tree (warming vertex colors into `#ec9e58`/`#f0a661`/`#ad622e`, broad low-contrast procedural wave wood grain + subtle bump, and warm `#361507` Ambient Occlusion crevices).
  - `octopus`: `octopus.blend` has darker cobalt `jelly` `(0.003, 0.133, 0.539)` that the game lifts at runtime to sunlit cerulean `(0.036, 0.292, 0.595)` (`src/game/cast.ts`). Applied that cerulean color + `coat=1.0` in memory.
  - `skeleton` & `powerup-wheel` steel: The `.blend` files already link `blender/textures/shared/stylized-metal.jpg` and `stylized-metal-normal.jpg` (and `wood-grain.jpg` on `powerup-wheel`). In the game, a custom GLSL shader adds sliding diagonal cartoon glint streaks (`|stylized-metal-v2`); in Blender EEVEE, the stage-sky/horizon/ground World reflections + brushed steel textures produce a clean, faithful toy-steel look.
  - `skeleton` & `sheep` silhouette contour (`cast-contour.ts`, 0.7 px) and screen-space Fresnel rim (`cast.ts`) are runtime WebGL effects; our dual back rim lights recreate crisp toy silhouette separation in EEVEE.

## Commands Used

```sh
# Deliverable B: all 10 alpha turntables (90 frames each, 800x800 RGBA, EEVEE on RTX 4070 Ti)
WAYLAND_DISPLAY=blender-no-wayland ~/.local/bin/blender -b --factory-startup \
  --python brag-output/work/blender/scripts/render_turntable.py

# Deliverable A: all 6 real Blender UI window orbits (3 shading passes x 150 frames, 1920x1080)
sh brag-output/work/blender/scripts/run_ui_capture.sh skeleton stickman octopus sheep bean crate

# Verification + contact sheets (contact-ui.jpg, contact-turntable.jpg)
python3 brag-output/work/blender/scripts/verify_and_contacts.py
```
