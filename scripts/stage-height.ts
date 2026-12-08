// Generate the windmill wheel's height map (stage/art/wheel-height.webp) with the image model,
// registered pixel-for-pixel onto public/assets/stage/wheel.webp at 2x (1020 x 1044 px).
//
//   bun run stage:height [--force]
//
// Builds a square 2K reference card from public/assets/stage/wheel.webp on a flat black backdrop,
// calls the image model (skipping when the raw output is already cached in .cache/stage/ unless
// --force is passed), registers the raw output back onto the wheel's 2x alpha mask by searching
// scale and x/y offset, fills thin interior gaps from neighbours, multiplies by the wheel's
// alpha, and writes stage/art/wheel-height.webp (lossless grayscale WebP) and
// stage/art/wheel-height.prompt.txt. Needs the Vercel `ai` CLI on PATH, AI_GATEWAY_API_KEY in
// the environment, and ImageMagick (`magick`).
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MODEL } from '../stage/jobs';

const root = resolve(import.meta.dir, '..');
const artDir = `${root}/stage/art`;
const cacheDir = `${root}/.cache/stage`;
const args = process.argv.slice(2);
const force = args.includes('--force');

const WHEEL_REL = 'public/assets/stage/wheel.webp';
const WHEEL_PATH = `${root}/${WHEEL_REL}`;
const OUT_WEBP = `${artDir}/wheel-height.webp`;
const OUT_PROMPT = `${artDir}/wheel-height.prompt.txt`;
const CARD_PATH = `${cacheDir}/card-wheel-height.png`;
const RAW_PATH = `${cacheDir}/wheel-height.raw.png`;
const WHEEL_2X_PATH = `${cacheDir}/wheel-2x.png`;
const OUT_PNG = `${cacheDir}/wheel-height.final.png`;
const OPTIONS_PATH = `${cacheDir}/provider-options-height.json`;

/** Output resolution multiplier relative to public/assets/stage/wheel.webp (510 x 522 -> 1020 x 1044). */
const OUT_SCALE = 2;
/** Square 2K reference card framing: upscale wheel 3.5x and center it with clean black margins. */
const CARD_SIZE = 2048;
const CARD_SCALE = 3.5;

const HEIGHT_MODEL = MODEL; // google/gemini-nano-banana-2.1

const PROMPT = `Transform Image 1 (a painted windmill wheel on pure black) into a smooth grayscale 3D height map (orthographic Z-depth / displacement map) where brightness equals surface height toward the camera: pure white (#ffffff) = closest/highest, pure black (#000000) = background.

KEEP THE EXACT SILHOUETTE AND LAYOUT of Image 1 (same position, scale, rotation, spar outlines, ragged sail notches, all four patches, stitches, and rope loops), while COMPLETELY REPLACING all interior colours and lighting with smooth, unlit, symmetrical height gradients.

NO DIRECTIONAL LIGHTING:
- Pure monochrome grayscale (R = G = B).
- Completely remove the upper-right sunlight, highlights, shadows, and shading from Image 1. There is NO light source, NO lit side, NO shade side.
- Every beam's two long edges MUST have identical brightness. The center hub MUST be radially symmetrical.

VISUAL HEIGHT GRADIENTS FOR EACH PART:
1. Central round wooden hub: HIGHEST part — a smooth radially symmetrical white dome, near pure white (#f5f5f5) at the exact center of the circle, smoothly curving darker in all directions to ~#999999 at the circular edge.
2. Four wooden spars: HIGH rounded beams with a strong cylindrical / half-round cross-section! Visually, every wooden spar MUST have a bright light-grey spine (#cccccc to #d8d8d8) running straight down its middle centerline from hub to tip, smoothly curving darker symmetrically toward BOTH of its long edges (#6e6e6e to #808080 along both long edges). Do NOT draw flat planks; the middle centerline of every spar MUST be visibly much brighter than its two long edges. Keep wood grain grooves only as subtle slightly darker soft lines carved into this rounded ridge.
3. Rope loops tying sails to spars: crisp small raised rounded ridges (#d8d8d8 to #e8e8e8 at each loop's crest) crossing cleanly from spar to sail.
4. Four cloth sails: CLEARLY LOWER than the wooden spars (darker mid-grey, ~#555555 to #737373, about 35% to 45% grey). Each sail MUST billow gently like soft wind-filled fabric — NOT flat! Paint a broad, smooth, soft pillowy swell in each sail: brightest (~44% grey, #707070) across the gentle middle swell of the cloth, smoothly shading down to darker grey (~32% grey, #525252) toward the sail's edges and spar side.
5. Sewn patches on ALL FOUR sails (upper-left, upper-right, lower-right, lower-left): each rectangular patch is raised cleanly a step above the billowing cloth beneath it (~#828282 to #928282, ~52% to 57% grey) with a clean crisp border edge. Every small stitch around each patch is a tiny raised ridge slightly brighter than the patch (~#a8a8a8).

BACKGROUND & SMOOTHNESS:
- Everything outside the wheel silhouette is completely flat pure black (#000000) with zero halo, zero glow, and zero shadow.
- Silky-smooth 3D displacement gradients only: zero noise, zero film grain, zero stippling, no fine texture smaller than ~3 pixels.`;

await mkdir(artDir, { recursive: true });
await mkdir(cacheDir, { recursive: true });
await Bun.write(OPTIONS_PATH, JSON.stringify({ google: { imageConfig: { imageSize: '2K' } } }));

// 1. Inspect wheel source dimensions and build the 2x wheel reference PNG + 2K reference card.
const [srcW, srcH] = (await Bun.$`magick identify -format %w,%h ${WHEEL_PATH}`.text())
  .trim()
  .split(',')
  .map(Number) as [number, number];

const targetW = srcW * OUT_SCALE;
const targetH = srcH * OUT_SCALE;
const cardWheelW = Math.round(srcW * CARD_SCALE);
const cardWheelH = Math.round(srcH * CARD_SCALE);
const cardX = Math.round((CARD_SIZE - cardWheelW) / 2);
const cardY = Math.round((CARD_SIZE - cardWheelH) / 2);

// Upscale wheel.webp 2x with bilinear (Triangle) to match GPU texture filtering without alpha ringing.
await Bun.$`magick ${WHEEL_PATH} -filter Triangle -resize ${targetW}x${targetH}! ${WHEEL_2X_PATH}`.quiet();
const wheel2x = PNG.sync.read(Buffer.from(await Bun.file(WHEEL_2X_PATH).arrayBuffer()));

// Build square 2K reference card: wheel upscaled 3.5x composited onto flat pure black (#000000).
{
  const made = Bun.spawnSync([
    'magick',
    '-size',
    `${CARD_SIZE}x${CARD_SIZE}`,
    'xc:#000000',
    '(',
    WHEEL_PATH,
    '-filter',
    'Catrom',
    '-resize',
    `${cardWheelW}x${cardWheelH}!`,
    ')',
    '-gravity',
    'NorthWest',
    '-geometry',
    `+${cardX}+${cardY}`,
    '-composite',
    '-alpha',
    'off',
    CARD_PATH,
  ]);
  if (made.exitCode !== 0) throw new Error(`magick card failed: ${made.stderr.toString()}`);
}

// 2. Call the image model (skip if raw output is already cached unless --force).
if (force || !(await Bun.file(RAW_PATH).exists())) {
  console.log(`generating raw height map with ${HEIGHT_MODEL} (1:1, 2K)...`);
  const p = Bun.spawn(
    [
      'ai',
      'image',
      PROMPT,
      '-i',
      CARD_PATH,
      '-m',
      HEIGHT_MODEL,
      '--aspect-ratio',
      '1:1',
      '--provider-options',
      OPTIONS_PATH,
      '-o',
      RAW_PATH,
      '--api',
      'generateText',
      '--no-preview',
      '--timeout',
      '200',
      '--max-retries',
      '0',
    ],
    { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  );
  const [code, stdout, stderr] = await Promise.all([
    p.exited,
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  const combined = `${stdout}\n${stderr}`;
  if (combined.includes('AI Gateway requires a positive credit balance')) {
    throw new Error('AI Gateway requires a positive credit balance (provider key missing or unconfigured).');
  }
  if (code !== 0 || !(await Bun.file(RAW_PATH).exists())) {
    const msg = combined
      .split('\n')
      .filter((l) => !/Warning|trace-warnings/.test(l))
      .join(' ')
      .slice(0, 500);
    throw new Error(`ai image failed (exit ${code}): ${msg}`);
  }
  console.log(`saved raw model output to ${RAW_PATH}`);
} else {
  console.log(`using cached raw model output: ${RAW_PATH}`);
}

// 3. Decode raw model output and compute grayscale luminance + backdrop floor.
const rawDecodedPath = `${cacheDir}/wheel-height.raw.decoded.png`;
await Bun.$`magick ${RAW_PATH} PNG32:${rawDecodedPath}`.quiet();
const rawPng = PNG.sync.read(Buffer.from(await Bun.file(rawDecodedPath).arrayBuffer()));
const rawW = rawPng.width;
const rawH = rawPng.height;
const rawLum = new Float32Array(rawW * rawH);
for (let i = 0; i < rawW * rawH; i++) {
  const j = i * 4;
  rawLum[i] = 0.299 * rawPng.data[j]! + 0.587 * rawPng.data[j + 1]! + 0.114 * rawPng.data[j + 2]!;
}

// Estimate backdrop brightness from the four 24x24 corners of the raw image.
const cornerSamples: number[] = [];
const C = 24;
for (const cy0 of [0, rawH - C]) {
  for (const cx0 of [0, rawW - C]) {
    for (let y = cy0; y < cy0 + C; y++) {
      for (let x = cx0; x < cx0 + C; x++) {
        cornerSamples.push(rawLum[y * rawW + x]!);
      }
    }
  }
}
cornerSamples.sort((a, b) => a - b);
const bgLum = cornerSamples[Math.floor(cornerSamples.length / 2)]!;
const maskThresh = Math.max(20.4, bgLum + 16);

// Target alpha mask at 2x (1020 x 1044).
const wheelAlpha = new Uint8Array(targetW * targetH);
const wheelMask = new Uint8Array(targetW * targetH);
for (let i = 0; i < targetW * targetH; i++) {
  const a = wheel2x.data[i * 4 + 3]!;
  wheelAlpha[i] = a;
  wheelMask[i] = a >= 128 ? 1 : 0;
}

// 4. Undo card framing and search (scale, dx, dy) to maximize silhouette IoU.
const targetCx = targetW / 2;
const targetCy = targetH / 2;
const rawScaleX = rawW / CARD_SIZE;
const rawScaleY = rawH / CARD_SIZE;
const nomRawCx = (cardX + cardWheelW / 2) * rawScaleX;
const nomRawCy = (cardY + cardWheelH / 2) * rawScaleY;
const nomStepX = (cardWheelW / targetW) * rawScaleX;
const nomStepY = (cardWheelH / targetH) * rawScaleY;

function evalIoU(scale: number, dx: number, dy: number, stride: number): number {
  const stepX = nomStepX * scale;
  const stepY = nomStepY * scale;
  let inter = 0;
  let uni = 0;
  for (let y = 0; y < targetH; y += stride) {
    const ry = Math.round(nomRawCy + (y - targetCy + dy) * stepY);
    const yValid = ry >= 0 && ry < rawH;
    const rawRow = ry * rawW;
    const tRow = y * targetW;
    for (let x = 0; x < targetW; x += stride) {
      const m = wheelMask[tRow + x]!;
      let h = 0;
      if (yValid) {
        const rx = Math.round(nomRawCx + (x - targetCx + dx) * stepX);
        if (rx >= 0 && rx < rawW && rawLum[rawRow + rx]! > maskThresh) h = 1;
      }
      if (m | h) {
        uni++;
        if (m & h) inter++;
      }
    }
  }
  return uni > 0 ? inter / uni : 0;
}

interface Placement {
  scale: number;
  dx: number;
  dy: number;
  iou: number;
}

function searchStage(
  center: Placement,
  sRange: number,
  sStep: number,
  dRange: number,
  dStep: number,
  stride: number,
): Placement {
  let best: Placement = { ...center, iou: evalIoU(center.scale, center.dx, center.dy, stride) };
  const sSteps = Math.round(sRange / sStep);
  const dSteps = Math.round(dRange / dStep);
  for (let is = -sSteps; is <= sSteps; is++) {
    const s = center.scale + is * sStep;
    for (let idy = -dSteps; idy <= dSteps; idy++) {
      const dy = center.dy + idy * dStep;
      for (let idx = -dSteps; idx <= dSteps; idx++) {
        const dx = center.dx + idx * dStep;
        const iou = evalIoU(s, dx, dy, stride);
        if (iou > best.iou) best = { scale: s, dx, dy, iou };
      }
    }
  }
  return best;
}

const nominalIoU = evalIoU(1, 0, 0, 1);
let best: Placement = { scale: 1, dx: 0, dy: 0, iou: nominalIoU };
best = searchStage(best, 0.12, 0.01, 40, 4, 8);
best = searchStage(best, 0.016, 0.002, 6, 1, 4);
best = searchStage(best, 0.004, 0.0005, 1.5, 0.5, 2);
best = searchStage(best, 0.001, 0.00025, 0.75, 0.25, 1);

// 5. Resample registered height map onto 1020 x 1044 with 2x2 supersampled bilinear filtering.
function sampleBilinear(rx: number, ry: number): number {
  const x0 = Math.floor(rx);
  const y0 = Math.floor(ry);
  const fx = rx - x0;
  const fy = ry - y0;
  const clampX = (x: number) => (x < 0 ? 0 : x >= rawW ? rawW - 1 : x);
  const clampY = (y: number) => (y < 0 ? 0 : y >= rawH ? rawH - 1 : y);
  const xA = clampX(x0);
  const xB = clampX(x0 + 1);
  const yA = clampY(y0);
  const yB = clampY(y0 + 1);
  const v00 = rawLum[yA * rawW + xA]!;
  const v10 = rawLum[yA * rawW + xB]!;
  const v01 = rawLum[yB * rawW + xA]!;
  const v11 = rawLum[yB * rawW + xB]!;
  return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
}

const registered = new Float32Array(targetW * targetH);
const stepX = nomStepX * best.scale;
const stepY = nomStepY * best.scale;
const bgScale = bgLum > 0.5 ? 255 / (255 - bgLum) : 1;

for (let y = 0; y < targetH; y++) {
  for (let x = 0; x < targetW; x++) {
    let sum = 0;
    for (const oy of [-0.25, 0.25]) {
      const ry = nomRawCy + (y + oy - targetCy + best.dy) * stepY;
      for (const ox of [-0.25, 0.25]) {
        const rx = nomRawCx + (x + ox - targetCx + best.dx) * stepX;
        sum += sampleBilinear(rx, ry);
      }
    }
    const v = Math.max(0, Math.min(255, (sum * 0.25 - bgLum) * bgScale));
    registered[y * targetW + x] = v;
  }
}

// Compute pre-fill IoU (raw registered height > 8% grey vs wheel alpha >= 0.5).
const IOU_THRESH = 255 * 0.08; // 20.4
function computeMetrics(values: Float32Array | Uint8Array) {
  let inter = 0;
  let uni = 0;
  let insideOnly = 0;
  let outsideOnly = 0;
  for (let i = 0; i < targetW * targetH; i++) {
    const m = wheelMask[i]!;
    const h = values[i]! > IOU_THRESH ? 1 : 0;
    if (m | h) {
      uni++;
      if (m & h) inter++;
      else if (m) insideOnly++;
      else outsideOnly++;
    }
  }
  return { iou: uni > 0 ? inter / uni : 0, inter, uni, insideOnly, outsideOnly };
}

const rawMetrics = computeMetrics(registered);

// 6. Fill thin gaps inside the silhouette (dark pixels inside wheel alpha > 0 that the model left
//    black) from valid opaque neighbours. Keep pixels that already have valid height untouched.
const GAP_THRESH = 21;
const MAX_FILL_PASSES = 12;
const filled = new Float32Array(registered);
const valid = new Uint8Array(targetW * targetH);
for (let i = 0; i < targetW * targetH; i++) {
  if (wheelAlpha[i]! > 0 && filled[i]! >= GAP_THRESH) valid[i] = 1;
}

let opaqueGapFilled = 0;
let fringeGapFilled = 0;
const offsets = [
  [-1, 0, 1],
  [1, 0, 1],
  [0, -1, 1],
  [0, 1, 1],
  [-1, -1, 0.7071],
  [1, -1, 0.7071],
  [-1, 1, 0.7071],
  [1, 1, 0.7071],
] as const;

for (let pass = 0; pass < MAX_FILL_PASSES; pass++) {
  const nextVal = new Float32Array(filled);
  const nextValid = new Uint8Array(valid);
  let passFilled = 0;
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const idx = y * targetW + x;
      const a = wheelAlpha[idx]!;
      if (a === 0 || valid[idx]!) continue;
      let wSum = 0;
      let vSum = 0;
      for (const [ox, oy, w] of offsets) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || nx >= targetW || ny < 0 || ny >= targetH) continue;
        const ni = ny * targetW + nx;
        if (valid[ni]!) {
          wSum += w;
          vSum += filled[ni]! * w;
        }
      }
      if (wSum > 0) {
        nextVal[idx] = vSum / wSum;
        nextValid[idx] = 1;
        passFilled++;
        if (a >= 128) opaqueGapFilled++;
        else fringeGapFilled++;
      }
    }
  }
  filled.set(nextVal);
  valid.set(nextValid);
  if (passFilled === 0) break;
}

// 7. Gentle edge-preserving bilateral denoise inside the silhouette (smooths 1-3 px diffusion
//    speckle on hub/sails/spars while keeping patch steps, stitches, ropes and grain crisp).
const BILATERAL_SIGMA_S = 1.8;
const BILATERAL_SIGMA_R = 8.0;
const BILATERAL_RADIUS = 4;
const denoised = new Float32Array(targetW * targetH);
{
  const inv2S2 = 1 / (2 * BILATERAL_SIGMA_S * BILATERAL_SIGMA_S);
  const inv2R2 = 1 / (2 * BILATERAL_SIGMA_R * BILATERAL_SIGMA_R);
  const kSize = BILATERAL_RADIUS * 2 + 1;
  const spatial = new Float32Array(kSize * kSize);
  for (let dy = -BILATERAL_RADIUS; dy <= BILATERAL_RADIUS; dy++) {
    for (let dx = -BILATERAL_RADIUS; dx <= BILATERAL_RADIUS; dx++) {
      spatial[(dy + BILATERAL_RADIUS) * kSize + (dx + BILATERAL_RADIUS)] = Math.exp(
        -(dx * dx + dy * dy) * inv2S2,
      );
    }
  }
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const idx = y * targetW + x;
      if (wheelAlpha[idx]! === 0) continue;
      const v0 = filled[idx]!;
      let wSum = 0;
      let vSum = 0;
      for (let dy = -BILATERAL_RADIUS; dy <= BILATERAL_RADIUS; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= targetH) continue;
        const sRow = (dy + BILATERAL_RADIUS) * kSize;
        const nRow = ny * targetW;
        for (let dx = -BILATERAL_RADIUS; dx <= BILATERAL_RADIUS; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= targetW) continue;
          const ni = nRow + nx;
          if (wheelAlpha[ni]! === 0) continue;
          const vn = filled[ni]!;
          const diff = vn - v0;
          const w = spatial[sRow + (dx + BILATERAL_RADIUS)]! * Math.exp(-(diff * diff) * inv2R2);
          wSum += w;
          vSum += vn * w;
        }
      }
      denoised[idx] = wSum > 0 ? vSum / wSum : v0;
    }
  }
}

// 8. Multiply by wheel's 2x alpha so nothing lies outside the silhouette.
const finalGray = new Uint8Array(targetW * targetH);
const outPng = new PNG({ width: targetW, height: targetH });
for (let i = 0; i < targetW * targetH; i++) {
  const a = wheelAlpha[i]!;
  const g = a === 0 ? 0 : Math.max(0, Math.min(255, Math.round(denoised[i]! * (a / 255))));
  finalGray[i] = g;
  const j = i * 4;
  outPng.data[j] = g;
  outPng.data[j + 1] = g;
  outPng.data[j + 2] = g;
  outPng.data[j + 3] = 255;
}

const finalMetrics = computeMetrics(finalGray);

await Bun.write(OUT_PNG, PNG.sync.write(outPng));
await Bun.$`magick ${OUT_PNG} -colorspace Gray -define webp:lossless=true ${OUT_WEBP}`.quiet();

const registrationNote = [
  `card: ${CARD_SIZE}x${CARD_SIZE} flat #000000 backdrop, wheel upscaled ${CARD_SCALE}x (${cardWheelW}x${cardWheelH}) at +${cardX}+${cardY}`,
  `raw output: ${rawW}x${rawH}, backdrop median lum=${bgLum.toFixed(1)}, mask threshold=${maskThresh.toFixed(1)}`,
  `registration: undo card framing, then coarse-to-fine IoU search -> scale=${best.scale.toFixed(5)}, dx=${best.dx.toFixed(2)} px, dy=${best.dy.toFixed(2)} px (nominal IoU=${nominalIoU.toFixed(4)} -> pre-fill IoU=${rawMetrics.iou.toFixed(4)})`,
  `post-process: 2x2 supersampled bilinear resample to ${targetW}x${targetH}, filled ${opaqueGapFilled} opaque interior gap pixels + ${fringeGapFilled} fringe gap pixels (<= ${MAX_FILL_PASSES} px), edge-preserving bilateral denoise (sigmaS=${BILATERAL_SIGMA_S}, sigmaR=${BILATERAL_SIGMA_R}), multiplied by 2x wheel alpha (Triangle filter), saved lossless grayscale WebP (final IoU=${finalMetrics.iou.toFixed(4)})`,
].join('\n');

await Bun.write(
  OUT_PROMPT,
  `${PROMPT}\n\nref: ${WHEEL_REL}\nmodel: ${HEIGHT_MODEL}, 1:1, 2K\n\n${registrationNote}\n`,
);

console.log(`raw output:   ${rawW}x${rawH} (bg lum ${bgLum.toFixed(1)})`);
console.log(
  `registration: scale=${best.scale.toFixed(5)} dx=${best.dx.toFixed(2)} dy=${best.dy.toFixed(2)} (nominal IoU=${nominalIoU.toFixed(4)})`,
);
console.log(
  `pre-fill IoU: ${rawMetrics.iou.toFixed(4)} (missing=${rawMetrics.insideOnly} px, stray=${rawMetrics.outsideOnly} px)`,
);
console.log(`gap fill:     ${opaqueGapFilled} opaque interior px + ${fringeGapFilled} fringe gap px`);
console.log(`final IoU:    ${finalMetrics.iou.toFixed(4)} (target >= 0.93)`);
console.log(`wrote:        ${OUT_WEBP} (${targetW}x${targetH})`);
