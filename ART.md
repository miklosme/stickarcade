# New-style 2D sprite art

Some game objects have no Blender model (the pick-up glow behind floating pick-ups, and 2D particle
effects such as planks, mud and the swing trail). They are drawn as new-style 2D sprites in the
look of `DESIGN.md`'s Cast register, replacing the Original's 2009 pixel art frame for frame. The
four pick-ups and the saw wheel (`s_powerup_{hp,shield,bonus,wheel}`) are 3D Blender models drawn
by `CastRenderer` (`MODELS.md`, `RENDERING.md`). Smoke (`s_smoke`, `s_smoke_bordered`) is drawn by
the procedural particle system in `src/game/smoke.ts` (`RENDERING.md`), not from this atlas.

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

## Building the atlas

```sh
bun run art:build
```

`scripts/art-build.ts` scans every folder under `art/`, validates dimensions and frame counts
against `src/game/original.json`, trims transparent margins (keeping a small gutter and bleeding RGB
into transparent pixels so mipmaps never pull dark fringes), packs the frames into 2048×2048-max
WebP atlas pages at `public/assets/art-<n>.webp`, removes stale `art-*.webp` pages, and writes the
manifest `src/game/art.json`. Needs ImageMagick (`magick`).

Adding a sprite is adding `art/<sprite>/0.png` (and any further frames) and running
`bun run art:build`.

## How the game draws it

- `src/App.tsx` loads the `art-*.webp` pages listed in `src/game/art.json` after the Original's
  atlas pages, the Stage's layers and the logo, with mipmaps enabled (`LinearMipmapLinearFilter`).
- `Batch` in `src/game/render.ts` binds the new-art pages to separate `ShaderMaterial`s of at most
  16 samplers each (so no fragment shader exceeds WebGL's 16-texture guarantee) and switches
  materials in exact draw order using `BufferGeometry` groups.
- `Batch.sprite` uses `src/game/art.json` when a sprite has new art, honouring the same position,
  origin, scale, angle, tint and alpha as the Original.
- `Batch.original = true` forces the Original's art: `GameRenderer.render` sets it when
  `GameRenderer.sprites` is `true` (the 2D reference mode of `bun run game:shot`), and `drawHud`
  sets it so HUD icons (`s_powerup_shield`, `s_powerup_bonus_icon`, etc.) stay the Original's 2D art.

## Regenerating the sources

`scripts/art-particles.ts` and `bun run art:build` need ImageMagick (`magick`);
`scripts/art-pickups.ts` does not. Run `bun run art:build` after either generator to repack
`public/assets/art-*.webp` and `src/game/art.json`.

```sh
bun scripts/art-pickups.ts   # s_powerup_glow (warm radial glow behind floating pick-ups)
bun run art:particles        # s_plank (4), s_bean_mud (11), s_swing (1)
bun run art:build            # packs public/assets/art-*.webp and src/game/art.json
```
