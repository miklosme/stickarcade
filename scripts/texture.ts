// Make a texture for a Blender model: generate it with a Google image model, or take an existing
// picture, then cut it to size and (optionally) make it tile or cut its backdrop to alpha.
//
//   bun run texture <out.png|out.jpg> "<prompt>" [-i ref ...] [options]     # generate
//   bun run texture <out.png|out.jpg> --from <picture> [options]            # only post-process
//
//   -i <picture>        reference image for the model (repeatable)
//   --aspect W:H        aspect ratio asked of the model (default 1:1)
//   --size N            longest side of the result in pixels (default 1024, at most 2048)
//   --seamless x|y|xy   make the result tile along x, y or both (cross-fades the edges)
//   --cutout            turn the flat backdrop into alpha (ask the model for a plain magenta
//                       backdrop); the result must be a .png
//   --crop X,Y,W,H      with --from: take this part of the picture first
//   --model <id>        another Google image model (default google/gemini-nano-banana-2.1)
//   --force             generate again although the result exists
//
// Textures live in blender/textures/<model>/. Write opaque ones as .jpg (they are embedded in the
// GLB, and a JPEG is a fifth of the PNG) and cut-outs as .png. The prompt and the options are saved
// beside the result as <name>.prompt.txt. Only Google models are allowed for textures (MODELS.md).
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const MODEL = 'google/gemini-nano-banana-2.1';
const args = process.argv.slice(2);
const VALUE = new Set(['-i', '--aspect', '--size', '--seamless', '--crop', '--model', '--from']);
const pos: string[] = [];
const refs: string[] = [];
const opt: Record<string, string> = {};
const flags = new Set<string>();
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (a === '-i') refs.push(resolve(args[++i]!));
  else if (VALUE.has(a)) opt[a] = args[++i]!;
  else if (a.startsWith('--')) flags.add(a);
  else pos.push(a);
}
const [outArg, prompt] = pos;
if (!outArg || (!prompt && !opt['--from']))
  throw new Error(
    'usage: bun run texture <out.png|out.jpg> "<prompt>" [-i ref ...] | --from <picture>   (see the file head)',
  );
const out = resolve(outArg);
const jpg = /\.jpe?g$/i.test(out);
if (!jpg && !/\.png$/i.test(out)) throw new Error('the result must be a .png or a .jpg');
const cutoutOn = flags.has('--cutout');
if (cutoutOn && jpg) throw new Error('--cutout needs a .png result (a JPEG has no alpha)');
const model = opt['--model'] ?? MODEL;
if (!model.startsWith('google/'))
  throw new Error(`textures are made with Google image models only, not ${model}`);
const size = Math.min(2048, Number(opt['--size'] ?? 1024));
const seamless = opt['--seamless'] ?? '';
if (!/^(|x|y|xy)$/.test(seamless)) throw new Error('--seamless takes x, y or xy');
await mkdir(dirname(out), { recursive: true });
const base = out.replace(/\.(png|jpe?g)$/i, '');
const raw = `${base}.raw.png`; // the model's untouched output; not checked in

const run = async (cmd: string[]) => {
  const p = Bun.spawn(cmd, { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const [code, err] = await Promise.all([p.exited, new Response(p.stderr).text()]);
  return {
    code,
    err: err
      .split('\n')
      .filter((l) => !/Warning|trace-warnings/.test(l))
      .join(' ')
      .slice(0, 400),
  };
};

// 1. The source picture.
if (opt['--from']) {
  const crop = opt['--crop']?.split(',').map(Number);
  const r = await run([
    'magick',
    resolve(opt['--from']),
    ...(crop ? ['-crop', `${crop[2]}x${crop[3]}+${crop[0]}+${crop[1]}`, '+repage'] : []),
    raw,
  ]);
  if (r.code !== 0) throw new Error(`magick failed: ${r.err}`);
} else if (flags.has('--force') || !(await Bun.file(raw).exists())) {
  let ok = false;
  for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
    // `ai` is the Vercel AI CLI (bunx ai-cli); it reads AI_GATEWAY_API_KEY, which Bun loads from .env
    const r = await run([
      'bunx',
      'ai-cli',
      'image',
      prompt!,
      ...refs.flatMap((f) => ['-i', f]),
      '-m',
      model,
      '--aspect-ratio',
      opt['--aspect'] ?? '1:1',
      '-o',
      raw,
      '--api',
      'generateText',
      '--no-preview',
      '--timeout',
      '170',
      '--max-retries',
      '0',
    ]);
    ok = r.code === 0 && (await Bun.file(raw).exists());
    if (!ok) console.error(`retry (${attempt}): ${r.err}`);
  }
  if (!ok) throw new Error('the image model gave no picture');
}
await Bun.write(
  `${base}.prompt.txt`,
  [
    opt['--from']
      ? `from: ${opt['--from']}${opt['--crop'] ? ` crop ${opt['--crop']}` : ''}`
      : `model: ${model}\n\n${prompt}`,
    refs.length ? `\nrefs: ${refs.join(', ')}` : '',
    `\noptions: size ${size}${seamless ? `, seamless ${seamless}` : ''}${cutoutOn ? ', cutout' : ''}`,
    '',
  ].join('\n'),
);

// 2. To size, as RGBA pixels.
const sized = `${base}.sized.png`;
{
  const r = await run(['magick', raw, '-resize', `${size}x${size}>`, '-depth', '8', `PNG32:${sized}`]);
  if (r.code !== 0) throw new Error(`magick failed: ${r.err}`);
}
const img = PNG.sync.read(Buffer.from(await Bun.file(sized).arrayBuffer()));
await Bun.file(sized).delete();
const { width: W, height: H } = img;
let px = new Float32Array(img.data); // RGBA, 0..255

// 3. Backdrop to alpha: everything like the border colour that is connected to the border.
if (cutoutOn) {
  const at = (x: number, y: number) => (y * W + x) * 4;
  // the backdrop colour: the median of the border pixels
  const border: number[][] = [[], [], []];
  for (let x = 0; x < W; x++)
    for (const y of [0, H - 1]) for (let c = 0; c < 3; c++) border[c]!.push(px[at(x, y) + c]!);
  for (let y = 0; y < H; y++)
    for (const x of [0, W - 1]) for (let c = 0; c < 3; c++) border[c]!.push(px[at(x, y) + c]!);
  const bg = border.map((v) => v.sort((a, b) => a - b)[v.length >> 1]!);
  const dist = (i: number) => Math.hypot(px[i]! - bg[0]!, px[i + 1]! - bg[1]!, px[i + 2]! - bg[2]!);
  const NEAR = 60,
    FAR = 110; // colour distance: fully backdrop below NEAR, fully kept above FAR
  const seen = new Uint8Array(W * H);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H || seen[y * W + x]) return;
    if (dist(at(x, y)) >= FAR) return;
    seen[y * W + x] = 1;
    stack.push(x, y);
  };
  for (let x = 0; x < W; x++) (push(x, 0), push(x, H - 1));
  for (let y = 0; y < H; y++) (push(0, y), push(W - 1, y));
  while (stack.length) {
    const y = stack.pop()!,
      x = stack.pop()!;
    (push(x + 1, y), push(x - 1, y), push(x, y + 1), push(x, y - 1));
  }
  for (let i = 0; i < W * H; i++) {
    if (!seen[i]) continue;
    const a = Math.min(1, Math.max(0, (dist(i * 4) - NEAR) / (FAR - NEAR)));
    // take the backdrop's share out of the edge pixel's colour, so no magenta fringe is left
    if (a > 0)
      for (let c = 0; c < 3; c++)
        px[i * 4 + c] = Math.min(255, Math.max(0, (px[i * 4 + c]! - bg[c]! * (1 - a)) / a));
    px[i * 4 + 3] = a * 255;
  }
  // colour under the transparent pixels: the nearest kept colour, so filtering does not pull in the backdrop
  for (let pass = 0; pass < 8; pass++) {
    const next = px.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = at(x, y);
        if (px[i + 3]! !== 0) continue;
        let n = 0;
        const s = [0, 0, 0];
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const j = at(X, Y);
          if (px[j + 3]! > 0 || px[j + 3]! === -1) {
            n++;
            for (let c = 0; c < 3; c++) s[c]! += px[j + c]!;
          }
        }
        if (n) {
          for (let c = 0; c < 3; c++) next[i + c] = s[c]! / n;
          next[i + 3] = -1;
        }
      }
    px = next;
  }
  for (let i = 3; i < px.length; i += 4) if (px[i] === -1) px[i] = 0;
}

// 4. Tiling: blend the picture with itself moved half its size, weighted so that the moved copy
// (whose own seam is in the middle) takes over toward the edges, where it is continuous.
function tile(alongX: boolean) {
  const res = new Float32Array(px.length);
  const N = alongX ? W : H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = alongX ? x : y;
      const edge = Math.abs((p + 0.5) / N - 0.5) * 2; // 0 in the middle, 1 at the edges
      const m = Math.min(1, Math.max(0, (edge - 0.5) / 0.4));
      const k = m * m * (3 - 2 * m);
      const sx = alongX ? (x + (W >> 1)) % W : x,
        sy = alongX ? y : (y + (H >> 1)) % H;
      const i = (y * W + x) * 4,
        j = (sy * W + sx) * 4;
      for (let c = 0; c < 4; c++) res[i + c] = px[i + c]! * (1 - k) + px[j + c]! * k;
    }
  px = res;
}
if (seamless.includes('x')) tile(true);
if (seamless.includes('y')) tile(false);

// 5. Write.
for (let i = 0; i < px.length; i++) img.data[i] = Math.round(Math.min(255, Math.max(0, px[i]!)));
if (jpg) {
  const tmp = `${base}.tmp.png`;
  await Bun.write(tmp, PNG.sync.write(img));
  const r = await run(['magick', tmp, '-background', 'white', '-alpha', 'remove', '-quality', '90', out]);
  await Bun.file(tmp).delete();
  if (r.code !== 0) throw new Error(`magick failed: ${r.err}`);
} else await Bun.write(out, PNG.sync.write(img));
console.log(out, `${W}x${H}`, `${Math.round(Bun.file(out).size / 1024)} KB`);
