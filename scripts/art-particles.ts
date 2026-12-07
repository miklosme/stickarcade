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
// Opaque 3D cauliflower puffs made of overlapping round lobes (matching
// 03-objects/smoke.webp and 04-scenes/scene-crate-burst.webp).
// A fixed canonical cluster of 3D spheres provides temporal consistency across
// frames 0..17, while SDF-peak packing ensures every detached satellite puff
// and thin ring segment becomes plump 3D lobes with no flat cut-out edges.
interface SmokeLobe {
  x: number;
  y: number;
  z: number;
  r: number;
}

// Hand-tuned canonical 3D cauliflower cluster around the 400x400 canvas.
// Fewer, larger overlapping billows (6-10 active in full puffs) that merge via
// 3D smooth-union into one cohesive matte cloud mass (DESIGN.md: "Few big forms").
const CANONICAL_LOBES: readonly SmokeLobe[] = [
  // Foreground hero billows (central cluster for frames 0..2)
  { x: 204, y: 204, z: 42, r: 68 },
  { x: 146, y: 238, z: 36, r: 60 },
  { x: 256, y: 226, z: 38, r: 62 },
  { x: 164, y: 146, z: 34, r: 58 },
  { x: 242, y: 144, z: 36, r: 58 },
  // Midground ring billows (frame 2 body & frames 3..5 expanding ring)
  { x: 198, y: 102, z: 26, r: 54 },
  { x: 112, y: 186, z: 24, r: 54 },
  { x: 290, y: 186, z: 28, r: 54 },
  { x: 130, y: 280, z: 26, r: 54 },
  { x: 276, y: 278, z: 24, r: 54 },
  { x: 204, y: 298, z: 30, r: 56 },
  // Outer ring & crown billows
  { x: 138, y: 112, z: 18, r: 46 },
  { x: 266, y: 112, z: 20, r: 46 },
  { x: 96, y: 238, z: 16, r: 44 },
  { x: 308, y: 236, z: 18, r: 44 },
  { x: 160, y: 316, z: 16, r: 44 },
  { x: 248, y: 316, z: 16, r: 44 },
];

// Deterministic smooth spatial hash for consistent z-depth and tuft angles
function spatialHash(x: number, y: number, salt = 0): number {
  const s = Math.sin(x * 0.043 + y * 0.071 + salt * 1.913) * 43758.5453;
  return s - Math.floor(s);
}

function spatialZ(x: number, y: number): number {
  return 12 + spatialHash(x, y, 0) * 22;
}

// Polynomial smooth minimum for organic metaball-like lobe merging
function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
}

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
      // Frames 13..17 of s_smoke_bordered: small dissipating puffs
      sdfBase = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) {
        sdfBase[i] = sdfFull[i]! + 0.8;
      }
    }
  } else {
    const pad = fullCount < 200 ? 3.2 : 0.8;
    sdfBase = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      sdfBase[i] = sdfFull[i]! + pad;
    }
  }

  // Lightly smooth the silhouette SDF without erasing thin ring segments or small satellites
  const sdf = gaussianBlur(sdfBase, W, H, 2.0);

  // Build active 3D cauliflower lobes for this frame:
  // 1) Activate canonical lobes whose centers sit well inside the silhouette (temporal consistency).
  // 2) Connected-component-aware packing: ensure every detached satellite puff gets 1-2 plump
  //    round lobes, and fill only genuinely uncovered big interior regions (no tiny pimple beads).
  const lobes: SmokeLobe[] = [];
  const frameScale = frameIdx === 0 ? 0.48 : frameIdx === 1 ? 0.66 : 1.0;

  for (const cl of CANONICAL_LOBES) {
    const ix = clamp(Math.round(cl.x), 0, W - 1);
    const iy = clamp(Math.round(cl.y), 0, H - 1);
    const d = sdf[iy * W + ix]!;
    if (d > 8.0) {
      // Cap radius so the lobe stays faithful to the Original's silhouette while bulging naturally
      const r = clamp(Math.min(cl.r * frameScale, d + 12.0), 20, 68);
      lobes.push({ x: cl.x, y: cl.y, z: cl.z, r });
    }
  }

  // Track 2D coverage of placed lobes
  const cov = new Float32Array(W * H);
  cov.fill(-1e6);
  const stampCoverage = (l: SmokeLobe) => {
    const x0 = Math.max(0, Math.floor(l.x - l.r - 4));
    const x1 = Math.min(W - 1, Math.ceil(l.x + l.r + 4));
    const y0 = Math.max(0, Math.floor(l.y - l.r - 4));
    const y1 = Math.min(H - 1, Math.ceil(l.y + l.r + 4));
    for (let y = y0; y <= y1; y++) {
      const dy = y - l.y;
      const row = y * W;
      for (let x = x0; x <= x1; x++) {
        const dx = x - l.x;
        const val = l.r - Math.sqrt(dx * dx + dy * dy);
        if (val > cov[row + x]!) cov[row + x] = val;
      }
    }
  };
  for (const l of lobes) stampCoverage(l);

  // Connected components of sdf > 1.5 (stride 2 grid for speed) so every detached satellite
  // puff gets a clean, plump round lobe without spawning tiny perimeter pimples on big puffs.
  const gw = W >> 1;
  const gh = H >> 1;
  const seen = new Uint8Array(gw * gh);
  const queue = new Int32Array(gw * gh);
  for (let gy = 1; gy < gh - 1; gy++) {
    for (let gx = 1; gx < gw - 1; gx++) {
      const gi = gy * gw + gx;
      if (seen[gi] || sdf[(gy * 2) * W + gx * 2]! <= 1.5) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = gi;
      seen[gi] = 1;
      let peakD = -1;
      let peakX = gx * 2;
      let peakY = gy * 2;
      let anyCovered = false;
      while (head < tail) {
        const cur = queue[head++]!;
        const cx = cur % gw;
        const cy = (cur / gw) | 0;
        const px = cx * 2;
        const py = cy * 2;
        const d = sdf[py * W + px]!;
        if (d > peakD) {
          peakD = d;
          peakX = px;
          peakY = py;
        }
        if (cov[py * W + px]! > 0) anyCovered = true;
        if (cx + 1 < gw && !seen[cur + 1] && sdf[py * W + px + 2]! > 1.5) {
          seen[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cx - 1 >= 0 && !seen[cur - 1] && sdf[py * W + px - 2]! > 1.5) {
          seen[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cy + 1 < gh && !seen[cur + gw] && sdf[(py + 2) * W + px]! > 1.5) {
          seen[cur + gw] = 1;
          queue[tail++] = cur + gw;
        }
        if (cy - 1 >= 0 && !seen[cur - gw] && sdf[(py - 2) * W + px]! > 1.5) {
          seen[cur - gw] = 1;
          queue[tail++] = cur - gw;
        }
      }
      if (!anyCovered && peakD > 1.6) {
        // Organic 2-lobe cloud tuft for detached satellite puffs (never a single perfect marble)
        const r1 = clamp(peakD + 4.0, 11, 32);
        const z1 = spatialZ(peakX, peakY);
        const ang = spatialHash(peakX, peakY, 1) * Math.PI * 2;
        const off = r1 * 0.56;
        const l1: SmokeLobe = {
          x: peakX - Math.cos(ang) * off * 0.35,
          y: peakY - Math.sin(ang) * off * 0.35,
          z: z1 + 3,
          r: r1 * 0.9,
        };
        const l2: SmokeLobe = {
          x: peakX + Math.cos(ang) * off * 0.65,
          y: peakY + Math.sin(ang) * off * 0.65,
          z: z1 - 3,
          r: r1 * 0.74,
        };
        lobes.push(l1, l2);
        stampCoverage(l1);
        stampCoverage(l2);
      }
    }
  }

  // Fill only genuinely uncovered chunky interior regions (high threshold prevents tiny
  // perimeter marbles while keeping expanding rings like s_smoke/3 cohesive).
  const minBigPeak = frameIdx <= 1 ? 8.5 : 9.5;
  for (let iter = 0; iter < 12; iter++) {
    let bestD = minBigPeak;
    let bestX = -1;
    let bestY = -1;
    for (let y = 4; y < H - 4; y += 2) {
      const row = y * W;
      for (let x = 4; x < W - 4; x += 2) {
        const d = sdf[row + x]!;
        if (d > bestD && cov[row + x]! < -3.0) {
          bestD = d;
          bestX = x;
          bestY = y;
        }
      }
    }
    if (bestX < 0) break;
    const r = clamp(bestD + 11.0, 22, 54);
    const l: SmokeLobe = { x: bestX, y: bestY, z: spatialZ(bestX, bestY), r };
    lobes.push(l);
    stampCoverage(l);
  }

  // Compute macro cloud center and span so shading reads as one unified volume
  // (upper-right lit, lower-left softly shaded) rather than isolated glossy balls.
  let sumW = 0;
  let cx = W * 0.5;
  let cy = H * 0.5;
  let maxLobeR = 16;
  if (lobes.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const l of lobes) {
      const w = l.r * l.r;
      sx += l.x * w;
      sy += l.y * w;
      sumW += w;
      if (l.r > maxLobeR) maxLobeR = l.r;
    }
    cx = sx / sumW;
    cy = sy / sumW;
  }
  let macroR = 40;
  for (const l of lobes) {
    const ext = Math.hypot(l.x - cx, l.y - cy) + l.r;
    if (ext > macroR) macroR = ext;
  }

  // Sun up and to the right (DESIGN.md)
  const lx0 = 0.6;
  const ly0 = -0.64;
  const lz0 = 0.48;
  const lLen = Math.hypot(lx0, ly0, lz0);
  const lx = lx0 / lLen;
  const ly = ly0 / lLen;
  const lz = lz0 / lLen;

  // Warm matte cream cloud palette sampled from concept-art/renders/03-objects/smoke.webp
  // and scene-crate-burst.webp (neutral stone shadows, no cool cyan, no clipped pure white):
  // Deep crevice shadow:     #6e7573 (110, 117, 115)
  // Soft cloud shadow:       #919896 (145, 152, 150) — neutral (B-R ~ +5, blending to ~0 in shade)
  // Warm greige midtone:     #c2c1b8 (194, 193, 184) — R-B +10
  // Warm matte cream body:   #e4e0d3 (228, 224, 211) — R-B +17
  // Soft sunlit peak:        #f1ede1 (241, 237, 225) — R-B +16, L ~ 237 (matte, not pure white)
  const colDeep: [number, number, number] = [110, 117, 115];
  const colShade: [number, number, number] = [145, 152, 150];
  const colMid: [number, number, number] = [194, 193, 184];
  const colLit: [number, number, number] = [228, 224, 211];
  const colPeak: [number, number, number] = [241, 237, 225];

  // Smoke puffs are opaque (like smoke.webp and scene-crate-burst.webp); only the very last
  // tiny dissipating wisps gently fade out.
  let frameAlpha = 1.0;
  if (bordered && frameIdx >= 15) {
    frameAlpha = lerp(0.92, 0.65, (frameIdx - 15) / Math.max(1, totalFrames - 16));
  } else if (!bordered && frameIdx >= 11) {
    frameAlpha = lerp(0.92, 0.68, (frameIdx - 11) / Math.max(1, totalFrames - 12));
  }

  // Smooth-union blend radius: tight enough to preserve chunky billowing pillows and soft
  // shadowed valleys, smooth enough that lobes merge into one cohesive cloud (no bubble seams).
  const k2d = clamp(maxLobeR * 0.16, 4, 10);
  const k3d = clamp(maxLobeR * 0.2, 5, 12);

  const out = new PNG({ width: W, height: H });
  const nearIdx = new Int32Array(Math.max(1, lobes.length));

  const evalSdf3D = (px: number, py: number, pz: number, count: number): number => {
    const l0 = lobes[nearIdx[0]!]!;
    let d = Math.hypot(px - l0.x, py - l0.y, pz - l0.z) - l0.r;
    for (let k = 1; k < count; k++) {
      const l = lobes[nearIdx[k]!]!;
      const di = Math.hypot(px - l.x, py - l.y, pz - l.z) - l.r;
      d = smin(d, di, k3d);
    }
    return d;
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let nearCount = 0;
      let d2d = 1e6;
      let zHi = -1e6;
      let zCore = -1e6;

      for (let i = 0; i < lobes.length; i++) {
        const l = lobes[i]!;
        const dx = x - l.x;
        const dy = y - l.y;
        const limit = l.r + k3d + 3;
        const d2 = dx * dx + dy * dy;
        if (d2 > limit * limit) continue;
        nearIdx[nearCount++] = i;
        const dist = Math.sqrt(d2);
        const sd2 = dist - l.r;
        d2d = nearCount === 1 ? sd2 : smin(d2d, sd2, k2d);
        const top = l.z + l.r + k3d * 0.35;
        if (top > zHi) zHi = top;
        if (d2 < l.r * l.r) {
          const zc = l.z + Math.sqrt(l.r * l.r - d2) * 0.1;
          if (zc > zCore) zCore = zc;
        } else if (l.z > zCore) {
          zCore = l.z;
        }
      }

      if (nearCount === 0 || d2d > 1.2) continue;
      // Crisp, opaque outer edge (~0.45 game px AA)
      const alpha = smoothstep(0.95, -0.85, d2d) * frameAlpha;
      if (alpha <= 0.002) continue;

      // Find front-most z on the smooth-union 3D cloud surface via bisection
      let lo = zCore;
      let hi = zHi;
      // Ensure lo is inside (or near the minimum of F along z)
      if (evalSdf3D(x, y, lo, nearCount) > 0) {
        lo -= 14;
      }
      for (let it = 0; it < 7; it++) {
        const mid = (lo + hi) * 0.5;
        if (evalSdf3D(x, y, mid, nearCount) <= 0) lo = mid;
        else hi = mid;
      }
      const pz = (lo + hi) * 0.5;

      // Smooth 3D surface normal from central differences of the smooth-union SDF
      const eps = 1.2;
      let gx = evalSdf3D(x + eps, y, pz, nearCount) - evalSdf3D(x - eps, y, pz, nearCount);
      let gy = evalSdf3D(x, y + eps, pz, nearCount) - evalSdf3D(x, y - eps, pz, nearCount);
      let gz = evalSdf3D(x, y, pz + eps, nearCount) - evalSdf3D(x, y, pz - eps, nearCount);
      if (gz < 0.05) gz = 0.05;
      const gLen = Math.hypot(gx, gy, gz) || 1;
      const lnx = gx / gLen;
      const lny = gy / gLen;
      const lnz = gz / gLen;

      // Macro puff normal so the whole cloud shades as one cohesive billowing mass
      const mx = clamp((x - cx) / macroR, -1, 1);
      const my = clamp((y - cy) / macroR, -1, 1);
      const mz = Math.sqrt(Math.max(0.18, 1 - 0.65 * (mx * mx + my * my)));
      const mLen = Math.hypot(mx, my, mz) || 1;

      const nx0 = lnx * 0.6 + (mx / mLen) * 0.4;
      const ny0 = lny * 0.6 + (my / mLen) * 0.4;
      const nz0 = lnz * 0.6 + (mz / mLen) * 0.4;
      const nLen = Math.hypot(nx0, ny0, nz0) || 1;
      const nx = nx0 / nLen;
      const ny = ny0 / nLen;
      const nz = nz0 / nLen;

      // Soft matte Lambertian sun light (no specular dot) with rich shadow rolloff
      const ndotl = nx * lx + ny * ly + nz * lz;
      const sunTerm = clamp((ndotl + 0.22) / 1.22, 0, 1);

      // Gentle camera-facing fill so randomly rotated puffs stay coherent without washing out shade
      const dome = 0.1 + 0.48 * Math.pow(clamp(nz, 0, 1), 0.85);

      // Soft valley Ambient Occlusion + gentle lobe-on-lobe sun shadow
      let ao = 1.0;
      let castShadow = 1.0;
      for (let j = 0; j < lobes.length; j++) {
        const o = lobes[j]!;
        const vx = o.x - x;
        const vy = o.y - y;
        const vz = o.z - pz;
        const dist2 = vx * vx + vy * vy + vz * vz;
        const maxRange = o.r * 2.1;
        if (dist2 > maxRange * maxRange) continue;
        const dist = Math.sqrt(dist2);
        const gap = dist - o.r;

        // Only occlude from lobes that sit outside/beside this surface point (not the lobe we're on)
        if (gap > -o.r * 0.35 && gap < o.r * 0.62) {
          const facing = (vx * lnx + vy * lny + vz * lnz) / Math.max(dist, 1e-4);
          if (facing > 0.02) {
            const prox = smoothstep(o.r * 0.62, -o.r * 0.15, gap);
            ao *= 1 - prox * facing * 0.62;
          }
        }

        // Soft cast shadow from neighboring lobes toward the sun
        const t = vx * lx + vy * ly + vz * lz;
        if (t > o.r * 0.2) {
          const perp = Math.sqrt(Math.max(0, dist2 - t * t));
          if (perp < o.r * 1.15) {
            const s = smoothstep(o.r * 1.15, o.r * 0.35, perp) * smoothstep(o.r * 0.2, o.r * 0.65, t);
            castShadow *= 1 - s * 0.44;
          }
        }
      }
      ao = clamp(ao, 0.25, 1.0);
      castShadow = clamp(castShadow, 0.46, 1.0);

      // 70% directional upper-right sun + 30% rotation-invariant fill, sculpted by valley AO
      const raw = (sunTerm * 0.7 + dome * 0.3) * (0.28 + 0.72 * ao) * castShadow;
      const light = clamp((raw - 0.1) / 0.78, 0, 1);

      let r: number, g: number, b: number;
      if (light < 0.26) {
        const t = smoothstep(0.0, 0.26, light);
        r = lerp(colDeep[0], colShade[0], t);
        g = lerp(colDeep[1], colShade[1], t);
        b = lerp(colDeep[2], colShade[2], t);
      } else if (light < 0.56) {
        const t = smoothstep(0.26, 0.56, light);
        r = lerp(colShade[0], colMid[0], t);
        g = lerp(colShade[1], colMid[1], t);
        b = lerp(colShade[2], colMid[2], t);
      } else if (light < 0.86) {
        const t = smoothstep(0.56, 0.86, light);
        r = lerp(colMid[0], colLit[0], t);
        g = lerp(colMid[1], colLit[1], t);
        b = lerp(colMid[2], colLit[2], t);
      } else {
        const t = smoothstep(0.86, 1.0, light);
        r = lerp(colLit[0], colPeak[0], t);
        g = lerp(colLit[1], colPeak[1], t);
        b = lerp(colLit[2], colPeak[2], t);
      }

      const oi = (y * W + x) * 4;
      out.data[oi] = Math.round(clamp(r, 0, 245));
      out.data[oi + 1] = Math.round(clamp(g, 0, 242));
      out.data[oi + 2] = Math.round(clamp(b, 0, 232));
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
        const r = clamp(rgb[li * 3]!, 46, 250);
        const g = clamp(rgb[li * 3 + 1]!, 24, 232);
        const b = clamp(rgb[li * 3 + 2]!, 10, 190);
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

  // Sculpt sunlit top/upper-right bevel and shaded bottom/lower-left underside bevel
  // directly at 4x scale (1.5-2.5 game px bevel per DESIGN.md), matching planks.webp's
  // bevel orientation and scene-crate-burst.webp's high-contrast sunlit wood range
  // (brightest 10% ~190, darkest 10% ~90).
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (out.data[i * 4 + 3]! > 96) mask[i] = 1;
  }
  const sdf = gaussianBlur(signedDistance(mask, W, H), W, H, 1.0);
  // Sun direction up-right matching planks.webp bevel orientation
  const slx = 0.45;
  const sly = -0.89;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const oi = idx * 4;
      if (out.data[oi + 3]! <= 4) continue;
      const d = sdf[idx]!;
      const xm = Math.max(0, x - 1);
      const xp = Math.min(W - 1, x + 1);
      const ym = Math.max(0, y - 1);
      const yp = Math.min(H - 1, y + 1);
      // Outward edge normal (points from interior toward edge)
      const gx = -(sdf[y * W + xp]! - sdf[y * W + xm]!);
      const gy = -(sdf[yp * W + x]! - sdf[ym * W + x]!);
      const gLen = Math.hypot(gx, gy) || 1;
      const enx = gx / gLen;
      const eny = gy / gLen;
      const sunFacing = enx * slx + eny * sly;

      let r = out.data[oi]!;
      let g = out.data[oi + 1]!;
      let b = out.data[oi + 2]!;

      // Bright warm golden-tan sun-side bevel (~9px wide at 4x = ~2.2 game px)
      const bevelSun = (1 - smoothstep(1.5, 12.0, d)) * smoothstep(0.1, 0.7, sunFacing);
      if (bevelSun > 0) {
        r = lerp(r, 248, bevelSun * 0.84);
        g = lerp(g, 210, bevelSun * 0.82);
        b = lerp(b, 138, bevelSun * 0.76);
      }

      // Deep warm chestnut underside bevel (~9px wide at 4x)
      const bevelShade = (1 - smoothstep(1.0, 10.5, d)) * smoothstep(-0.12, -0.72, sunFacing);
      if (bevelShade > 0) {
        r = lerp(r, 86, bevelShade * 0.62);
        g = lerp(g, 45, bevelShade * 0.62);
        b = lerp(b, 18, bevelShade * 0.62);
      }

      // Gently deepen dark wood-grain crevices so shadows reach scene-crate-burst's contrast
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 118 && bevelSun < 0.15) {
        const darkT = smoothstep(118, 72, lum);
        r *= 1 - darkT * 0.18;
        g *= 1 - darkT * 0.22;
        b *= 1 - darkT * 0.26;
      }

      out.data[oi] = Math.round(clamp(r, 42, 250));
      out.data[oi + 1] = Math.round(clamp(g, 22, 232));
      out.data[oi + 2] = Math.round(clamp(b, 10, 185));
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

  // Keep the Original's narrow drips and separate droplets intact (no dilation or wide blur
  // that bridges 1-game-px gaps between neighboring vertical drips along the grass lip).
  // Also compute local feature thickness (max sdfRaw in a small neighborhood) so thick splat
  // bodies keep the Original's exact area while thin 1-game-px hanging drips stay sharp and
  // narrow (compensating for mipmap alpha spread at game scale).
  const sdfRaw = signedDistance(mask, W, H);
  const sdfBlurred = gaussianBlur(sdfRaw, W, H, 0.55);
  const localThick = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let mx = -10;
      const y0 = Math.max(0, y - 3);
      const y1 = Math.min(H - 1, y + 3);
      const x0 = Math.max(0, x - 3);
      const x1 = Math.min(W - 1, x + 3);
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * W;
        for (let xx = x0; xx <= x1; xx++) {
          const v = sdfRaw[row + xx]!;
          if (v > mx) mx = v;
        }
      }
      localThick[y * W + x] = mx;
    }
  }
  const sdfSmooth = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const raw = sdfRaw[i]!;
    // Thick/medium body (localThick >= 3.0) keeps exact Original footprint (offset +0.05);
    // thin 1-game-px drips (localThick <= 1.8) trim by -0.75 so trilinear mipmapping
    // doesn't double their width on the grass lip.
    const thinT = 1 - smoothstep(1.8, 3.0, localThick[i]!);
    const offset = lerp(0.05, -0.75, thinT);
    const val = sdfBlurred[i]! + offset;
    sdfSmooth[i] = raw < -0.25 ? Math.min(val, raw) : val;
  }

  // Build 3D liquid dome height field from interior distance
  const height = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const d = sdfSmooth[i]!;
    if (d <= 0) continue;
    // Crisp rounded liquid meniscus edge, glossy rounded crown
    const t = clamp(d / 4.5, 0, 1);
    height[i] = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  }
  const hSmooth = gaussianBlur(height, W, H, 0.75);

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

  // Palette sampled from 03-objects/mud.webp (deep glossy black body with tight wet glints,
  // 90th-percentile luminance ~64, median ~46):
  const colBase: [number, number, number] = [22, 16, 9];
  const colBody: [number, number, number] = [50, 48, 41];
  const colSheen: [number, number, number] = [68, 65, 56];
  const colSpec: [number, number, number] = [170, 166, 156];

  const out = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const d = sdfSmooth[idx]!;
      const alpha = smoothstep(-0.2, 0.75, d);
      if (alpha <= 0.002) continue;

      const xm = Math.max(0, x - 1);
      const xp = Math.min(W - 1, x + 1);
      const ym = Math.max(0, y - 1);
      const yp = Math.min(H - 1, y + 1);
      const gx = (hSmooth[y * W + xp]! - hSmooth[y * W + xm]!) * 4.2;
      const gy = (hSmooth[yp * W + x]! - hSmooth[ym * W + x]!) * 4.2;
      const invLen = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const nx = -gx * invLen;
      const ny = -gy * invLen;
      const nz = invLen;

      const ndotl = clamp(nx * lx + ny * ly + nz * lz, 0, 1);
      const ndoth = clamp(nx * hx + ny * hy + nz * hz, 0, 1);

      // Deep glossy charcoal-black body with restrained diffuse lift
      let r = lerp(colBase[0], colBody[0], smoothstep(0.08, 0.62, ndotl));
      let g = lerp(colBase[1], colBody[1], smoothstep(0.08, 0.62, ndotl));
      let b = lerp(colBase[2], colBody[2], smoothstep(0.08, 0.62, ndotl));

      const sheen = smoothstep(0.65, 0.96, ndotl) * 0.32;
      r = lerp(r, colSheen[0], sheen);
      g = lerp(g, colSheen[1], sheen);
      b = lerp(b, colSheen[2], sheen);

      // Tight wet specular ridge highlight matching mud.webp (no broad grey bevel wash)
      const specTight = Math.pow(ndoth, 46) * 0.72;
      const specMicro = Math.pow(ndoth, 16) * 0.08;
      const spec = clamp(specTight + specMicro, 0, 0.78);
      r = lerp(r, colSpec[0], spec);
      g = lerp(g, colSpec[1], spec);
      b = lerp(b, colSpec[2], spec);

      // Darken underside meniscus for thick liquid depth
      const edgeRim = 1 - smoothstep(0.3, 2.2, d);
      if (nx * lx + ny * ly < -0.1) {
        r = lerp(r, colBase[0], edgeRim * 0.65);
        g = lerp(g, colBase[1], edgeRim * 0.65);
        b = lerp(b, colBase[2], edgeRim * 0.65);
      }

      const oi = idx * 4;
      out.data[oi] = Math.round(clamp(r, 12, 180));
      out.data[oi + 1] = Math.round(clamp(g, 10, 176));
      out.data[oi + 2] = Math.round(clamp(b, 5, 168));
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
