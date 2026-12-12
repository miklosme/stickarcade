// Pack new-style 2D sprite art from `art/<sprite>/<frame>.png` into WebP atlas pages under
// `public/assets/art-*.webp` and write the manifest `src/game/art.json`.
//
//   bun run art:build
//
// Each source PNG is RGBA at exactly 4x the Original sprite's size (with origin at 4x the
// Original's origin), numbered 0.png, 1.png, ... matching the frame count in src/game/original.json.
// Adding a sprite is adding its folder under `art/` and running this script. Needs ImageMagick.
import { PNG } from 'pngjs';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import original from '../src/game/original.json';
import { CRATE_VARIANTS } from '../src/game/cast-crate';
import type { Assets } from '../src/game/types';

const SCALE = 4;
const PLANK_VARIANT_NAMES = new Set(CRATE_VARIANTS.filter((v) => v.id !== 'honey').map((v) => `s_plank_${v.id}`));
const MAX_PAGE = 2048;
const MARGIN = 2; // transparent margin kept around trimmed paint (in 4x source px)
const PAD = 4; // gutter between packed frames in an atlas page (px)

interface ArtPage {
  file: string;
  w: number;
  h: number;
  /** The page's normal map, when one of its frames has one. */
  normal?: string;
}
interface ArtFrame {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  dw: number;
  dh: number;
  ox: number;
  oy: number;
  /** The frame has a normal map (`<frame>.n.png`): the game lights its edges from the sun. */
  lit?: boolean;
}
interface ArtManifest {
  scale: number;
  pages: ArtPage[];
  sprites: Record<string, ArtFrame[]>;
}

const root = resolve(import.meta.dir, '..');
const artDir = `${root}/art`;
const assetsDir = `${root}/public/assets`;
const cacheDir = `${root}/.cache/art`;
const orig = original as Assets;

/**
 * Fill RGB under transparent pixels from the nearest opaque paint, `passes` pixels outward, so
 * bilinear filtering and mipmaps never pull dark fringes across alpha edges.
 */
function bleed(img: PNG, passes: number) {
  const { width, height, data } = img;
  const n = width * height;
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = data[i * 4 + 3]! > 0 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (filled[i]) continue;
        let r = 0,
          g = 0,
          b = 0,
          count = 0;
        for (const [ox, oy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ] as const) {
          const xx = x + ox,
            yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height || !filled[yy * width + xx]) continue;
          const j = (yy * width + xx) * 4;
          r += data[j]!;
          g += data[j + 1]!;
          b += data[j + 2]!;
          count++;
        }
        if (!count) continue;
        next[i] = 1;
        const j = i * 4;
        data[j] = Math.round(r / count);
        data[j + 1] = Math.round(g / count);
        data[j + 2] = Math.round(b / count);
      }
    }
    for (let i = 0; i < n; i++) if (next[i]) filled[i] = 1;
  }
}

interface SourceItem {
  sprite: string;
  frame: number;
  img: PNG;
  /** The frame's normal map, cut to the same box. */
  normal?: PNG;
  tx0: number;
  ty0: number;
  originX: number;
  originY: number;
}

const items: SourceItem[] = [];
const spriteFrames: Record<string, ArtFrame[]> = {};

let dirs: string[] = [];
try {
  const entries = await readdir(artDir, { withFileTypes: true });
  dirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
} catch {
  // art/ does not exist yet
}

for (const name of dirs) {
  const spec = orig.sprites[name] ?? (PLANK_VARIANT_NAMES.has(name) ? orig.sprites.s_plank : undefined);
  if (!spec) throw new Error(`art/${name}: unknown sprite (not in src/game/original.json)`);
  const folder = `${artDir}/${name}`;
  const files = (await readdir(folder)).filter((f) => /^\d+\.png$/.test(f));
  const expectedCount = spec.frames.length;
  if (files.length !== expectedCount) {
    throw new Error(`art/${name}: found ${files.length} frames, expected ${expectedCount}`);
  }
  spriteFrames[name] = new Array<ArtFrame>(expectedCount);
  const expW = spec.width * SCALE;
  const expH = spec.height * SCALE;

  for (let frame = 0; frame < expectedCount; frame++) {
    const filePath = `${folder}/${frame}.png`;
    if (!(await Bun.file(filePath).exists())) {
      throw new Error(`art/${name}: missing frame ${frame}.png`);
    }
    const src = PNG.sync.read(Buffer.from(await Bun.file(filePath).arrayBuffer()));
    if (src.width !== expW || src.height !== expH) {
      throw new Error(
        `art/${name}/${frame}.png: got ${src.width}x${src.height}, expected ${expW}x${expH} (${SCALE}x ${spec.width}x${spec.height})`,
      );
    }
    let x0 = expW,
      y0 = expH,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < expH; y++) {
      for (let x = 0; x < expW; x++) {
        if (src.data[(y * expW + x) * 4 + 3]! > 0) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < x0) {
      spriteFrames[name]![frame] = { page: 0, x: 0, y: 0, w: 0, h: 0, dw: 0, dh: 0, ox: 0, oy: 0 };
      continue;
    }
    const tx0 = Math.max(0, x0 - MARGIN);
    const ty0 = Math.max(0, y0 - MARGIN);
    const tx1 = Math.min(expW - 1, x1 + MARGIN);
    const ty1 = Math.min(expH - 1, y1 + MARGIN);
    const tw = tx1 - tx0 + 1;
    const th = ty1 - ty0 + 1;
    if (tw + PAD * 2 > MAX_PAGE || th + PAD * 2 > MAX_PAGE) {
      throw new Error(`art/${name}/${frame}.png: trimmed size ${tw}x${th} exceeds max atlas page ${MAX_PAGE}`);
    }
    const cropped = new PNG({ width: tw, height: th });
    PNG.bitblt(src, cropped, tx0, ty0, tw, th, 0, 0);
    bleed(cropped, 6);
    let normal: PNG | undefined;
    const normalPath = `${folder}/${frame}.n.png`;
    if (await Bun.file(normalPath).exists()) {
      const n = PNG.sync.read(Buffer.from(await Bun.file(normalPath).arrayBuffer()));
      if (n.width !== expW || n.height !== expH) {
        throw new Error(`art/${name}/${frame}.n.png: got ${n.width}x${n.height}, expected ${expW}x${expH}`);
      }
      normal = new PNG({ width: tw, height: th });
      PNG.bitblt(n, normal, tx0, ty0, tw, th, 0, 0);
    }
    items.push({
      sprite: name,
      frame,
      img: cropped,
      normal,
      tx0,
      ty0,
      originX: spec.originX,
      originY: spec.originY,
    });
  }
}

// Shelf-pack items tallest-first into 2048x2048 max pages.
items.sort((a, b) => b.img.height - a.img.height || b.img.width - a.img.width);

interface Placed {
  item: SourceItem;
  x: number;
  y: number;
}
interface PageBuild {
  placed: Placed[];
  shelves: { y: number; h: number; x: number }[];
  usedW: number;
  usedH: number;
}

const pageBuilds: PageBuild[] = [];
const placeInPage = (page: PageBuild, item: SourceItem): boolean => {
  const rw = item.img.width + PAD;
  const rh = item.img.height + PAD;
  for (const s of page.shelves) {
    if (rh <= s.h && s.x + rw <= MAX_PAGE) {
      page.placed.push({ item, x: s.x, y: s.y });
      s.x += rw;
      page.usedW = Math.max(page.usedW, s.x);
      return true;
    }
  }
  const nextY = page.shelves.length
    ? page.shelves.at(-1)!.y + page.shelves.at(-1)!.h
    : PAD;
  if (nextY + rh <= MAX_PAGE) {
    const shelf = { y: nextY, h: rh, x: PAD + rw };
    page.shelves.push(shelf);
    page.placed.push({ item, x: PAD, y: nextY });
    page.usedW = Math.max(page.usedW, shelf.x);
    page.usedH = Math.max(page.usedH, nextY + rh);
    return true;
  }
  return false;
};

for (const item of items) {
  let ok = false;
  for (const p of pageBuilds) {
    if (placeInPage(p, item)) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    const p: PageBuild = { placed: [], shelves: [], usedW: PAD, usedH: PAD };
    pageBuilds.push(p);
    if (!placeInPage(p, item)) throw new Error(`Failed to pack ${item.sprite}/${item.frame}`);
  }
}

await mkdir(assetsDir, { recursive: true });
await mkdir(cacheDir, { recursive: true });

// Remove stale art-*.webp pages before writing fresh ones.
for (const file of await readdir(assetsDir)) {
  if (/^art-\d+(\.n)?\.webp$/.test(file)) await unlink(`${assetsDir}/${file}`);
}

const round4 = (n: number) => Math.max(4, Math.ceil(n / 4) * 4);
const pages: ArtPage[] = [];

for (let p = 0; p < pageBuilds.length; p++) {
  const build = pageBuilds[p]!;
  const pw = Math.min(MAX_PAGE, round4(build.usedW));
  const ph = Math.min(MAX_PAGE, round4(build.usedH));
  const sheet = new PNG({ width: pw, height: ph });
  sheet.data.fill(0);
  // the page's normal map: flat (a normal that points out of the picture) wherever no frame has one
  const lit = build.placed.some((p) => p.item.normal);
  const normals = new PNG({ width: pw, height: ph });
  for (let i = 0; i < pw * ph; i++) normals.data.set([128, 128, 255, 255], i * 4);

  for (const { item, x, y } of build.placed) {
    const { width: w, height: h } = item.img;
    PNG.bitblt(item.img, sheet, 0, 0, w, h, x, y);
    if (item.normal) PNG.bitblt(item.normal, normals, 0, 0, w, h, x, y);
    // Extrude 1px RGB border into the gutter (alpha stays 0) so linear filtering never samples black.
    const copyRgb = (sx: number, sy: number, dx: number, dy: number) => {
      if (dx < 0 || dy < 0 || dx >= pw || dy >= ph) return;
      const si = (sy * pw + sx) * 4;
      const di = (dy * pw + dx) * 4;
      sheet.data[di] = sheet.data[si]!;
      sheet.data[di + 1] = sheet.data[si + 1]!;
      sheet.data[di + 2] = sheet.data[si + 2]!;
    };
    for (let ix = 0; ix < w; ix++) {
      copyRgb(x + ix, y, x + ix, y - 1);
      copyRgb(x + ix, y + h - 1, x + ix, y + h);
    }
    for (let iy = -1; iy <= h; iy++) {
      const sy = Math.max(y, Math.min(y + h - 1, y + iy));
      copyRgb(x, sy, x - 1, y + iy);
      copyRgb(x + w - 1, sy, x + w, y + iy);
    }

    spriteFrames[item.sprite]![item.frame] = {
      page: p,
      x,
      y,
      w,
      h,
      dw: w / SCALE,
      dh: h / SCALE,
      ox: item.originX - item.tx0 / SCALE,
      oy: item.originY - item.ty0 / SCALE,
      ...(item.normal ? { lit: true } : {}),
    };
  }

  const tmpPng = `${cacheDir}/art-${p}.png`;
  const outRel = `assets/art-${p}.webp`;
  const outPath = `${root}/public/${outRel}`;
  await Bun.write(tmpPng, PNG.sync.write(sheet));
  await Bun.$`magick ${tmpPng} -quality 92 -define webp:exact=true -define webp:alpha-quality=100 ${outPath}`.quiet();
  const normalRel = `assets/art-${p}.n.webp`;
  if (lit) {
    const tmpNormal = `${cacheDir}/art-${p}.n.png`;
    await Bun.write(tmpNormal, PNG.sync.write(normals));
    // Filter the 4× source down to 2× before packing. This also smooths the spinning bevels.
    await Bun.$`magick ${tmpNormal} -alpha off -filter Box -resize 50% -define webp:lossless=true ${root}/public/${normalRel}`.quiet();
  }
  pages.push({ file: outRel, w: pw, h: ph, ...(lit ? { normal: normalRel } : {}) });
  console.log(
    `public/${outRel} ${pw}x${ph} (${build.placed.length} frames${lit ? ', with a normal map' : ''})`,
  );
}

const manifest: ArtManifest = { scale: SCALE, pages, sprites: spriteFrames };
await Bun.write(`${root}/src/game/art.json`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  `src/game/art.json: ${Object.keys(spriteFrames).length} sprites, ${items.length} frames, ${pages.length} page(s)`,
);
