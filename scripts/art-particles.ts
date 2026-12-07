// Generate the new-style 2D particle sprites at 4x the Original's size, aligned to each Original
// frame's shape and origin:
//   art/s_smoke/0..12.png           (400x400, origin 0,0)
//   art/s_smoke_bordered/0..17.png  (400x400, origin 200,200)
//   art/s_plank/0..3.png            (280x280, origin 140,160)
//   art/s_bean_mud/0..10.png        (600x600, origin 460,400)
//   art/s_swing/0.png               (840x1040, origin 188,1040)
//
// Usage: bun run art:particles
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import { pages, root, save, sprite, type Region } from '../concept-art/tools/lib';

const SCALE = 4;
const ART_DIR = resolve(root, 'art');
const OBJECTS_DIR = resolve(root, 'concept-art/renders/03-objects');

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Decode a .webp object render into a PNG via ImageMagick.
async function readWebp(path: string): Promise<PNG> {
  const proc = Bun.spawn(['magick', path, 'png:-'], { stdout: 'pipe', stderr: 'pipe' });
  const [buf, err, code] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) throw new Error(`magick failed on ${path}: ${err.trim()}`);
  return PNG.sync.read(Buffer.from(buf));
}

// Extract one Original frame from its atlas page as an RGBA PNG.
function extractFrame(r: Region): PNG {
  const src = pages[r.page]!;
  const dst = new PNG({ width: r.w, height: r.h });
  for (let y = 0; y < r.h; y++) {
    const si = ((r.y + y) * src.width + r.x) * 4;
    const di = y * r.w * 4;
    dst.data.set(src.data.subarray(si, si + r.w * 4), di);
  }
  return dst;
}

// Exact 1D squared Euclidean distance transform (Felzenszwalb & Huttenlocher).
function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const dx = q - v[k]!;
    d[q] = dx * dx + f[v[k]!]!;
  }
}

// 2D Euclidean distance transform to the nearest 0-pixel (if inside=true, distance inside mask;
// if inside=false, distance outside mask).
function distanceTransform(mask: Uint8Array, w: number, h: number, toZero: boolean): Float32Array {
  const INF = 1e12;
  const grid = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const isTarget = toZero ? mask[i] === 0 : mask[i] !== 0;
    grid[i] = isTarget ? 0 : INF;
  }
  const maxDim = Math.max(w, h);
  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);

  // Transform columns
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]!;
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]!;
  }
  // Transform rows
  for (let y = 0; y < h; y++) {
    const off = y * w;
    for (let x = 0; x < w; x++) f[x] = grid[off + x]!;
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[off + x] = Math.sqrt(d[x]!);
  }
  return grid;
}

// Signed distance field: positive inside mask, negative outside.
function signedDistance(mask: Uint8Array, w: number, h: number): Float32Array {
  const inside = distanceTransform(mask, w, h, true);
  const outside = distanceTransform(mask, w, h, false);
  const sdf = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    sdf[i] = mask[i] ? inside[i]! - 0.5 : -(outside[i]! - 0.5);
  }
  return sdf;
}

// Separable Gaussian blur on a Float32Array.
function gaussianBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma <= 0.1) return src.slice();
  const radius = Math.max(1, Math.ceil(sigma * 2.5));
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const val = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = val;
    sum += val;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i]! /= sum;

  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = clamp(x + k, 0, w - 1);
        acc += src[row + sx]! * kernel[k + radius]!;
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = clamp(y + k, 0, h - 1);
        acc += tmp[sy * w + x]! * kernel[k + radius]!;
      }
      dst[y * w + x] = acc;
    }
  }
  return dst;
}

// Bilinear sample an RGBA PNG at floating-point coordinates.
function sampleBilinear(img: PNG, x: number, y: number): [number, number, number, number] {
  const cx = clamp(x, 0, img.width - 1);
  const cy = clamp(y, 0, img.height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(img.width - 1, x0 + 1);
  const y1 = Math.min(img.height - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;
  const i00 = (y0 * img.width + x0) * 4;
  const i10 = (y0 * img.width + x1) * 4;
  const i01 = (y1 * img.width + x0) * 4;
  const i11 = (y1 * img.width + x1) * 4;
  const d = img.data;
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const top = lerp(d[i00 + c]!, d[i10 + c]!, fx);
    const bot = lerp(d[i01 + c]!, d[i11 + c]!, fx);
    out[c] = lerp(top, bot, fy);
  }
  return out;
}

// ============================================================================
// 1. SMOKE (s_smoke & s_smoke_bordered)
// ============================================================================
// A few large, soft, overlapping billow puffs in sprite-space so frames 0..17
// stay temporally consistent and read as plump, cotton-soft clouds (smoke.webp /
// scene-crate-burst.webp) with NO sharp cracks and NO pure white or black.
interface Billow {
  x: number;
  y: number;
  r: number;
  amp: number;
}

function makeSmokeBillows(): Billow[] {
  // Hand-tuned cluster of a few big, organic, uneven puff centers around the 400x400 canvas
  // (DESIGN.md: "Few big forms... Nothing thin, fiddly or ruler-straight").
  return [
    { x: 205, y: 195, r: 105, amp: 1.0 },
    { x: 145, y: 150, r: 78, amp: 0.92 },
    { x: 265, y: 155, r: 82, amp: 0.95 },
    { x: 140, y: 255, r: 80, amp: 0.88 },
    { x: 260, y: 260, r: 86, amp: 0.9 },
    { x: 200, y: 105, r: 74, amp: 0.94 },
    { x: 205, y: 300, r: 72, amp: 0.86 },
    { x: 95, y: 205, r: 66, amp: 0.85 },
    { x: 310, y: 210, r: 68, amp: 0.85 },
    // Outer ring puffs for frames 3..9 as the smoke ring expands outward
    { x: 115, y: 95, r: 60, amp: 0.85 },
    { x: 295, y: 95, r: 62, amp: 0.85 },
    { x: 100, y: 315, r: 60, amp: 0.82 },
    { x: 305, y: 315, r: 64, amp: 0.82 },
  ];
}

const SMOKE_BILLOWS = makeSmokeBillows();

function renderSmokeFrame(orig: PNG, bordered: boolean, frameIdx: number, totalFrames: number): PNG {
  const W = orig.width * SCALE;
  const H = orig.height * SCALE;

  const fullMask = new Uint8Array(W * H);
  const brightMask = new Uint8Array(W * H);
  let brightCount = 0;
  let fullCount = 0;

  for (let y = 0; y < H; y++) {
    const sy = Math.floor(y / SCALE);
    for (let x = 0; x < W; x++) {
      const sx = Math.floor(x / SCALE);
      const si = (sy * orig.width + sx) * 4;
      const a = orig.data[si + 3]!;
      const r = orig.data[si]!;
      if (a > 128) {
        fullMask[y * W + x] = 1;
        fullCount++;
        if (r > 128) {
          brightMask[y * W + x] = 1;
          brightCount++;
        }
      }
    }
  }

  const sdfFull = signedDistance(fullMask, W, H);
  let sdfBase: Float32Array;
  if (bordered) {
    if (brightCount > 0) {
      const sdfBright = signedDistance(brightMask, W, H);
      sdfBase = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) {
        const fromBright = sdfBright[i]! + 3.4;
        const fromFull = sdfFull[i]! - 4.4;
        sdfBase[i] = Math.max(fromBright, fromFull);
      }
    } else {
      // Frames 13..17 of s_smoke_bordered: soft dissipating wisps (~2.4 game px)
      sdfBase = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) {
        sdfBase[i] = sdfFull[i]! + 0.8;
      }
    }
  } else {
    const pad = fullCount < 200 ? 4.2 : 0.8;
    sdfBase = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      sdfBase[i] = sdfFull[i]! + pad;
    }
  }

  // Smooth the silhouette into chunky, soft rounded cloud contours
  const sdfSmooth = gaussianBlur(sdfBase, W, H, 4.5);

  // Build a silky-smooth volumetric height field combining:
  // 1) Broad cushion dome from the smooth silhouette SDF (so every puff & wisp is round and plump)
  // 2) Smooth-max (log-sum-exp) over a few BIG billow puffs (soft pillowy valleys, zero cracks!)
  const height = new Float32Array(W * H);
  const kSmooth = 6.0; // softness of smooth-max blend between billows
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const d = sdfSmooth[idx]!;
      if (d <= -4) continue;
      const dPos = Math.max(0, d);

      // Broad macro cushion: curves smoothly all the way to the center of even the largest puff
      const tMacro = clamp(dPos / 115, 0, 1);
      const macro = Math.sqrt(Math.max(0, 1 - (1 - tMacro) * (1 - tMacro)));

      // Smooth-max over big billow domes
      let expSum = 0;
      for (let b = 0; b < SMOKE_BILLOWS.length; b++) {
        const bl = SMOKE_BILLOWS[b]!;
        const dx = x - bl.x;
        const dy = y - bl.y;
        const u = 1 - (dx * dx + dy * dy) / (bl.r * bl.r);
        if (u > 0) {
          const val = Math.sqrt(u) * bl.amp;
          expSum += Math.exp(kSmooth * val);
        }
      }
      const billow = expSum > 0 ? Math.log(expSum) / kSmooth : 0.35;
      const billowNorm = clamp((billow - 0.15) / 1.05, 0, 1);
      const interiorW = smoothstep(4, 28, dPos);
      height[idx] = macro * lerp(1.0, 0.44 + 0.62 * billowNorm, interiorW);
    }
  }

  // Generous blur keeps every transition soft and cotton-like
  const hSmooth = gaussianBlur(height, W, H, 5.0);

  // Palette from smoke.webp & scene-crate-burst.webp (NO pure white, NO black):
  // Cool underside: #8a979e (138, 151, 158) -> #9aa39c (154, 163, 156)
  // Soft midtone:   #cfd4cc (207, 212, 204)
  // Warm lit top:   #e6e8e1 (230, 232, 225) -> #ece5d5 (236, 229, 213)
  const colDeep: [number, number, number] = [138, 151, 158]; // #8a979e
  const colShade: [number, number, number] = [164, 173, 168]; // #a4ada8
  const colMid: [number, number, number] = [212, 216, 209]; // #d4d8d1
  const colLit: [number, number, number] = [233, 232, 222]; // #e9e8de
  const colPeak: [number, number, number] = [238, 231, 214]; // #eee7d6

  let frameAlpha = 1.0;
  if (bordered && frameIdx >= 13) {
    frameAlpha = lerp(0.84, 0.44, (frameIdx - 13) / Math.max(1, totalFrames - 14));
  } else if (!bordered && frameIdx >= 10) {
    frameAlpha = lerp(0.88, 0.48, (frameIdx - 10) / Math.max(1, totalFrames - 11));
  }

  // Moderate sun up-right (DESIGN.md) balanced with camera-facing cushion shading
  // so puffs read with rich volume and still hold up cleanly when rotated in-game.
  const lx = 0.52;
  const ly = -0.62;
  const lz = 0.59;

  const out = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const d = sdfSmooth[idx]!;
      const alpha = smoothstep(-2.2, 2.4, d) * frameAlpha;
      if (alpha <= 0.002) continue;

      const xm = Math.max(0, x - 2);
      const xp = Math.min(W - 1, x + 2);
      const ym = Math.max(0, y - 2);
      const yp = Math.min(H - 1, y + 2);
      const gx = (hSmooth[y * W + xp]! - hSmooth[y * W + xm]!) * 28;
      const gy = (hSmooth[yp * W + x]! - hSmooth[ym * W + x]!) * 28;
      const invLen = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const nx = -gx * invLen;
      const ny = -gy * invLen;
      const nz = invLen;

      const ndotl = clamp(nx * lx + ny * ly + nz * lz, -0.6, 1.0);
      const sunTerm = ndotl * 0.5 + 0.5; // 0.2 .. 1.0
      // Pillowy cushion fullness from height & camera-facing curvature
      const cushion = clamp(hSmooth[idx]! * 0.65 + nz * 0.35, 0, 1);

      // Blend 52% camera-facing cushion + 48% directional sun -> clear warm top & cool
      // underside like scene-crate-burst.webp, yet plump and coherent at any angle.
      const rawLight = cushion * 0.52 + sunTerm * 0.48;
      const light = clamp((rawLight - 0.22) / 0.72, 0, 1);

      let r: number, g: number, b: number;
      if (light < 0.3) {
        const t = smoothstep(0.0, 0.3, light);
        r = lerp(colDeep[0], colShade[0], t);
        g = lerp(colDeep[1], colShade[1], t);
        b = lerp(colDeep[2], colShade[2], t);
      } else if (light < 0.6) {
        const t = smoothstep(0.3, 0.6, light);
        r = lerp(colShade[0], colMid[0], t);
        g = lerp(colShade[1], colMid[1], t);
        b = lerp(colShade[2], colMid[2], t);
      } else if (light < 0.85) {
        const t = smoothstep(0.6, 0.85, light);
        r = lerp(colMid[0], colLit[0], t);
        g = lerp(colMid[1], colLit[1], t);
        b = lerp(colMid[2], colLit[2], t);
      } else {
        const t = smoothstep(0.85, 1.0, light);
        r = lerp(colLit[0], colPeak[0], t);
        g = lerp(colLit[1], colPeak[1], t);
        b = lerp(colLit[2], colPeak[2], t);
      }

      const oi = idx * 4;
      out.data[oi] = Math.round(clamp(r, 0, 240));
      out.data[oi + 1] = Math.round(clamp(g, 0, 236));
      out.data[oi + 2] = Math.round(clamp(b, 0, 224));
      out.data[oi + 3] = Math.round(clamp(alpha * 255, 0, 255));
    }
  }
  return out;
}

// ============================================================================
// 2. PLANKS (s_plank) — extracted cleanly from 03-objects/planks.webp
// ============================================================================
interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function alphaBBox(img: PNG, thresh = 16): Box {
  let minX = img.width,
    minY = img.height,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3]! >= thresh) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

function extractPlankCutouts(planksImg: PNG): PNG[] {
  const w = planksImg.width;
  const h = planksImg.height;

  // Segment warm wood pixels from the cool sky / pale cream floor & grey contact shadow.
  const woodMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = planksImg.data[i]!;
      const g = planksImg.data[i + 1]!;
      const b = planksImg.data[i + 2]!;
      // Wood in planks.webp has warm orange-brown hue: R - B > 28, B < 185, R >= G - 6
      if (r - b > 28 && b < 185 && r >= g - 6) {
        woodMask[y * w + x] = 1;
      }
    }
  }

  // Connected components
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  const comps: { pixels: number[]; box: Box }[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!woodMask[start] || seen[start]) continue;
      let head = 0,
        tail = 0;
      q[tail++] = start;
      seen[start] = 1;
      const pixels: number[] = [];
      let minX = x,
        maxX = x,
        minY = y,
        maxY = y;
      while (head < tail) {
        const cur = q[head++]!;
        pixels.push(cur);
        const cx = cur % w;
        const cy = (cur / w) | 0;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (cx + 1 < w && woodMask[cur + 1] && !seen[cur + 1]) {
          seen[cur + 1] = 1;
          q[tail++] = cur + 1;
        }
        if (cx - 1 >= 0 && woodMask[cur - 1] && !seen[cur - 1]) {
          seen[cur - 1] = 1;
          q[tail++] = cur - 1;
        }
        if (cy + 1 < h && woodMask[cur + w] && !seen[cur + w]) {
          seen[cur + w] = 1;
          q[tail++] = cur + w;
        }
        if (cy - 1 >= 0 && woodMask[cur - w] && !seen[cur - w]) {
          seen[cur - w] = 1;
          q[tail++] = cur - w;
        }
      }
      if (pixels.length > 5000) comps.push({ pixels, box: { minX, minY, maxX, maxY } });
    }
  }

  if (comps.length !== 4) {
    throw new Error(`Expected 4 planks in planks.webp, found ${comps.length}`);
  }

  // Order components to match s_plank frames 0..3:
  // 0: top-left, 1: top-right, 2: bottom-left (diagonal), 3: bottom-right (wide)
  const midY = h / 2;
  const top = comps.filter((c) => (c.box.minY + c.box.maxY) / 2 < midY).sort((a, b) => a.box.minX - b.box.minX);
  const bot = comps.filter((c) => (c.box.minY + c.box.maxY) / 2 >= midY).sort((a, b) => a.box.minX - b.box.minX);
  const ordered = [...top, ...bot];

  return ordered.map((comp) => {
    const pad = 4;
    const x0 = Math.max(0, comp.box.minX - pad);
    const y0 = Math.max(0, comp.box.minY - pad);
    const x1 = Math.min(w - 1, comp.box.maxX + pad);
    const y1 = Math.min(h - 1, comp.box.maxY + pad);
    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;

    const localMask = new Uint8Array(cw * ch);
    for (const idx of comp.pixels) {
      const px = idx % w;
      const py = (idx / w) | 0;
      localMask[(py - y0) * cw + (px - x0)] = 1;
    }

    // Smooth anti-aliased edge via SDF, slightly inset by 0.6px to drop any pale sky fringe
    const sdf = signedDistance(localMask, cw, ch);
    const out = new PNG({ width: cw, height: ch });

    // First fill solid interior RGB, then bleed interior RGB outward 3px for clean de-fringed edges
    const rgb = new Float32Array(cw * ch * 3);
    const solid = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const li = y * cw + x;
        const si = ((y + y0) * w + (x + x0)) * 4;
        if (sdf[li]! > 1.2) {
          solid[li] = 1;
          rgb[li * 3] = planksImg.data[si]!;
          rgb[li * 3 + 1] = planksImg.data[si + 1]!;
          rgb[li * 3 + 2] = planksImg.data[si + 2]!;
        }
      }
    }

    // 4-pass color bleed from solid interior to edge pixels so zero pale sky/cream bleeds in
    for (let pass = 0; pass < 4; pass++) {
      const nextSolid = solid.slice();
      const nextRgb = rgb.slice();
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const li = y * cw + x;
          if (solid[li]) continue;
          let sr = 0,
            sg = 0,
            sb = 0,
            cnt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= ch) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= cw) continue;
              const ni = ny * cw + nx;
              if (solid[ni]) {
                sr += rgb[ni * 3]!;
                sg += rgb[ni * 3 + 1]!;
                sb += rgb[ni * 3 + 2]!;
                cnt++;
              }
            }
          }
          if (cnt > 0) {
            nextSolid[li] = 1;
            nextRgb[li * 3] = sr / cnt;
            nextRgb[li * 3 + 1] = sg / cnt;
            nextRgb[li * 3 + 2] = sb / cnt;
          }
        }
      }
      solid.set(nextSolid);
      rgb.set(nextRgb);
    }

    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const li = y * cw + x;
        const alpha = smoothstep(-0.2, 1.4, sdf[li]!);
        if (alpha <= 0.002) continue;
        // Clamp dark crevices slightly so they remain warm dark brown (never black)
        const r = clamp(rgb[li * 3]!, 64, 242);
        const g = clamp(rgb[li * 3 + 1]!, 36, 224);
        const b = clamp(rgb[li * 3 + 2]!, 16, 185);
        const oi = li * 4;
        out.data[oi] = Math.round(r);
        out.data[oi + 1] = Math.round(g);
        out.data[oi + 2] = Math.round(b);
        out.data[oi + 3] = Math.round(alpha * 255);
      }
    }
    return out;
  });
}

function fitPlankToOriginal(cutout: PNG, orig: PNG): PNG {
  const W = orig.width * SCALE;
  const H = orig.height * SCALE;
  const out = new PNG({ width: W, height: H });

  const oBox = alphaBBox(orig, 64);
  const cBox = alphaBBox(cutout, 64);

  // Target rectangle in 4x coordinates: fit tightly over the Original plank's visual footprint
  // (inset by 0.4 game px = 1.6px so it sits right inside the Original's black ink border)
  const inset = 1.6;
  const tx0 = oBox.minX * SCALE + inset;
  const ty0 = oBox.minY * SCALE + inset;
  const tx1 = (oBox.maxX + 1) * SCALE - inset;
  const ty1 = (oBox.maxY + 1) * SCALE - inset;
  const tw = tx1 - tx0;
  const th = ty1 - ty0;

  const cw = cBox.maxX - cBox.minX + 1;
  const ch = cBox.maxY - cBox.minY + 1;

  // Area-averaged 2x2 supersampling for crisp downscaling
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let rSum = 0,
        gSum = 0,
        bSum = 0,
        aSum = 0;
      for (const oy of [-0.25, 0.25]) {
        for (const ox of [-0.25, 0.25]) {
          const u = (x + 0.5 + ox - tx0) / tw;
          const v = (y + 0.5 + oy - ty0) / th;
          if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) continue;
          const sx = cBox.minX + u * (cw - 1);
          const sy = cBox.minY + v * (ch - 1);
          const [r, g, b, a] = sampleBilinear(cutout, sx, sy);
          const af = a / 255;
          rSum += r * af;
          gSum += g * af;
          bSum += b * af;
          aSum += af;
        }
      }
      if (aSum <= 0.01) continue;
      const oi = (y * W + x) * 4;
      out.data[oi] = Math.round(clamp(rSum / aSum, 0, 255));
      out.data[oi + 1] = Math.round(clamp(gSum / aSum, 0, 255));
      out.data[oi + 2] = Math.round(clamp(bSum / aSum, 0, 255));
      out.data[oi + 3] = Math.round(clamp((aSum / 4) * 255, 0, 255));
    }
  }
  return out;
}

// ============================================================================
// 3. MUD (s_bean_mud) — glossy black liquid drips matching 03-objects/mud.webp
// ============================================================================
function renderMudFrame(orig: PNG): PNG {
  const W = orig.width * SCALE;
  const H = orig.height * SCALE;

  // Upscale Original alpha mask to 4x
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = Math.floor(y / SCALE);
    for (let x = 0; x < W; x++) {
      const sx = Math.floor(x / SCALE);
      if (orig.data[(sy * orig.width + sx) * 4 + 3]! > 128) {
        mask[y * W + x] = 1;
      }
    }
  }

  // Smooth metaball-like thickening so 1-game-px staircases & dots become plump, glossy
  // liquid drips at least ~2.2 game px wide (DESIGN.md: nothing smaller than 2 game px).
  const sdfRaw = signedDistance(mask, W, H);
  const sdfDilated = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    sdfDilated[i] = sdfRaw[i]! + 2.4;
  }
  const sdfSmooth = gaussianBlur(sdfDilated, W, H, 2.2);

  // Build 3D liquid dome height field from interior distance
  const height = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const d = sdfSmooth[i]!;
    if (d <= 0) continue;
    // Steep rounded liquid meniscus edge, pillowy top on thicker pools
    const t = clamp(d / 8.5, 0, 1);
    height[i] = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  }
  const hSmooth = gaussianBlur(height, W, H, 1.3);

  // Sun up and to the right (DESIGN.md)
  const lx = 0.52;
  const ly = -0.68;
  const lz = 0.52;
  // View vector straight out of screen (0, 0, 1) -> halfway vector H = normalize(L + V)
  const hx0 = lx;
  const hy0 = ly;
  const hz0 = lz + 1.0;
  const hLen = Math.sqrt(hx0 * hx0 + hy0 * hy0 + hz0 * hz0);
  const hx = hx0 / hLen;
  const hy = hy0 / hLen;
  const hz = hz0 / hLen;

  // Palette from 03-objects/mud.webp:
  // Base shadow: #1b0f00 -> lifted slightly in B to #1c1206 (never pure #000000)
  // Body:        #31302a (49, 48, 42)
  // Warm sheen:  #49473e (73, 71, 62)
  // Specular:    #a0a3a0 (160, 163, 160) to #bfbeba (191, 190, 186)
  const colBase: [number, number, number] = [27, 17, 6];
  const colBody: [number, number, number] = [49, 48, 42];
  const colSheen: [number, number, number] = [78, 76, 68];
  const colSpec: [number, number, number] = [188, 188, 184];

  const out = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const d = sdfSmooth[idx]!;
      const alpha = smoothstep(-0.9, 1.1, d);
      if (alpha <= 0.002) continue;

      const xm = Math.max(0, x - 1);
      const xp = Math.min(W - 1, x + 1);
      const ym = Math.max(0, y - 1);
      const yp = Math.min(H - 1, y + 1);
      const gx = (hSmooth[y * W + xp]! - hSmooth[y * W + xm]!) * 4.5;
      const gy = (hSmooth[yp * W + x]! - hSmooth[ym * W + x]!) * 4.5;
      const invLen = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const nx = -gx * invLen;
      const ny = -gy * invLen;
      const nz = invLen;

      const ndotl = clamp(nx * lx + ny * ly + nz * lz, 0, 1);
      const ndoth = clamp(nx * hx + ny * hy + nz * hz, 0, 1);

      // Diffuse liquid base -> body -> subtle sheen
      let r = lerp(colBase[0], colBody[0], smoothstep(0.05, 0.55, ndotl));
      let g = lerp(colBase[1], colBody[1], smoothstep(0.05, 0.55, ndotl));
      let b = lerp(colBase[2], colBody[2], smoothstep(0.05, 0.55, ndotl));

      const sheen = smoothstep(0.55, 0.92, ndotl) * 0.55;
      r = lerp(r, colSheen[0], sheen);
      g = lerp(g, colSheen[1], sheen);
      b = lerp(b, colSheen[2], sheen);

      // Crisp wet glossy specular highlight along upper-right ridges (matching mud.webp)
      const specBroad = Math.pow(ndoth, 9) * 0.22;
      const specTight = Math.pow(ndoth, 34) * 0.92;
      const spec = clamp(specBroad + specTight, 0, 0.92);
      r = lerp(r, colSpec[0], spec);
      g = lerp(g, colSpec[1], spec);
      b = lerp(b, colSpec[2], spec);

      // Slight darkening at the bottom-left underside meniscus for thick liquid depth
      const edgeRim = 1 - smoothstep(0.5, 3.2, d);
      if (nx * lx + ny * ly < -0.1) {
        r = lerp(r, colBase[0], edgeRim * 0.55);
        g = lerp(g, colBase[1], edgeRim * 0.55);
        b = lerp(b, colBase[2], edgeRim * 0.55);
      }

      const oi = idx * 4;
      out.data[oi] = Math.round(clamp(r, 12, 200));
      out.data[oi + 1] = Math.round(clamp(g, 10, 200));
      out.data[oi + 2] = Math.round(clamp(b, 4, 196));
      out.data[oi + 3] = Math.round(clamp(alpha * 255, 0, 255));
    }
  }
  return out;
}

// ============================================================================
// 4. SWING TRAIL (s_swing) — luminous blue-white ribbon from 03-objects/swing.webp
// ============================================================================
function renderSwing(orig: PNG, swingImg: PNG): PNG {
  const W = orig.width * SCALE;
  const H = orig.height * SCALE;

  // Locate ribbon bbox in swing.webp by difference from per-row studio sky backdrop
  let sMinX = swingImg.width,
    sMinY = swingImg.height,
    sMaxX = -1,
    sMaxY = -1;
  const bgR = new Float32Array(swingImg.height);
  const bgG = new Float32Array(swingImg.height);
  const bgB = new Float32Array(swingImg.height);

  for (let y = 0; y < swingImg.height; y++) {
    const li = (y * swingImg.width + 6) * 4;
    const ri = (y * swingImg.width + swingImg.width - 7) * 4;
    bgR[y] = (swingImg.data[li]! + swingImg.data[ri]!) * 0.5;
    bgG[y] = (swingImg.data[li + 1]! + swingImg.data[ri + 1]!) * 0.5;
    bgB[y] = (swingImg.data[li + 2]! + swingImg.data[ri + 2]!) * 0.5;
    for (let x = 0; x < swingImg.width; x++) {
      const i = (y * swingImg.width + x) * 4;
      const dr = swingImg.data[i]! - bgR[y]!;
      const dg = swingImg.data[i + 1]! - bgG[y]!;
      const db = swingImg.data[i + 2]! - bgB[y]!;
      if (dr * dr + dg * dg + db * db > 400) {
        if (x < sMinX) sMinX = x;
        if (y < sMinY) sMinY = y;
        if (x > sMaxX) sMaxX = x;
        if (y > sMaxY) sMaxY = y;
      }
    }
  }

  // Original s_swing bbox at 4x
  const oBox = alphaBBox(orig, 8);
  const tx0 = oBox.minX * SCALE;
  const ty0 = oBox.minY * SCALE;
  const tw = (oBox.maxX - oBox.minX + 1) * SCALE;
  const th = (oBox.maxY - oBox.minY + 1) * SCALE;

  const sw = sMaxX - sMinX + 1;
  const sh = sMaxY - sMinY + 1;

  // Upscale Original alpha smoothly to 4x and lightly blur to remove 1px Original stepping
  const origAlpha = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = (y + 0.5) / SCALE - 0.5;
    for (let x = 0; x < W; x++) {
      const sx = (x + 0.5) / SCALE - 0.5;
      origAlpha[y * W + x] = sampleBilinear(orig, sx, sy)[3] / 255;
    }
  }
  const smoothOrigAlpha = gaussianBlur(origAlpha, W, H, 1.6);

  const out = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const oa = smoothOrigAlpha[idx]!;
      if (oa <= 0.008) continue;

      const u = (x - tx0) / tw;
      const v = (y - ty0) / th;
      const sx = sMinX + u * (sw - 1);
      const sy = sMinY + v * (sh - 1);
      const [r0, g0, b0] = sampleBilinear(swingImg, sx, sy);

      // Measure how strongly this pixel stands out from swing.webp's sky backdrop
      const by = clamp(Math.round(sy), 0, swingImg.height - 1);
      const dr = r0 - bgR[by]!;
      const dg = g0 - bgG[by]!;
      const db = b0 - bgB[by]!;
      const diff = Math.sqrt(dr * dr + dg * dg + db * db);

      // Luminous core boost: pixels brighter than the sky are the white-blue energy streak
      const luma = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
      const coreBoost = smoothstep(225, 252, luma);

      // Smooth ribbon alpha: follows the Original's trailing fade-out while keeping the
      // glowing core streak luminous and crisp, and tapering cleanly to 0 at the edges.
      const ribbonPresence = smoothstep(6, 26, diff);
      const alpha = clamp(oa * lerp(0.55, 1.0, ribbonPresence) + coreBoost * oa * 0.25, 0, 0.96);

      // Cap pure white slightly to luminous ice-white (#eff7fc) so no pure #ffffff appears
      const r = clamp(r0, 24, 240);
      const g = clamp(g0, 62, 247);
      const b = clamp(b0, 128, 252);

      const oi = idx * 4;
      out.data[oi] = Math.round(r);
      out.data[oi + 1] = Math.round(g);
      out.data[oi + 2] = Math.round(b);
      out.data[oi + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

// ============================================================================
// MAIN
// ============================================================================
async function main() {
  const t0 = performance.now();
  const [planksWebp, swingWebp] = await Promise.all([
    readWebp(`${OBJECTS_DIR}/planks.webp`),
    readWebp(`${OBJECTS_DIR}/swing.webp`),
  ]);

  let totalWritten = 0;

  // 1. s_smoke (13 frames)
  {
    const s = sprite('s_smoke');
    const dir = `${ART_DIR}/s_smoke`;
    await mkdir(dir, { recursive: true });
    for (let i = 0; i < s.frames.length; i++) {
      const orig = extractFrame(s.frames[i]!);
      const img = renderSmokeFrame(orig, false, i, s.frames.length);
      await save(img, `${dir}/${i}.png`);
      totalWritten++;
    }
    console.log(`s_smoke: ${s.frames.length} frames (${s.width * SCALE}x${s.height * SCALE})`);
  }

  // 2. s_smoke_bordered (18 frames)
  {
    const s = sprite('s_smoke_bordered');
    const dir = `${ART_DIR}/s_smoke_bordered`;
    await mkdir(dir, { recursive: true });
    for (let i = 0; i < s.frames.length; i++) {
      const orig = extractFrame(s.frames[i]!);
      const img = renderSmokeFrame(orig, true, i, s.frames.length);
      await save(img, `${dir}/${i}.png`);
      totalWritten++;
    }
    console.log(`s_smoke_bordered: ${s.frames.length} frames (${s.width * SCALE}x${s.height * SCALE})`);
  }

  // 3. s_plank (4 frames)
  {
    const s = sprite('s_plank');
    const dir = `${ART_DIR}/s_plank`;
    await mkdir(dir, { recursive: true });
    const cutouts = extractPlankCutouts(planksWebp);
    for (let i = 0; i < s.frames.length; i++) {
      const orig = extractFrame(s.frames[i]!);
      const img = fitPlankToOriginal(cutouts[i]!, orig);
      await save(img, `${dir}/${i}.png`);
      totalWritten++;
    }
    console.log(`s_plank: ${s.frames.length} frames (${s.width * SCALE}x${s.height * SCALE})`);
  }

  // 4. s_bean_mud (11 frames)
  {
    const s = sprite('s_bean_mud');
    const dir = `${ART_DIR}/s_bean_mud`;
    await mkdir(dir, { recursive: true });
    for (let i = 0; i < s.frames.length; i++) {
      const orig = extractFrame(s.frames[i]!);
      const img = renderMudFrame(orig);
      await save(img, `${dir}/${i}.png`);
      totalWritten++;
    }
    console.log(`s_bean_mud: ${s.frames.length} frames (${s.width * SCALE}x${s.height * SCALE})`);
  }

  // 5. s_swing (1 frame)
  {
    const s = sprite('s_swing');
    const dir = `${ART_DIR}/s_swing`;
    await mkdir(dir, { recursive: true });
    const orig = extractFrame(s.frames[0]!);
    const img = renderSwing(orig, swingWebp);
    await save(img, `${dir}/0.png`);
    totalWritten++;
    console.log(`s_swing: ${s.frames.length} frame (${s.width * SCALE}x${s.height * SCALE})`);
  }

  console.log(`Done: ${totalWritten} frames in ${((performance.now() - t0) / 1000).toFixed(2)}s`);
}

await main();
