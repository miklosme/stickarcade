// Build the five pick-up source sprites under `art/s_powerup_*/0.png` at 4x the Original sprite
// size (ART.md). Cuts each object out of its concept render in `concept-art/renders/03-objects/`,
// fits it to the Original sprite's outline in `src/game/original.json`, fixes the shield's "!"
// emblem (concept-art/README.md), and generates the warm radial pick-up glow.
//
//   bun scripts/art-pickups.ts
//   bun run art:build
//
// Needs ImageMagick (`magick`).
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import original from '../src/game/original.json';
import type { Assets } from '../src/game/types';

const SCALE = 4;
const root = resolve(import.meta.dir, '..');
const cache = `${root}/.cache/art-pickups`;
const orig = original as Assets;

await mkdir(cache, { recursive: true });

const readPng = async (path: string) =>
  PNG.sync.read(Buffer.from(await Bun.file(path).arrayBuffer()));

async function loadRender(name: string): Promise<PNG> {
  const src = `${root}/concept-art/renders/03-objects/${name}.webp`;
  const tmp = `${cache}/${name}.src.png`;
  await Bun.$`magick ${src} PNG32:${tmp}`.quiet();
  return readPng(tmp);
}

/** Measure each row's backdrop RGB from the leftmost and rightmost border strips. */
function rowBackdrop(img: PNG): Float32Array {
  const { width: w, height: h, data } = img;
  const bg = new Float32Array(h * 3);
  for (let y = 0; y < h; y++) {
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let x = 2; x < 18; x++) {
      const i = (y * w + x) * 4;
      r += data[i]!;
      g += data[i + 1]!;
      b += data[i + 2]!;
      n++;
    }
    for (let x = w - 18; x < w - 2; x++) {
      const i = (y * w + x) * 4;
      r += data[i]!;
      g += data[i + 1]!;
      b += data[i + 2]!;
      n++;
    }
    bg[y * 3] = r / n;
    bg[y * 3 + 1] = g / n;
    bg[y * 3 + 2] = b / n;
  }
  return bg;
}

/** Fill RGB under transparent pixels from nearest opaque paint so scaling has no dark/bg fringe. */
function bleed(img: PNG, passes: number) {
  const { width, height, data } = img;
  const n = width * height;
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = data[i * 4 + 3]! > 12 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (filled[i]) continue;
        let r = 0,
          g = 0,
          b = 0,
          c = 0;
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
          c++;
        }
        if (!c) continue;
        next[i] = 1;
        const j = i * 4;
        data[j] = Math.round(r / c);
        data[j + 1] = Math.round(g / c);
        data[j + 2] = Math.round(b / c);
      }
    }
    for (let i = 0; i < n; i++) if (next[i]) filled[i] = 1;
  }
}

/** Keep only the largest 4-connected foreground component in a binary mask (0=bg, 1=fg). */
function keepLargest(mask: Uint8Array, w: number, h: number): Uint8Array {
  const label = new Int32Array(w * h);
  const stack: number[] = [];
  let bestId = 0,
    bestSize = 0;
  for (let s = 0, id = 0; s < w * h; s++) {
    if (!mask[s] || label[s]) continue;
    id++;
    let size = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!,
        x = i % w;
      size++;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < w * h && mask[j] && !label[j]) {
          label[j] = id;
          stack.push(j);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = label[i] === bestId ? 1 : 0;
  return out;
}

/** Fill all interior holes (background pixels not 4-connected to the image border). */
function fillHoles(mask: Uint8Array, w: number, h: number): Uint8Array {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const visit = (i: number) => {
    if (!mask[i] && !outside[i]) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) (visit(x), visit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (visit(y * w), visit(y * w + w - 1));
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < (h - 1) * w) visit(i + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = outside[i] ? 0 : 1;
  return out;
}

/** Erode a binary mask by `radius` pixels (4-connected passes). */
function erode(mask: Uint8Array, w: number, h: number, passes: number): Uint8Array {
  let cur = mask;
  for (let p = 0; p < passes; p++) {
    const next = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (cur[i] && cur[i - 1] && cur[i + 1] && cur[i - w] && cur[i + w]) next[i] = 1;
      }
    }
    cur = next;
  }
  return cur;
}

/** Tight bounding box of a binary mask. */
function maskBounds(mask: Uint8Array, w: number, h: number) {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { x0, y0, x1, y1, bw: x1 - x0 + 1, bh: y1 - y0 + 1 };
}

/** Measure the Original sprite's non-transparent bounding box (in 1x game pixels). */
const page5 = await readPng(`${root}/public/${orig.pages[5]!}`);
function origBounds(name: string) {
  const s = orig.sprites[name]!;
  const f = s.frames[0]!;
  let x0 = f.w,
    y0 = f.h,
    x1 = 0,
    y1 = 0;
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      if (page5.data[((f.y + y) * page5.width + (f.x + x)) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return {
    w: s.width,
    h: s.height,
    x0,
    y0,
    x1,
    y1,
    bw: x1 - x0 + 1,
    bh: y1 - y0 + 1,
    cx: (x0 + x1 + 1) / 2,
    cy: (y0 + y1 + 1) / 2,
  };
}

/**
 * Crop a masked PNG, soften its alpha edge, resize to target 4x bbox, and composite onto a
 * `W*4 x H*4` transparent canvas at `art/<sprite>/0.png`.
 */
async function saveFitted(
  spriteName: string,
  img: PNG,
  mask: Uint8Array,
  opts?: {
    erodePasses?: number;
    alphaBlur?: number;
    /** Override target 4x placement box; defaults to Original sprite's non-transparent bbox. */
    fit?: 'contain' | 'stretch';
    /** Optional center override in source pixels (e.g. concentric hub for spinning wheel). */
    srcCenter?: { x: number; y: number };
  },
) {
  const { width: w, height: h, data } = img;
  const m = opts?.erodePasses ? erode(mask, w, h, opts.erodePasses) : mask;
  const b = maskBounds(m, w, h);

  for (let i = 0; i < w * h; i++) data[i * 4 + 3] = m[i] ? 255 : 0;
  bleed(img, 10);

  const pad = 8;
  const cx0 = Math.max(0, b.x0 - pad);
  const cy0 = Math.max(0, b.y0 - pad);
  const cx1 = Math.min(w - 1, b.x1 + pad);
  const cy1 = Math.min(h - 1, b.y1 + pad);
  const cw = cx1 - cx0 + 1;
  const ch = cy1 - cy0 + 1;

  const keyed = `${cache}/${spriteName}.keyed.png`;
  const scaled = `${cache}/${spriteName}.scaled.png`;
  await Bun.write(keyed, PNG.sync.write(img));

  const ob = origBounds(spriteName);
  const outW = ob.w * SCALE;
  const outH = ob.h * SCALE;
  const targetW = ob.bw * SCALE;
  const targetH = ob.bh * SCALE;

  let resizeArg: string;
  let scaleX: number;
  let scaleY: number;
  if (opts?.fit === 'stretch') {
    scaleX = targetW / b.bw;
    scaleY = targetH / b.bh;
    resizeArg = `${Math.round(cw * scaleX)}x${Math.round(ch * scaleY)}!`;
  } else {
    const s = Math.min(targetW / b.bw, targetH / b.bh);
    scaleX = s;
    scaleY = s;
    resizeArg = `${Math.round(cw * s)}x${Math.round(ch * s)}!`;
  }

  const blur = opts?.alphaBlur ?? 0.8;
  await Bun.$`magick ${keyed} -crop ${cw}x${ch}+${cx0}+${cy0} +repage -channel A -blur 0x${blur} +channel -filter Lanczos -resize ${resizeArg} PNG32:${scaled}`.quiet();

  const piece = await readPng(scaled);
  bleed(piece, 8);

  // Place so the object's center (or srcCenter) lands on the Original sprite's center.
  const srcCx = opts?.srcCenter ? opts.srcCenter.x - cx0 : (b.x0 + b.x1 + 1) / 2 - cx0;
  const srcCy = opts?.srcCenter ? opts.srcCenter.y - cy0 : (b.y0 + b.y1 + 1) / 2 - cy0;
  const dstCx = opts?.srcCenter ? ob.w * SCALE * 0.5 : ob.cx * SCALE;
  const dstCy = opts?.srcCenter ? ob.h * SCALE * 0.5 : ob.cy * SCALE;
  const dx = Math.round(dstCx - srcCx * scaleX);
  const dy = Math.round(dstCy - srcCy * scaleY);

  const canvas = new PNG({ width: outW, height: outH });
  canvas.data.fill(0);
  for (let y = 0; y < piece.height; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= outH) continue;
    for (let x = 0; x < piece.width; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= outW) continue;
      const si = (y * piece.width + x) * 4;
      const di = (ty * outW + tx) * 4;
      canvas.data[di] = piece.data[si]!;
      canvas.data[di + 1] = piece.data[si + 1]!;
      canvas.data[di + 2] = piece.data[si + 2]!;
      canvas.data[di + 3] = piece.data[si + 3]!;
    }
  }

  const outDir = `${root}/art/${spriteName}`;
  await mkdir(outDir, { recursive: true });
  const outPath = `${outDir}/0.png`;
  await Bun.write(outPath, PNG.sync.write(canvas));
  console.log(`art/${spriteName}/0.png ${outW}x${outH} (src bbox ${b.bw}x${b.bh} -> target ${targetW}x${targetH})`);
}

// ---------------------------------------------------------------------------
// 1. s_powerup_hp: dark charcoal outer bezel (#303238-#1f2123) + rounded ivory tile (#e8ded1)
//    + raised red cross (#b72a25), cut whole from powerup-hp.webp.
// ---------------------------------------------------------------------------
{
  const img = await loadRender('powerup-hp');
  const { width: w, height: h, data } = img;
  // Flood-fill the bright warm-white backdrop and halo from the image borders,
  // stopping at the dark charcoal outer bezel (lum ~45..97 vs halo lum >230).
  const isBg = new Uint8Array(w * h);
  const stack: number[] = [];
  const tryVisit = (i: number) => {
    if (isBg[i]) return;
    const y = (i / w) | 0;
    const r = data[i * 4]!,
      g = data[i * 4 + 1]!,
      b = data[i * 4 + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum > 135 || y > 878) {
      isBg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) (tryVisit(x), tryVisit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (tryVisit(y * w), tryVisit(y * w + w - 1));
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w;
    if (x > 0) tryVisit(i - 1);
    if (x < w - 1) tryVisit(i + 1);
    if (i >= w) tryVisit(i - w);
    if (i < (h - 1) * w) tryVisit(i + w);
  }
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = isBg[i] ? 0 : 1;
  const solid = fillHoles(keepLargest(fg, w, h), w, h);
  // Warm-shift only the bright ivory tile toward DESIGN.md / scene-action warm ivory (#e8ded1),
  // leaving the dark charcoal outer bezel untouched.
  for (let i = 0; i < w * h; i++) {
    if (!solid[i]) continue;
    const j = i * 4;
    const r = data[j]!,
      g = data[j + 1]!,
      b = data[j + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (r - b >= 35) {
      // Red cross: keep rich #b72a25 saturation
      data[j] = Math.min(235, Math.round(r * 1.03));
      data[j + 1] = Math.round(g * 0.96);
      data[j + 2] = Math.round(b * 0.92);
    } else if (lum > 140) {
      // Neutral/cool ivory tile surface: warm to #e8ded1 range, never pure white
      data[j] = Math.min(242, Math.round(r * 0.985));
      data[j + 1] = Math.min(234, Math.round(g * 0.945));
      data[j + 2] = Math.min(220, Math.round(b * 0.885));
    }
  }
  await saveFitted('s_powerup_hp', img, solid, { erodePasses: 2, alphaBlur: 0.9, fit: 'contain' });
}

// ---------------------------------------------------------------------------
// 2. s_powerup_bonus: glossy bevelled red "B" (#db3331), cutting out backdrop & counters.
// ---------------------------------------------------------------------------
{
  const img = await loadRender('powerup-bonus');
  const { width: w, height: h, data } = img;
  const bg = rowBackdrop(img);
  // Flood-fill backdrop from borders and from the two counter holes of the "B".
  const isBg = new Uint8Array(w * h);
  const stack: number[] = [];
  const tryVisit = (i: number) => {
    if (isBg[i]) return;
    const y = (i / w) | 0;
    const r = data[i * 4]!,
      g = data[i * 4 + 1]!,
      b = data[i * 4 + 2]!;
    const d = Math.hypot(r - bg[y * 3]!, g - bg[y * 3 + 1]!, b - bg[y * 3 + 2]!);
    // Backdrop + warm peach glow around the B have high green and blue (g > 165, b > 125);
    // the red "B" (including specular highlights and dark crimson side) always has g < 160 or b < 120.
    const isHalo = g > 165 && b > 125;
    if (d < 36 || isHalo || y > 885) {
      isBg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) (tryVisit(x), tryVisit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (tryVisit(y * w), tryVisit(y * w + w - 1));
  // Seed inside the two counter holes of the "B" (upper ~445,320; lower ~520,620).
  for (const [sx, sy] of [
    [450, 320],
    [520, 620],
  ] as const) {
    tryVisit(sy * w + sx);
  }
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w;
    if (x > 0) tryVisit(i - 1);
    if (x < w - 1) tryVisit(i + 1);
    if (i >= w) tryVisit(i - w);
    if (i < (h - 1) * w) tryVisit(i + w);
  }
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = isBg[i] ? 0 : 1;
  const clean = keepLargest(fg, w, h);
  await saveFitted('s_powerup_bonus', img, clean, { erodePasses: 2, alphaBlur: 0.9, fit: 'contain' });
}

// ---------------------------------------------------------------------------
// 3. s_powerup_wheel: smooth bevelled steel saw teeth + dark hub + warm wood bar.
// ---------------------------------------------------------------------------
{
  const img = await loadRender('powerup-wheel');
  const { width: w, height: h, data } = img;
  // Measure left and right edge backdrops separately because the ground shadow reaches the left edge.
  const bgL = new Float32Array(h * 3);
  const bgR = new Float32Array(h * 3);
  for (let y = 0; y < h; y++) {
    let lr = 0, lg = 0, lb = 0, rr = 0, rg = 0, rb = 0;
    for (let x = 2; x < 14; x++) {
      const i = (y * w + x) * 4;
      lr += data[i]!; lg += data[i + 1]!; lb += data[i + 2]!;
      const j = (y * w + (w - 1 - x)) * 4;
      rr += data[j]!; rg += data[j + 1]!; rb += data[j + 2]!;
    }
    bgL[y * 3] = lr / 12; bgL[y * 3 + 1] = lg / 12; bgL[y * 3 + 2] = lb / 12;
    bgR[y * 3] = rr / 12; bgR[y * 3 + 1] = rg / 12; bgR[y * 3 + 2] = rb / 12;
  }
  const isBg = new Uint8Array(w * h);
  const stack: number[] = [];
  const tryVisit = (i: number) => {
    if (isBg[i]) return;
    const y = (i / w) | 0;
    const x = i % w;
    const r = data[i * 4]!,
      g = data[i * 4 + 1]!,
      b = data[i * 4 + 2]!;
    const dL = Math.hypot(r - bgL[y * 3]!, g - bgL[y * 3 + 1]!, b - bgL[y * 3 + 2]!);
    const dR = Math.hypot(r - bgR[y * 3]!, g - bgR[y * 3 + 1]!, b - bgR[y * 3 + 2]!);
    const d = Math.min(dL, dR);
    const distCenter = Math.hypot(x - 512, y - 504);
    // Warm cream floor / blue floor shadow between bottom teeth (outside the inner steel disc r~340).
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const isBottomShadow = y > 855 && distCenter > 348 && b - r > 9 && lum > 155;
    const isBottomCream = y > 815 && distCenter > 348 && r > 205 && g > 200 && b > 180;
    const isBottomFloor = (y > 820 && distCenter > 348 && dR < 42) || isBottomShadow || isBottomCream;
    if (d < 26 || distCenter > 438 || isBottomFloor) {
      isBg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) (tryVisit(x), tryVisit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (tryVisit(y * w), tryVisit(y * w + w - 1));
  // Seed along the bottom floor line below the teeth so gaps between teeth are reached.
  for (let y = 875; y < 945; y += 6) for (let x = 320; x < 700; x += 6) tryVisit(y * w + x);
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w;
    if (x > 0) tryVisit(i - 1);
    if (x < w - 1) tryVisit(i + 1);
    if (i >= w) tryVisit(i - w);
    if (i < (h - 1) * w) tryVisit(i + w);
  }
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = isBg[i] ? 0 : 1;
  const clean = fillHoles(keepLargest(fg, w, h), w, h);
  const b = maskBounds(clean, w, h);
  // Keep hub concentric at sprite origin (50, 50) so rotation doesn't wobble.
  await saveFitted('s_powerup_wheel', img, clean, {
    erodePasses: 2,
    alphaBlur: 0.7,
    fit: 'contain',
    srcCenter: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 },
  });
}

// ---------------------------------------------------------------------------
// 4. s_powerup_shield: bevelled steel shield + sculpted ivory wings + "!" emblem.
// ---------------------------------------------------------------------------
{
  const img = await loadRender('powerup-shield');
  const { width: w, height: h, data } = img;
  const bg = rowBackdrop(img);

  // First, turn the right-side silver bar (x=582..622, y=368..592) into a crisp bevelled "!":
  // Erase a gap at y=506..546 by interpolating horizontally across the steel shield face,
  // soften the bar's new bottom end (y=498..506), and shape the remaining piece (y=546..588)
  // into a matching rounded bevelled silver dot.
  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const i = (y * w + x) * 4;
    data[i] = Math.round(Math.max(0, Math.min(255, r)));
    data[i + 1] = Math.round(Math.max(0, Math.min(255, g)));
    data[i + 2] = Math.round(Math.max(0, Math.min(255, b)));
  };
  const getPx = (x: number, y: number): [number, number, number] => {
    const i = (y * w + x) * 4;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };
  const steelBg = (x: number, y: number): [number, number, number] => {
    // Sample left of the bar (x=574) and right of the bar (x=623, still inside the steel face).
    const ry = Math.min(y, 580);
    const L = getPx(574, ry);
    const R = getPx(623, ry);
    const t = Math.max(0, Math.min(1, (x - 574) / (623 - 574)));
    return [L[0] + (R[0] - L[0]) * t, L[1] + (R[1] - L[1]) * t, L[2] + (R[2] - L[2]) * t];
  };

  // Clear the lower part of the bar (y=502..594) back to smooth steel face.
  for (let y = 502; y <= 594; y++) {
    for (let x = 576; x <= 622; x++) {
      const [r, g, b] = steelBg(x, y);
      setPx(x, y, r, g, b);
    }
  }
  // Add a clean rounded bottom bevel to the upper bar at y=496..506.
  for (let y = 496; y <= 506; y++) {
    const dy = (y - 496) / 10;
    for (let x = 582; x <= 620; x++) {
      const dx = (x - 601) / 19;
      const dist = Math.hypot(dx * 0.85, dy);
      if (dist > 1) {
        const [r, g, b] = steelBg(x, y);
        setPx(x, y, r, g, b);
      } else if (dy > 0.45) {
        // Dark underside bevel on bottom of bar
        const cur = getPx(x, 495);
        const shade = 1 - (dy - 0.45) * 0.65;
        setPx(x, y, cur[0] * shade, cur[1] * shade, cur[2] * shade);
      }
    }
  }
  // Paint a matching raised bevelled silver dot for the "!" centered at (601, 560), radius 20x19.
  const dotCx = 601,
    dotCy = 560,
    dotRx = 19,
    dotRy = 18;
  for (let y = dotCy - dotRy - 4; y <= dotCy + dotRy + 6; y++) {
    for (let x = dotCx - dotRx - 4; x <= dotCx + dotRx + 4; x++) {
      const nx = (x - dotCx) / dotRx;
      const ny = (y - dotCy) / dotRy;
      const d = Math.hypot(nx, ny);
      const [sr, sg, sb] = steelBg(x, y);
      // Soft contact shadow slightly down-left (sun is up-right)
      const sd = Math.hypot((x - (dotCx - 3)) / (dotRx + 2), (y - (dotCy + 3)) / (dotRy + 2));
      if (d > 1.04) {
        if (sd < 1.12) {
          const sh = Math.max(0, 1 - Math.max(0, sd - 0.8) / 0.32) * 0.28;
          setPx(x, y, sr * (1 - sh), sg * (1 - sh), sb * (1 - sh));
        }
        continue;
      }
      // Raised silver bevel matching the bar's palette (#d6d3c6 lit face, #eff0eb top-right rim, #7b8892 shadow rim)
      const light = (nx * 0.55 - ny * 0.75) * 0.5 + 0.5; // 0 bottom-left, 1 top-right
      const rim = Math.max(0, (d - 0.62) / 0.38);
      let r = 212 + (light - 0.5) * 28;
      let g = 208 + (light - 0.5) * 26;
      let b = 198 + (light - 0.5) * 22;
      if (rim > 0) {
        if (light > 0.52) {
          // Bright top-right bevel highlight
          const k = rim * (light - 0.52) * 1.6;
          r += k * 28;
          g += k * 28;
          b += k * 26;
        } else {
          // Cool dark bottom-left bevel rim
          const k = rim * (0.52 - light) * 1.9;
          r *= 1 - k * 0.55;
          g *= 1 - k * 0.45;
          b *= 1 - k * 0.35;
        }
      }
      // Soft AA on outer 1px
      const alpha = d > 0.92 ? Math.max(0, (1.04 - d) / 0.12) : 1;
      setPx(x, y, sr * (1 - alpha) + r * alpha, sg * (1 - alpha) + g * alpha, sb * (1 - alpha) + b * alpha);
    }
  }

  // Cut out the shield + wings from the studio backdrop.
  // Above y=740, the backdrop is cool cyan-white (bg[y]); the wings are warm ivory (r > b + 6)
  // or shaded warm grey, and the shield is darker steel. Exclude the floor shadow below y=745.
  const isBg = new Uint8Array(w * h);
  const stack: number[] = [];
  const tryVisit = (i: number) => {
    if (isBg[i]) return;
    const y = (i / w) | 0;
    if (y > 745) {
      isBg[i] = 1;
      stack.push(i);
      return;
    }
    const r = data[i * 4]!,
      g = data[i * 4 + 1]!,
      b = data[i * 4 + 2]!;
    const br = bg[y * 3]!,
      bgG = bg[y * 3 + 1]!,
      bb = bg[y * 3 + 2]!;
    const d = Math.hypot(r - br, g - bgG, b - bb);
    // Notice the faint white glow right outside the wings is still cool/neutral (r <= b + 8) and bright.
    const isHalo = d < 26 && r - b < 9 && g > 218;
    if (d < 16 || isHalo) {
      isBg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) (tryVisit(x), tryVisit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (tryVisit(y * w), tryVisit(y * w + w - 1));
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w;
    if (x > 0) tryVisit(i - 1);
    if (x < w - 1) tryVisit(i + 1);
    if (i >= w) tryVisit(i - w);
    if (i < (h - 1) * w) tryVisit(i + w);
  }
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = isBg[i] ? 0 : 1;
  const clean = keepLargest(fg, w, h);

  // Clamp any pure-white wing highlights to warm ivory (DESIGN.md: no pure white).
  for (let i = 0; i < w * h; i++) {
    if (!clean[i]) continue;
    const j = i * 4;
    if (data[j]! > 244) data[j] = 244;
    if (data[j + 1]! > 240) data[j + 1] = 240;
    if (data[j + 2]! > 232) data[j + 2] = 232;
  }

  await saveFitted('s_powerup_shield', img, clean, { erodePasses: 4, alphaBlur: 1.0, fit: 'contain' });
}

// ---------------------------------------------------------------------------
// 5. s_powerup_glow: soft warm-cream radial halo behind floating pick-ups (no pure white).
// ---------------------------------------------------------------------------
{
  const ob = origBounds('s_powerup_glow');
  const outW = ob.w * SCALE;
  const outH = ob.h * SCALE;
  const img = new PNG({ width: outW, height: outH });
  const cx = outW / 2;
  const cy = outH / 2;
  // Match Original glow radius (~47.2 game px, linear falloff from alpha 254 at r=0 to 0 at edge).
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
}
