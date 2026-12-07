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
// Chunky overlapping lobes (6-14 active in full puffs) with varied z-depths so
// foreground lobes overlap midground/background lobes cleanly, producing sculpted
// creases without tiny perimeter bubbles (DESIGN.md: "Few big forms").
const CANONICAL_LOBES: readonly SmokeLobe[] = [
  // Foreground hero lobes (central cluster for frames 0..2)
  { x: 204, y: 202, z: 40, r: 60 },
  { x: 152, y: 234, z: 36, r: 54 },
  { x: 252, y: 222, z: 38, r: 56 },
  { x: 168, y: 150, z: 32, r: 52 },
  { x: 238, y: 148, z: 34, r: 52 },
  // Midground ring lobes (frame 2 body & frames 3..5 expanding ring)
  { x: 198, y: 108, z: 24, r: 50 },
  { x: 118, y: 186, z: 22, r: 48 },
  { x: 286, y: 186, z: 26, r: 48 },
  { x: 132, y: 274, z: 26, r: 48 },
  { x: 274, y: 274, z: 24, r: 50 },
  { x: 204, y: 294, z: 28, r: 50 },
  { x: 144, y: 120, z: 18, r: 42 },
  { x: 262, y: 118, z: 20, r: 42 },
  // Outer ring & crown lobes
  { x: 196, y: 78, z: 14, r: 38 },
  { x: 96, y: 228, z: 16, r: 38 },
  { x: 306, y: 228, z: 16, r: 40 },
  { x: 102, y: 148, z: 12, r: 36 },
  { x: 298, y: 148, z: 14, r: 36 },
  { x: 164, y: 312, z: 16, r: 38 },
  { x: 246, y: 312, z: 14, r: 38 },
  // Corner/outer puffs for frames 3..6
  { x: 108, y: 98, z: 16, r: 34 },
  { x: 294, y: 98, z: 16, r: 34 },
  { x: 104, y: 306, z: 14, r: 34 },
  { x: 298, y: 306, z: 16, r: 34 },
];

// Deterministic smooth spatial hash for consistent z-depth on satellite lobes
function spatialZ(x: number, y: number): number {
  const s = Math.sin(x * 0.043 + y * 0.071) * 43758.5453;
  const f = s - Math.floor(s);
  return 10 + f * 24;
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
      const r = clamp(Math.min(cl.r * frameScale, d + 10.0), 16, 62);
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
        const r = clamp(peakD + 5.5, 11, 36);
        const l: SmokeLobe = { x: peakX, y: peakY, z: spatialZ(peakX, peakY), r };
        lobes.push(l);
        stampCoverage(l);
      }
    }
  }

  // Fill only genuinely uncovered chunky interior regions (high enough threshold to prevent tiny
  // perimeter pimple beads, low enough to close thin ring arches like s_smoke/3).
  const minBigPeak = frameIdx <= 1 ? 6.5 : 7.0;
  for (let iter = 0; iter < 22; iter++) {
    let bestD = minBigPeak;
    let bestX = -1;
    let bestY = -1;
    for (let y = 4; y < H - 4; y += 2) {
      const row = y * W;
      for (let x = 4; x < W - 4; x += 2) {
        const d = sdf[row + x]!;
        if (d > bestD && cov[row + x]! < -2.0) {
          bestD = d;
          bestX = x;
          bestY = y;
        }
      }
    }
    if (bestX < 0) break;
    const r = clamp(bestD + 7.5, 17, 46);
    const l: SmokeLobe = { x: bestX, y: bestY, z: spatialZ(bestX, bestY), r };
    lobes.push(l);
    stampCoverage(l);
  }

  // Sun up and to the right (DESIGN.md) with balanced front z-component so lobes read
  // sculpted and lit both unrotated and when rotated in-game (engine.ts random angle 0..359).
  const lx0 = 0.56;
  const ly0 = -0.64;
  const lz0 = 0.52;
  const lLen = Math.hypot(lx0, ly0, lz0);
  const lx = lx0 / lLen;
  const ly = ly0 / lLen;
  const lz = lz0 / lLen;

  // Palette sampled from concept-art/renders/03-objects/smoke.webp and scene-crate-burst.webp:
  // Deep crevice shadow:     #8296a2 (130, 150, 162)
  // Lower-left lobe shadow:  #98abb4 (152, 171, 180)
  // Soft transition grey:    #cdd4d4 (205, 212, 212)
  // Warm lit cotton body:    #f2f1e6 (242, 241, 230)
  // Peak sunlit highlight:   #fffffc (255, 255, 252)
  const colDeep: [number, number, number] = [130, 150, 162]; // #8296a2
  const colShade: [number, number, number] = [152, 171, 180]; // #98abb4
  const colMid: [number, number, number] = [206, 213, 213]; // #ced5d5
  const colLit: [number, number, number] = [244, 243, 233]; // #f4f3e9
  const colPeak: [number, number, number] = [255, 255, 252]; // #fffffc

  // Smoke puffs are opaque (like smoke.webp and scene-crate-burst.webp); only the very last
  // tiny dissipating wisps gently fade out.
  let frameAlpha = 1.0;
  if (bordered && frameIdx >= 15) {
    frameAlpha = lerp(0.92, 0.65, (frameIdx - 15) / Math.max(1, totalFrames - 16));
  } else if (!bordered && frameIdx >= 11) {
    frameAlpha = lerp(0.92, 0.68, (frameIdx - 11) / Math.max(1, totalFrames - 12));
  }

  const shadeLobe = (idx: number, x: number, y: number): [number, number, number] => {
    const l = lobes[idx]!;
    const dx = x - l.x;
    const dy = y - l.y;
    const r2 = l.r * l.r;
    const d2 = dx * dx + dy * dy;
    const dz = Math.sqrt(Math.max(r2 * 0.04, r2 - d2));
    const invR = 1 / Math.sqrt(d2 + dz * dz);
    const nx = dx * invR;
    const ny = dy * invR;
    const nz = dz * invR;
    const pz = l.z + dz;

    // 1) Wrap-diffuse upper-right sunlight so sunlit lobe edges stay bright warm cotton
    //    (never a dark halo around the sunlit side) while lower-left sides drop to #98abb4.
    const ndotl = nx * lx + ny * ly + nz * lz;
    const sunTerm = clamp((ndotl + 0.55) / 1.45, 0, 1);

    // 2) Gentle rotation-invariant cotton lift (keeps rotated puffs coherent without darkening rims)
    const dome = 0.55 + 0.45 * Math.pow(clamp(nz, 0, 1), 0.42);

    // 3) Inter-lobe crease Ambient Occlusion + soft lobe-on-lobe sun shadow
    let ao = 1.0;
    let castShadow = 1.0;
    for (let j = 0; j < lobes.length; j++) {
      if (j === idx) continue;
      const o = lobes[j]!;
      const vx = o.x - x;
      const vy = o.y - y;
      const vz = o.z - pz;
      const dist2 = vx * vx + vy * vy + vz * vz;
      const maxRange = o.r * 2.2;
      if (dist2 > maxRange * maxRange) continue;
      const dist = Math.sqrt(dist2);
      const gap = dist - o.r;

      // Crease AO: sculpted cool grey valleys where lobes tuck behind/beside one another
      if (gap < o.r * 0.68) {
        const prox = smoothstep(o.r * 0.68, -2.5, gap);
        const facing = clamp((vx * nx + vy * ny + vz * nz) / Math.max(dist, 1e-4), -0.1, 1.0);
        const occ = prox * (0.38 + 0.62 * clamp(facing, 0, 1)) * 0.72;
        ao *= 1 - occ;
      }

      // Soft cast shadow from neighboring lobes toward the sun
      const t = vx * lx + vy * ly + vz * lz;
      if (t > 0) {
        const perp = Math.sqrt(Math.max(0, dist2 - t * t));
        if (perp < o.r * 1.15) {
          const s = smoothstep(o.r * 1.15, o.r * 0.35, perp) * smoothstep(0, o.r * 0.35, t);
          castShadow *= 1 - s * 0.42;
        }
      }
    }
    ao = clamp(ao, 0.22, 1.0);
    castShadow = clamp(castShadow, 0.48, 1.0);

    // Blend 60% directional upper-right sun + 40% rotation-invariant lift, sculpted by crease AO
    // and cast shadows -> warm cotton body (median ~220-226), lower-left shade ~#98abb4, peak #fffffc.
    const raw = (sunTerm * 0.6 + dome * 0.4) * (0.24 + 0.76 * ao) * castShadow;
    const light = clamp((raw - 0.16) / 0.76, 0, 1);

    let r: number, g: number, b: number;
    if (light < 0.24) {
      const t = smoothstep(0.0, 0.24, light);
      r = lerp(colDeep[0], colShade[0], t);
      g = lerp(colDeep[1], colShade[1], t);
      b = lerp(colDeep[2], colShade[2], t);
    } else if (light < 0.5) {
      const t = smoothstep(0.24, 0.5, light);
      r = lerp(colShade[0], colMid[0], t);
      g = lerp(colShade[1], colMid[1], t);
      b = lerp(colShade[2], colMid[2], t);
    } else if (light < 0.82) {
      const t = smoothstep(0.5, 0.82, light);
      r = lerp(colMid[0], colLit[0], t);
      g = lerp(colMid[1], colLit[1], t);
      b = lerp(colMid[2], colLit[2], t);
    } else {
      const t = smoothstep(0.82, 1.0, light);
      r = lerp(colLit[0], colPeak[0], t);
      g = lerp(colLit[1], colPeak[1], t);
      b = lerp(colLit[2], colPeak[2], t);
    }
    return [r, g, b];
  };

  const out = new PNG({ width: W, height: H });
  const aaPad = 1.2;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let maxD = -1e6;
      let bestIdx = -1;
      let bestZ = -1e9;
      let secondIdx = -1;
      let secondZ = -1e9;

      for (let i = 0; i < lobes.length; i++) {
        const l = lobes[i]!;
        const dx = x - l.x;
        const dy = y - l.y;
        const limit = l.r + aaPad;
        const d2 = dx * dx + dy * dy;
        if (d2 > limit * limit) continue;
        const dist = Math.sqrt(d2);
        const edgeD = l.r - dist;
        if (edgeD > maxD) maxD = edgeD;
        const dz = d2 < l.r * l.r ? Math.sqrt(l.r * l.r - d2) : -Math.sqrt(d2 - l.r * l.r) * 0.25;
        const z = l.z + dz;
        if (z > bestZ) {
          secondZ = bestZ;
          secondIdx = bestIdx;
          bestZ = z;
          bestIdx = i;
        } else if (z > secondZ) {
          secondZ = z;
          secondIdx = i;
        }
      }

      if (bestIdx < 0) continue;
      // Crisp, opaque outer edge (1.5px AA at 4x = ~0.38 game px)
      const alpha = smoothstep(-0.75, 0.75, maxD) * frameAlpha;
      if (alpha <= 0.002) continue;

      let [r, g, b] = shadeLobe(bestIdx, x, y);
      // Soft 2.5px anti-aliasing along lobe-to-lobe intersection creases
      if (secondIdx >= 0 && bestZ - secondZ < 2.5) {
        const [r2, g2, b2] = shadeLobe(secondIdx, x, y);
        const w2 = (1 - (bestZ - secondZ) / 2.5) * 0.45;
        r = lerp(r, r2, w2);
        g = lerp(g, g2, w2);
        b = lerp(b, b2, w2);
      }

      const oi = (y * W + x) * 4;
      out.data[oi] = Math.round(clamp(r, 0, 255));
      out.data[oi + 1] = Math.round(clamp(g, 0, 255));
      out.data[oi + 2] = Math.round(clamp(b, 0, 252));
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

  // Keep the Original's narrow drips and separate droplets intact (no heavy dilation or wide
  // blur that merges neighboring streaks into thick bands). A tight sigma=1.0 blur rounds
  // pixel staircases into smooth liquid beads while preserving the Original's footprint.
  const sdfRaw = signedDistance(mask, W, H);
  const sdfAdjusted = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    sdfAdjusted[i] = sdfRaw[i]! + 0.1;
  }
  const sdfSmooth = gaussianBlur(sdfAdjusted, W, H, 1.15);

  // Build 3D liquid dome height field from interior distance
  const height = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const d = sdfSmooth[i]!;
    if (d <= 0) continue;
    // Crisp rounded liquid meniscus edge, glossy rounded crown
    const t = clamp(d / 5.5, 0, 1);
    height[i] = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  }
  const hSmooth = gaussianBlur(height, W, H, 0.9);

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
      const alpha = smoothstep(-0.65, 0.75, d);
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
