# New-style 2D sprite art

Some game objects have no Blender model (the pick-up glow behind floating pick-ups, and 2D particle
effects such as planks and the swing trail). They are drawn as new-style 2D sprites in the
look of `DESIGN.md`'s Cast register, replacing the Original's 2009 pixel art frame for frame. The
four pick-ups and the saw wheel (`s_powerup_{hp,shield,bonus,wheel}`) are 3D Blender models drawn
by `CastRenderer` (`MODELS.md`, `RENDERING.md`). Smoke (`s_smoke`, `s_smoke_bordered`) is drawn by
the procedural particle system in `src/game/smoke.ts`, and the Bean's ground splash (`s_bean_mud`)
is drawn by the grass-masked particle system in `src/game/mud.ts` (`RENDERING.md`), not from this
atlas.

## Source layout

Checked-in sources live under `art/<sprite>/<frame>.png`, where `<sprite>` is the exact sprite name
in `src/game/original.json` and `<frame>` is numbered from `0` (`0.png`, `1.png`, ...):

- **Format:** RGBA PNG.
- **Size:** exact **4×** the Original sprite's `width` and `height` (e.g. a 100×100 sprite is
  400×400; an 80×80 sprite is 320×320).
- **Origin:** at **4×** the Original sprite's `(originX, originY)`, so the new art lies directly
  over the Original's frame and the engine's placement, collision mask, scale and rotation need no
  change.
- **Frame count:** must match `original.sprites[<sprite>].frames.length`.
- **Look:** `DESIGN.md` Cast register — no black outline, no pure white, smooth 3D-like shading lit
  from upper right.
- **Normal map (optional):** `art/<sprite>/<frame>.n.png`, the same size as the frame. A sprite
  that turns in the game (the planks) has no edge light painted in; its normal map lets the game
  light its edges from where the sun stands (`RENDERING.md`, "The light system"). Red is the lean
  to the picture's right, green down the picture, blue out of it; a flat surface is
  `(128, 128, 255)`.

## Building the atlas

```sh
bun run art:build
```

`scripts/art-build.ts` scans every folder under `art/`, validates dimensions and frame counts
against `src/game/original.json`, trims transparent margins (keeping a small gutter and bleeding RGB
3 px around `alpha > 0` so mipmaps never pull dark fringes), packs the frames into 2048×2048-max
lossy WebP atlas pages (`q=85`, `webp:alpha-quality=90`, `webp:method=6`) at
`public/assets/art-<n>.webp`, removes stale `art-*.webp` pages, and writes the manifest
`src/game/art.json`. Needs ImageMagick (`magick`).

The planks combine broad bevels with shallow relief from the honey-pine grain. All variants
share that shape. Each page with normals gets a second, lossless page in the same UV layout
at `public/assets/art-<n>.n.webp` (flat where a frame has none). Filtering from 4× to 2×
smooths the spinning grain and makes room for the Stage normal atlas. The manifest names it in the page's
`normal`, and marks the frames that have one with `lit`.

Adding a sprite is adding `art/<sprite>/0.png` (and any further frames) and running
`bun run art:build`.

## How the game draws it

- `src/App.tsx` loads the `art-*.webp` pages listed in `src/game/art.json` after the Original's
  atlas pages, the Stage's layers and the logo, with mipmaps enabled (`LinearMipmapLinearFilter`).
  Of the Original's six atlas pages (`assets.pages`), only `atlas-1.png` (`EAGER_ORIGINAL_PAGE`,
  which holds the four single-colour overlay sprites the 3D game still samples) loads up front; the
  other five start as 1×1 transparent placeholders in the same array slots so page indices never
  shift, and load on demand the first time `Batch.quad` needs them (or all at once when
  `GameRenderer.sprites` turns on or the 3D Cast fails to load), swapping into every `Batch`'s
  `atlas` uniform and incrementing `GameRenderer.revision`. A page that fails to load is not asked
  for again (`Batch.quad` would ask on every tick); its sprites stay invisible until a reload.
- `Batch` in `src/game/render.ts` binds the new-art pages to separate `ShaderMaterial`s of at most
  16 samplers each (so no fragment shader exceeds WebGL's 16-texture guarantee) and switches
  materials in exact draw order using `BufferGeometry` groups.
- `Batch.sprite` uses `src/game/art.json` when a sprite has new art, honouring the same position,
  origin, scale, angle, tint and alpha as the Original.
- A `lit` frame is drawn by the batch's lit material when the light is on (`Batch.lit`, 3D mode):
  its normal map page is loaded after every other texture (`normalPages`), without mipmaps.
- `Batch.original = true` forces the Original's art: `GameRenderer.render` sets it when
  `GameRenderer.sprites` is `true` (the 2D reference mode of `bun run game:shot`).

## Remade 2D UI sprites (`src/game/ui.json`)

The 44 drawn UI sprites (59 frames: 21 remade Original UI sprites across buttons, HUD panels, HUD
icons, score digits `s_font_score`, text banners and the tap gesture hand, the 5 touch Thumbstick
sprites `s_stick_base`, `s_stick_knob`, `s_hand_hold` (the tap hand without its ring, origin on
the fingertip), `s_text_slide_hold` and the reminder `s_text_hold_thumb`, plus the 2-frame
sound-toggle button `s_button_sound`, the 2-frame fullscreen toggle `s_button_fullscreen`, 4 two-frame keyboard tutorial keycaps `s_key_{left,right,s,d}`,
3 keyboard tutorial text banners `s_text_{move_keys,punch_key,kick_key}`, the wooden scoreboard
pieces `s_scoreboard_panel` and `s_scoreboard_badge`, and the 7 in-game prompt sprites
`s_prompt_panel`, `s_button_{leave,ok,cancel}`, `s_text_{leave_title,leave_body,your_name}`) and
the two remade high-score bitmap fonts (`font_highscore`, `font_bigscore`) are remade in the same
painted-wood look as the title logo
(`concept-art/renders/07-logo/logo-graffiti-wood.webp`, `DESIGN.md`), stored at **2×** game size on
each Original sprite's exact size and origin (or explicit `customSize` for custom UI sprites, and
exact Original glyph `shift` / baseline metrics for bitmap fonts), and packed into
`public/assets/ui-*.webp` with manifest `src/game/ui.json`.

- **Source sheets:** `concept-art/prompts/jobs-ui.ts` defines sixteen 16:9 layout-card jobs
  (`ui-buttons-main`, `ui-icons`, `ui-tiles`, `ui-tiles-fullscreen`, `ui-hud-panels`, `ui-digits`, `ui-texts`,
  `ui-banners`, `ui-hands`, `ui-stick`, `ui-stick-hint`, `ui-keys`, `ui-texts-keyboard`, `ui-scoreboard`, `ui-prompts-board`,
  `ui-prompts-texts`) on flat chroma-key green (`#00ff00`). `bun run ui:art [name ...] [--force]`
  (`scripts/ui-art.ts`) draws each layout card from `src/game/original.json` (or a procedural
  `cardGuide` for replaced/custom pieces: the X share tile, sound-toggle and fullscreen-toggle frames, keycaps, keyboard
  banners, the Thumbstick's track, knob and banners, and the wooden scoreboard pieces; a custom
  sprite can also be drawn from an Original one with `cardSprite`, as `s_hand_hold` is from
  `s_hand_tap`, and place its origin with `customOrigin`), invokes the Google image model
  (`google/gemini-nano-banana-2.1`) with the wood logo as style reference, and saves lossless WebP
  copies + `.prompt.txt` under `concept-art/renders/08-ui/`. A slot can space its card's glyphs
  wider without stretching them (`cardGlyphScale`) or thicken a faint guide bar (`cardBarScaleY`),
  so the model paints lettering in the Original's proportions.
- **Sheets edited after generation:** three checked-in sheets are not what one `ui:art` run gives,
  so don't regenerate them with `--force` unless their sprites should change.
  `ui-buttons-main.webp` had one slot painted over in key green when `s_button_tutorial` moved to
  `ui-banners`; `ui-icons.webp` had slots painted over in key green when `s_bonus` moved to
  `ui-banners`, Facebook (`s_btn_facebook`) was removed, and `s_button_twitter` moved to `ui-tiles`
  as the X share tile (its `.prompt.txt` still holds the earlier prompt while `jobs-ui.ts` now asks
  for the four remaining icons). `ui-banners.webp` is put together from the best cell of several
  runs of its job.
- **Remade bitmap fonts (`scripts/ui-fonts.ts`):** `font_highscore` (all 95 printable ASCII glyphs,
  `0x20..0x7e`) and `font_bigscore` (subset to the 10 digits `0..9`, since it only renders numeric
  scores) are rendered at 4× oversampling via ImageMagick FreeType (`NotoSans-Bold`) with rounded
  stroke softening, warm cream sunlit bevelled faces, and dark charcoal-brown back-rims matching
  the remade UI text, then Lanczos-downsampled to 2× with exact Original `height`, baseline, and
  `shift` advances and packed into `ui.fonts`.
- **Building the UI atlas:** `bun run ui:build` (`scripts/ui-build.ts`, needs ImageMagick) keys out
  the green backdrop with green-spill removal and RGB bleeding, segments each sprite by connected
  components mapped to its layout cell, skips the unreachable swipe tutorial sprites
  (`s_text_swipe`, `s_hand_swipe_left`, `s_hand_swipe_right`) from packing, fits each frame onto
  the exact Original size and origin (or `customSize` for non-Original UI sprites like
  `s_button_sound`, `s_scoreboard_panel`, and `s_scoreboard_badge`, and `digitMetrics` for
  `s_font_score`), bleeds 3 px of RGB around `alpha > 0`, renders `ui.fonts`, shelf-packs
  `public/assets/ui-*.webp` (`q=85`, `webp:alpha-quality=90`, `webp:method=6`, keeping shelf top
  edges off 8 px WebP block boundaries so flat button rims never pull dark fringes), and writes
  `src/game/ui.json`.
- **Rendering:** `src/App.tsx` loads `ui.pages` right after `art.pages`. `Batch` resolves
  `ui.sprites` when `Batch.useUI` is `true` (set on `uiBatch`) and `Batch.original` is `false`,
  `Batch.text(..., 'digits', ...)` resolves `ui.sprites.s_font_score` on both `uiBatch` and
  `worldBatch` (for floating score pop-ups) using the exact Original `digitMetrics` advances, and
  `Batch.text(..., 'font_highscore' | 'font_bigscore', ...)` resolves `ui.fonts` when
  `Batch.original` is `false`. Setting `GameRenderer.sprites = true` restores the Original's UI
  sprites and bitmap fonts everywhere. HTML overlay controls like the sound toggle
  (`s_button_sound`, frames 0 = on, 1 = off) and the fullscreen toggle (`s_button_fullscreen`,
  frames 0 = enter, 1 = exit; shown on phones only, `src/game/fullscreen.ts`) slice their frame from `ui.pages` via `uiSpriteStyle()`
  in `src/game/render.ts`.
- **Left as the Original's:** single-colour alpha-gradient overlays (`s_pause_fade`,
  `s_tutorial_fade`, `s_glow_immortal`, `s_hero_highlight`), the Original swipe tutorial sprites
  (`s_text_swipe`, `s_hand_swipe_left`, `s_hand_swipe_right` — replaced in remade UI by the touch
  Thumbstick's `s_text_slide_hold` and `s_hand_hold`, so only drawn in `GameRenderer.sprites = true`
  reference mode), and sprites the game never draws (`s_btn_facebook`, `s_controll_buttons`,
  `s_tut_arrow`, `s_glow_sun`). World pick-ups remain 3D Blender models (`src/game/cast-props.ts`);
  `ui.json` replaces `s_powerup_shield` as the HUD icon only.

## Regenerating the sources

`scripts/art-particles.ts` and `bun run art:build` need ImageMagick (`magick`);
`scripts/art-pickups.ts` does not. Run `bun run art:build` after either generator to repack
`public/assets/art-*.webp` and `src/game/art.json`.

```sh
bun scripts/art-pickups.ts   # s_powerup_glow (warm radial glow behind floating pick-ups)
bun run art:particles        # s_plank (4, honey) + s_plank_{cedar,walnut,driftwood,birch} (4 each) with their normal maps, s_swing (1)
bun run art:build            # packs public/assets/art-*.webp and src/game/art.json
```
