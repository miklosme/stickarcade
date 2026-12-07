// Build the warm radial pick-up glow sprite under `art/s_powerup_glow/0.png` at 4x the Original
// sprite size (ART.md). The four pick-ups themselves (hp, shield, bonus, wheel) are 3D Blender
// models drawn by CastRenderer (MODELS.md, RENDERING.md); this sprite stays behind the floating
// pick-ups in the world.
//
//   bun scripts/art-pickups.ts
//   bun run art:build
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import original from '../src/game/original.json';
import type { Assets } from '../src/game/types';

const SCALE = 4;
const root = resolve(import.meta.dir, '..');
const orig = original as Assets;

const spec = orig.sprites.s_powerup_glow!;
const outW = spec.width * SCALE;
const outH = spec.height * SCALE;
const img = new PNG({ width: outW, height: outH });
const cx = outW / 2;
const cy = outH / 2;
// Match Original glow radius (~47.2 game px, near-linear falloff from alpha 254 at r=0 to 0 at edge).
const radius = 47.2 * SCALE;

for (let y = 0; y < outH; y++) {
  for (let x = 0; x < outW; x++) {
    const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
    const i = (y * outW + x) * 4;
    if (r >= 1) {
      img.data[i] = 252;
      img.data[i + 1] = 247;
      img.data[i + 2] = 232;
      img.data[i + 3] = 0;
      continue;
    }
    // Bright warm cream-white (#fefbf0 -> #fcf7e8, no pure white) that lifts both dark walls
    // and pale sky, with Original's near-linear radial alpha falloff (peak 254, ~123 at r=0.5).
    const t = 1 - r;
    const alpha = Math.pow(t, 1.05) * (254 / 255);
    img.data[i] = Math.round(254 - r * 2);
    img.data[i + 1] = Math.round(251 - r * 4);
    img.data[i + 2] = Math.round(240 - r * 8);
    img.data[i + 3] = Math.round(alpha * 255);
  }
}

const outDir = `${root}/art/s_powerup_glow`;
await mkdir(outDir, { recursive: true });
await Bun.write(`${outDir}/0.png`, PNG.sync.write(img));
console.log(`art/s_powerup_glow/0.png ${outW}x${outH} (warm radial glow, radius=${Math.round(radius)}px)`);
