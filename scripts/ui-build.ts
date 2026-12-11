// Build the remade 2D UI sprite atlas from concept-art/renders/08-ui/*.webp (or .png):
//
//   bun run ui:build
//
// Keys out the flat chroma-key green (#00ff00) backdrop with spill removal and RGB bleeding,
// slices each UI sprite/frame by connected components mapped to its layout cell, fits each frame
// to the exact Original sprite size and origin at 2x game resolution, shelf-packs the frames into
// 2048x2048-max WebP atlas pages under `public/assets/ui-*.webp`, and writes `src/game/ui.json`.
// Needs ImageMagick (`magick`).
import { PNG } from 'pngjs';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import original from '../src/game/original.json';
import type { Assets } from '../src/game/types';
import { CARD_H, CARD_W, KEY_RGB, jobs, type CardSlot, type UiJob } from '../concept-art/prompts/jobs-ui';
import { renderUiFonts } from './ui-fonts';

const SCALE = 2; // picture pixels per game pixel, matching logo.webp and the painted Stage
const MAX_PAGE = 2048;
const MARGIN = 2; // transparent margin kept around trimmed paint (in 2x atlas px)
const PAD = 4; // gutter between packed frames in an atlas page (px)

// Green chroma-key thresholds (measured on 2K renders on #00ff00; none of the 25 UI sprites use green paint).
const EG_OPAQUE = 6; // excess green <= 6 -> fully opaque interior
const EG_CLEAR = 115; // excess green >= 115 -> fully transparent backdrop / bloom
const D_LO = 35; // RGB distance to measured corner green below which alpha is 0
const D_HI = 145; // RGB distance above which distance-based alpha is 1
const MIN_COMP_PIXELS = 16; // discard isolated key specks smaller than this on 2K sheet

interface UiPage {
  file: string;
  w: number;
  h: number;
}
interface UiFrame {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  dw: number;
  dh: number;
  ox: number;
  oy: number;
}
interface UiGlyph extends UiFrame {
  shift: number;
}
interface UiFont {
  height: number;
  glyphs: Record<string, UiGlyph>;
}
interface UiManifest {
  scale: number;
  pages: UiPage[];
  sprites: Record<string, UiFrame[]>;
  fonts: Record<string, UiFont>;
}

const root = resolve(import.meta.dir, '..');
const renderDir = `${root}/concept-art/renders/08-ui`;
const assetsDir = `${root}/public/assets`;
const cacheDir = `${root}/.cache/ui/build`;
const orig = original as Assets;

await mkdir(assetsDir, { recursive: true });
await mkdir(cacheDir, { recursive: true });

const origPages = await Promise.all(
  orig.pages.map(async (p) => PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).bytes()))),
);

const readPng = async (path: string) => PNG.sync.read(Buffer.from(await Bun.file(path).arrayBuffer()));

/** Load a rendered UI sheet as PNG, falling back to its checked-in lossless WebP on a fresh clone. */
async function loadSheet(name: string): Promise<PNG> {
  const pngPath = `${renderDir}/${name}.png`;
  if (await Bun.file(pngPath).exists()) return readPng(pngPath);
  const webpPath = `${renderDir}/${name}.webp`;
  if (!(await Bun.file(webpPath).exists())) {
    throw new Error(`Missing UI sheet render: ${webpPath} (run \`bun run ui:art ${name}\` first)`);
  }
  const tmp = `${cacheDir}/${name}.src.png`;
  await Bun.$`magick ${webpPath} ${tmp}`.quiet();
  return readPng(tmp);
}

/**
 * Fill RGB under pixels with alpha <= `threshold` from the nearest pixels with alpha > `threshold`,
 * `passes` pixels outward. Prevents green/dark fringes during downscaling, bilinear filtering, and mipmapping.
 */
function bleed(img: PNG, passes: number, threshold = 0) {
  const { width, height, data } = img;
  const n = width * height;
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = data[i * 4 + 3]! > threshold ? 1 : 0;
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

/**
 * Key out the flat #00ff00 backdrop from a 2K sheet with green-spill suppression and clean edge RGB recovery.
 * Because none of the remade UI sprites use green paint, excess green `g - max(r, b)` gives a crisp
 * anti-aliased matte even on bright cream/ivory edges, while bleeding solid interior RGB across semi-transparent
 * border pixels eliminates both green spill and magenta over-subtraction fringes.
 */
function keyGreenSheet(src: PNG): PNG {
  const { width: w, height: h, data } = src;
  const samples: number[][] = [[], [], []];
  for (const [cx, cy] of [
    [0, 0],
    [w - 24, 0],
    [0, h - 24],
    [w - 24, h - 24],
  ] as const) {
    for (let y = cy; y < cy + 24; y += 3) {
      for (let x = cx; x < cx + 24; x += 3) {
        const i = (y * w + x) * 4;
        if (Math.hypot(data[i]! - KEY_RGB[0], data[i + 1]! - KEY_RGB[1], data[i + 2]! - KEY_RGB[2]) < 80) {
          samples[0]!.push(data[i]!);
          samples[1]!.push(data[i + 1]!);
          samples[2]!.push(data[i + 2]!);
        }
      }
    }
  }
  const bg = samples.map((s, c) => (s.length ? s.sort((a, b) => a - b)[s.length >> 1]! : KEY_RGB[c]!));

  const out = new PNG({ width: w, height: h });
  const despilled = new Uint8Array(w * h * 3);
  const alphaF = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4]!;
    const g = data[i * 4 + 1]!;
    const b = data[i * 4 + 2]!;
    const eg = g - Math.max(r, b);
    const d = Math.min(
      Math.hypot(r - bg[0]!, g - bg[1]!, b - bg[2]!),
      Math.hypot(r - KEY_RGB[0], g - KEY_RGB[1], b - KEY_RGB[2]),
    );
    const aEg = Math.min(1, Math.max(0, 1 - (eg - EG_OPAQUE) / (EG_CLEAR - EG_OPAQUE)));
    const aD = Math.min(1, Math.max(0, (d - D_LO) / (D_HI - D_LO)));
    const a = Math.min(aEg, aD);
    alphaF[i] = a;

    // Suppress green spill without distorting warm/blue/neutral paint.
    const dg = Math.min(g, Math.max(r, b));
    despilled[i * 3] = r;
    despilled[i * 3 + 1] = dg;
    despilled[i * 3 + 2] = b;

    out.data[i * 4] = r;
    out.data[i * 4 + 1] = dg;
    out.data[i * 4 + 2] = b;
    out.data[i * 4 + 3] = Math.round(a * 255);
  }

  // Bleed solid interior RGB (alpha >= 235) outward over semi-transparent edge pixels and surrounding
  // transparent margin, then softly blend edge pixels toward the clean interior RGB.
  const solid = new PNG({ width: w, height: h });
  solid.data.set(out.data);
  bleed(solid, 10, 235);
  for (let i = 0; i < w * h; i++) {
    const a = alphaF[i]!;
    if (a >= 0.92) continue;
    const t = Math.min(1, Math.max(0, (a - 0.5) / 0.42));
    for (let c = 0; c < 3; c++) {
      out.data[i * 4 + c] = Math.round(solid.data[i * 4 + c]! * (1 - t) + despilled[i * 3 + c]! * t);
    }
  }
  return out;
}

interface Comp {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  count: number;
  slotIdx: number;
}

/**
 * Segment a keyed sheet into connected foreground components and assign each component to its slot
 * based on which scaled layout cell contains its center (or nearest cell if slightly shifted across a cell edge).
 */
function segmentSheet(
  keyed: PNG,
  job: UiJob,
): { labels: Int32Array; slotBoxes: ([number, number, number, number] | null)[] } {
  const { width: w, height: h, data } = keyed;
  const labels = new Int32Array(w * h);
  const comps: Comp[] = [];
  const stack: number[] = [];

  for (let start = 0, id = 0; start < w * h; start++) {
    if (labels[start] || data[start * 4 + 3]! < 32) continue;
    id++;
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1,
      count = 0;
    labels[start] = id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w,
        y = (p / w) | 0;
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (labels[ni] || data[ni * 4 + 3]! < 32) continue;
        labels[ni] = id;
        stack.push(ni);
      }
    }
    if (count >= MIN_COMP_PIXELS) {
      comps.push({ id, x0, y0, x1, y1, count, slotIdx: -1 });
    }
  }

  const sx = w / CARD_W;
  const sy = h / CARD_H;
  const cells = job.slots.map((slot) => {
    const [cx, cy, cw, ch] = slot.cell;
    return [cx * sx, cy * sy, (cx + cw) * sx, (cy + ch) * sy] as const;
  });

  // Map component id -> slotIdx
  const idToSlot = new Map<number, number>();
  const slotBoxes: ([number, number, number, number] | null)[] = job.slots.map(() => null);

  for (const comp of comps) {
    const mx = (comp.x0 + comp.x1) / 2;
    const my = (comp.y0 + comp.y1) / 2;
    let chosen = -1;
    for (let s = 0; s < cells.length; s++) {
      const [rx0, ry0, rx1, ry1] = cells[s]!;
      if (mx >= rx0 && mx <= rx1 && my >= ry0 && my <= ry1) {
        chosen = s;
        break;
      }
    }
    if (chosen < 0) {
      // Fallback: nearest cell rectangle
      let bestDist = Infinity;
      for (let s = 0; s < cells.length; s++) {
        const [rx0, ry0, rx1, ry1] = cells[s]!;
        const dx = mx < rx0 ? rx0 - mx : mx > rx1 ? mx - rx1 : 0;
        const dy = my < ry0 ? ry0 - my : my > ry1 ? my - ry1 : 0;
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          chosen = s;
        }
      }
      if (bestDist > 80) chosen = -1;
    }
    if (chosen >= 0) {
      comp.slotIdx = chosen;
      idToSlot.set(comp.id, chosen);
      const cur = slotBoxes[chosen];
      if (!cur) slotBoxes[chosen] = [comp.x0, comp.y0, comp.x1, comp.y1];
      else {
        cur[0] = Math.min(cur[0], comp.x0);
        cur[1] = Math.min(cur[1], comp.y0);
        cur[2] = Math.max(cur[2], comp.x1);
        cur[3] = Math.max(cur[3], comp.y1);
      }
    }
  }

  // Remap pixel labels to slot index (+1 so 0 means unassigned/background)
  const pixelSlot = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const id = labels[i]!;
    if (!id) continue;
    const s = idToSlot.get(id);
    if (s !== undefined) pixelSlot[i] = s + 1;
  }
  // Dilate slot ownership 3px into faint anti-aliased fringe pixels (< 32 alpha) so soft borders stay attached.
  for (let pass = 0; pass < 3; pass++) {
    const next = new Int32Array(pixelSlot);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (pixelSlot[i] || data[i * 4 + 3]! === 0) continue;
        for (const [nx, ny] of [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ] as const) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const own = pixelSlot[ny * w + nx]!;
          if (own) {
            next[i] = own;
            break;
          }
        }
      }
    }
    pixelSlot.set(next);
  }
  return { labels: pixelSlot, slotBoxes };
}

/** Measure Original sprite frame's non-transparent painted bounds inside (0..w, 0..h). */
function origPaintedBounds(sprite: string, frame: number) {
  const spec = orig.sprites[sprite]!;
  const region = spec.frames[frame]!;
  const page = origPages[region.page]!;
  let x0 = region.w,
    y0 = region.h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < region.h; y++) {
    for (let x = 0; x < region.w; x++) {
      if (page.data[((region.y + y) * page.width + (region.x + x)) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

type PackedItem =
  | {
      kind: 'sprite';
      sprite: string;
      frame: number;
      img: PNG;
      dw: number;
      dh: number;
      ox: number;
      oy: number;
    }
  | {
      kind: 'glyph';
      font: string;
      char: string;
      img: PNG;
      dw: number;
      dh: number;
      ox: number;
      oy: number;
      shift: number;
    };

// Validate up front that every referenced sprite defines every expected frame exactly once
// (matching Original frame counts for Original sprites, or contiguous 0..N-1 for custom UI sprites).
const expectedFrames = new Map<string, Map<number, string>>();
const customSizes = new Map<string, [number, number]>();
for (const job of jobs) {
  for (const slot of job.slots) {
    const frameIdx = slot.frame ?? 0;
    const origSpec = orig.sprites[slot.sprite];
    if (!origSpec && !slot.customSize) {
      throw new Error(`Unknown sprite in ${job.name}: ${slot.sprite} (set customSize for non-Original UI)`);
    }
    if (!Number.isInteger(frameIdx) || frameIdx < 0) {
      throw new Error(`${slot.sprite}: invalid frame index ${frameIdx} in ${job.name}`);
    }
    if (origSpec && frameIdx >= origSpec.frames.length) {
      throw new Error(
        `${slot.sprite}: frame index ${frameIdx} out of range (expected 0..${origSpec.frames.length - 1}) in ${job.name}`,
      );
    }
    if (slot.customSize) {
      const prevSize = customSizes.get(slot.sprite);
      if (prevSize && (prevSize[0] !== slot.customSize[0] || prevSize[1] !== slot.customSize[1])) {
        throw new Error(`${slot.sprite}: conflicting customSize in ${job.name}`);
      }
      customSizes.set(slot.sprite, slot.customSize);
    }
    let seen = expectedFrames.get(slot.sprite);
    if (!seen) {
      seen = new Map();
      expectedFrames.set(slot.sprite, seen);
    }
    const prevJob = seen.get(frameIdx);
    if (prevJob !== undefined) {
      throw new Error(
        `Duplicate frame ${slot.sprite}#${frameIdx} (already defined in ${prevJob}, repeated in ${job.name})`,
      );
    }
    seen.set(frameIdx, job.name);
  }
}
const expectedCount = new Map<string, number>();
for (const [name, seen] of expectedFrames) {
  const expected = orig.sprites[name]?.frames.length ?? seen.size;
  const missing: number[] = [];
  for (let f = 0; f < expected; f++) {
    if (!seen.has(f)) missing.push(f);
  }
  if (missing.length) {
    throw new Error(
      `${name}: missing frame(s) ${missing.join(', ')} (defined ${seen.size} of ${expected} expected frames)`,
    );
  }
  expectedCount.set(name, expected);
}

const items: PackedItem[] = [];
const spriteFrames: Record<string, (UiFrame | undefined)[]> = {};

for (const job of jobs) {
  const src = await loadSheet(job.name);
  const keyed = keyGreenSheet(src);
  const { labels, slotBoxes } = segmentSheet(keyed, job);

  for (let sIdx = 0; sIdx < job.slots.length; sIdx++) {
    const slot: CardSlot = job.slots[sIdx]!;
    const frameIdx = slot.frame ?? 0;
    const origSpec = orig.sprites[slot.sprite];
    const spec = origSpec
      ? {
          width: origSpec.width,
          height: origSpec.height,
          originX: origSpec.originX,
          originY: origSpec.originY,
        }
      : {
          width: slot.customSize![0],
          height: slot.customSize![1],
          originX: slot.customOrigin?.[0] ?? slot.customSize![0] / 2,
          originY: slot.customOrigin?.[1] ?? slot.customSize![1] / 2,
        };
    if (!spriteFrames[slot.sprite]) {
      spriteFrames[slot.sprite] = new Array<UiFrame | undefined>(expectedCount.get(slot.sprite)!);
    }

    const box = slotBoxes[sIdx];
    if (!box) throw new Error(`No foreground pixels found for ${slot.sprite}#${frameIdx} in ${job.name}`);

    // Optional top trim (e.g. hanging signboard posts that extend past the Original's top proportion).
    const rawH = box[3] - box[1] + 1;
    const trimTopPx = slot.trimTop ? Math.round(rawH * slot.trimTop) : 0;
    const topY = box[1] + trimTopPx;

    // Tight painted bounds of the extracted slot.
    const gw = box[2] - box[0] + 1;
    const gh = box[3] - topY + 1;
    const ob = origSpec
      ? origPaintedBounds(slot.sprite, frameIdx)
      : { x0: 0, y0: 0, x1: spec.width - 1, y1: spec.height - 1, w: spec.width, h: spec.height };

    // Determine drawn size (in game px) and placement inside Original's (0..spec.width, 0..spec.height).
    let drawW: number;
    let drawH: number;
    let placeX: number; // left edge of painted art in game px within Original sprite
    let placeY: number; // top edge of painted art in game px within Original sprite

    if (slot.fit === 'stretch') {
      drawW = ob.w;
      drawH = ob.h;
      placeX = ob.x0;
      placeY = ob.y0;
    } else if (slot.fit === 'height') {
      const s = Math.min(ob.h / gh, spec.width / gw);
      drawW = gw * s;
      drawH = gh * s;
      placeX = ob.x0 + ob.w / 2 - drawW / 2;
      placeY = ob.y0 + ob.h / 2 - drawH / 2;
    } else if (slot.fit === 'corner-tr') {
      const s = Math.min(ob.w / gw, ob.h / gh);
      drawW = gw * s;
      drawH = gh * s;
      placeX = spec.width - drawW;
      placeY = 0;
    } else if (slot.fit === 'hang-top') {
      const s = Math.min(ob.w / gw, ob.h / gh);
      drawW = gw * s;
      drawH = gh * s;
      placeX = ob.x0 + ob.w / 2 - drawW / 2;
      placeY = 0;
    } else if (slot.fit === 'digit') {
      const metric = orig.digitMetrics[frameIdx]!;
      const s = Math.min(metric.width / gw, ob.h / gh);
      drawW = gw * s;
      drawH = gh * s;
      placeX = metric.left + metric.width / 2 - drawW / 2;
      placeY = ob.y0 + ob.h / 2 - drawH / 2;
    } else {
      // 'painted' and 'hand': uniform fit inside Original's painted bounding box, centered on painted middle.
      const s = Math.min(ob.w / gw, ob.h / gh);
      drawW = gw * s;
      drawH = gh * s;
      placeX = ob.x0 + ob.w / 2 - drawW / 2;
      placeY = ob.y0 + ob.h / 2 - drawH / 2;
    }

    // Clamp placement so painted bounds never drift outside the Original sprite canvas.
    placeX = Math.max(0, Math.min(spec.width - drawW, placeX));
    placeY = Math.max(0, Math.min(spec.height - drawH, placeY));

    // Atlas pixel size: SCALE (2x) game px, capped horizontally so wide strips like s_tutorial_line fit 2048px pages.
    const maxAtlasDim = MAX_PAGE - PAD * 2 - MARGIN * 2;
    const pxW = Math.max(1, Math.min(maxAtlasDim, Math.round(drawW * SCALE)));
    const pxH = Math.max(1, Math.min(maxAtlasDim, Math.round(drawH * SCALE)));

    // Extract and bleed the tight painted crop cleanly in a single pass before Lanczos resize.
    const leftX = box[0];
    const tightOnly = new PNG({ width: gw, height: gh });
    for (let y = 0; y < gh; y++) {
      const srcY = topY + y;
      for (let x = 0; x < gw; x++) {
        const si = srcY * keyed.width + (leftX + x);
        const di = (y * gw + x) * 4;
        if (labels[si] === sIdx + 1) {
          tightOnly.data[di] = keyed.data[si * 4]!;
          tightOnly.data[di + 1] = keyed.data[si * 4 + 1]!;
          tightOnly.data[di + 2] = keyed.data[si * 4 + 2]!;
          tightOnly.data[di + 3] = keyed.data[si * 4 + 3]!;
        } else {
          tightOnly.data[di + 3] = 0;
        }
      }
    }
    bleed(tightOnly, 8, 0);

    const safeName = `${slot.sprite}-${frameIdx}`;
    const inPng = `${cacheDir}/${safeName}.in.png`;
    const outPng = `${cacheDir}/${safeName}.out.png`;
    await Bun.write(inPng, PNG.sync.write(tightOnly));

    const outW = pxW + MARGIN * 2;
    const outH = pxH + MARGIN * 2;
    await Bun.$`magick ${inPng} -filter Lanczos -resize ${pxW}x${pxH}! -background none -gravity center -extent ${outW}x${outH} ${outPng}`.quiet();
    const resized = await readPng(outPng);
    bleed(resized, 6, 0);

    // Drawn dimensions in game px include the MARGIN border proportionally so the paint lands at exact (placeX, placeY, drawW, drawH).
    const scaleX = pxW / drawW;
    const scaleY = pxH / drawH;
    const dw = outW / scaleX;
    const dh = outH / scaleY;
    const ox = spec.originX - (placeX - MARGIN / scaleX);
    const oy = spec.originY - (placeY - MARGIN / scaleY);

    items.push({
      kind: 'sprite',
      sprite: slot.sprite,
      frame: frameIdx,
      img: resized,
      dw: Number(dw.toFixed(3)),
      dh: Number(dh.toFixed(3)),
      ox: Number(ox.toFixed(3)),
      oy: Number(oy.toFixed(3)),
    });
  }
}

// Render smooth 2x bitmap fonts (`font_highscore`, `font_bigscore`) and pack their glyphs alongside UI sprites.
const { items: fontGlyphItems, spaces: fontSpaces } = await renderUiFonts(orig, cacheDir, SCALE, MARGIN);
for (const g of fontGlyphItems) {
  items.push({ kind: 'glyph', ...g });
}
const uiFonts: Record<string, UiFont> = {};
for (const [name, info] of Object.entries(fontSpaces)) {
  uiFonts[name] = {
    height: info.height,
    glyphs: {
      ' ': { page: 0, x: 0, y: 0, w: 0, h: 0, dw: 0, dh: 0, ox: 0, oy: 0, shift: info.spaceShift },
    },
  };
}

// Shelf-pack items tallest-first into 2048x2048 max pages.
items.sort((a, b) => b.img.height - a.img.height || b.img.width - a.img.width);

interface Placed {
  item: PackedItem;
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
const placeInPage = (page: PageBuild, item: PackedItem): boolean => {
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
  const nextY = page.shelves.length ? page.shelves.at(-1)!.y + page.shelves.at(-1)!.h : PAD;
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
    if (!placeInPage(p, item)) {
      const label = item.kind === 'sprite' ? `${item.sprite}#${item.frame}` : `${item.font}:${item.char}`;
      throw new Error(`Failed to pack ${label}`);
    }
  }
}

// Remove stale ui-*.webp pages before writing fresh ones.
for (const file of await readdir(assetsDir)) {
  if (/^ui-\d+\.webp$/.test(file)) await unlink(`${assetsDir}/${file}`);
}

const round4 = (n: number) => Math.max(4, Math.ceil(n / 4) * 4);
const pages: UiPage[] = [];

for (let p = 0; p < pageBuilds.length; p++) {
  const build = pageBuilds[p]!;
  const pw = Math.min(MAX_PAGE, round4(build.usedW));
  const ph = Math.min(MAX_PAGE, round4(build.usedH));
  const sheet = new PNG({ width: pw, height: ph });
  sheet.data.fill(0);

  for (const { item, x, y } of build.placed) {
    const { width: w, height: h } = item.img;
    PNG.bitblt(item.img, sheet, 0, 0, w, h, x, y);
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

    const packedFrame: UiFrame = {
      page: p,
      x,
      y,
      w,
      h,
      dw: item.dw,
      dh: item.dh,
      ox: item.ox,
      oy: item.oy,
    };
    if (item.kind === 'sprite') {
      spriteFrames[item.sprite]![item.frame] = packedFrame;
    } else {
      uiFonts[item.font]!.glyphs[item.char] = { ...packedFrame, shift: item.shift };
    }
  }

  const tmpPng = `${cacheDir}/ui-${p}.png`;
  const outRel = `assets/ui-${p}.webp`;
  const outPath = `${root}/public/${outRel}`;
  await Bun.write(tmpPng, PNG.sync.write(sheet));
  await Bun.$`magick ${tmpPng} -quality 92 -define webp:exact=true -define webp:alpha-quality=100 ${outPath}`.quiet();
  pages.push({ file: outRel, w: pw, h: ph });
  console.log(`public/${outRel} ${pw}x${ph} (${build.placed.length} frames)`);
}

// Verify no holes survived packing, then sort sprite keys alphabetically for clean diffs.
const sortedSprites: Record<string, UiFrame[]> = {};
for (const key of Object.keys(spriteFrames).sort()) {
  const frames = spriteFrames[key]!;
  const expected = expectedCount.get(key)!;
  const completed: UiFrame[] = [];
  for (let f = 0; f < expected; f++) {
    const entry = frames[f];
    if (!entry) throw new Error(`${key}: frame #${f} was not packed into any atlas page`);
    completed.push(entry);
  }
  sortedSprites[key] = completed;
}

const sortedFonts: Record<string, UiFont> = {};
for (const name of Object.keys(uiFonts).sort()) {
  const f = uiFonts[name]!;
  const sortedGlyphs: Record<string, UiGlyph> = {};
  for (const ch of Object.keys(f.glyphs).sort()) sortedGlyphs[ch] = f.glyphs[ch]!;
  sortedFonts[name] = { height: f.height, glyphs: sortedGlyphs };
}

const manifest: UiManifest = { scale: SCALE, pages, sprites: sortedSprites, fonts: sortedFonts };
await Bun.write(`${root}/src/game/ui.json`, `${JSON.stringify(manifest, null, 2)}\n`);
const glyphCount = Object.values(sortedFonts).reduce((n, f) => n + Object.keys(f.glyphs).length, 0);
console.log(
  `src/game/ui.json: ${Object.keys(sortedSprites).length} sprites, ${items.length - fontGlyphItems.length} frames, ${Object.keys(sortedFonts).length} fonts (${glyphCount} glyphs), ${pages.length} page(s)`,
);
