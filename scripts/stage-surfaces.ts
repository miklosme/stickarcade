// Extract camera-space normal vectors from the assembled paintings. Run after stage:build.
// Keep the registered vectors as build inputs, so stage:normals never needs a network request.
import { mkdir } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { stage, surfaceAtlas } from '../src/game/stage';
import { FOLIAGE_MODEL } from '../stage/jobs';

// Card width, height, number of rows and the surface-specific part of the prompt.
const jobs = {
  barn: [
    768,
    512,
    1,
    'Uniform smooth sloped roof plane, gable faces left, long wall faces right, sculpted bevels on all beams and plank edges and rounded hay.',
  ],
  tower: [
    324,
    576,
    1,
    'Round tapered tower with vertical wood slats, raised ledges, window hollows and a curved cap.',
  ],
  wheel: [
    576,
    576,
    1,
    'Round domed center, thick convex wooden spars and raised rope loops over gently curved fabric with raised sewn patches.',
  ],
  trees: [
    2880,
    1620,
    1,
    'Five separate trees, sculpted clusters of convex round leaf lobes, rounded branches and cylindrical trunks. Keep every empty gap.',
  ],
  cypresses: [
    2016,
    1134,
    1,
    'Each tree is a separate rounded cylindrical form with a domed top, preserve spacing exactly.',
  ],
  bushes: [
    1216,
    684,
    3,
    'Three disconnected horizontal rows of bushes. Smooth rounded convex leaf clumps with smaller convex leaves at crests.',
  ],
  hedge: [
    1344,
    756,
    2,
    'Two disconnected landscape strips, broad overlapping grassy hills sloping up, tiny convex trees at crests.',
  ],
  ground: [
    1152,
    1152,
    4,
    'Four disconnected strips of platform tiles. Upturned grass lip, plump round hanging tufts, inset soil and chunky faceted beveled rocks. Keep the four strips exactly aligned.',
  ],
} as const satisfies Record<keyof typeof surfaceAtlas.origins, readonly [number, number, number, string]>;
const prompt =
  'Extract orthographic camera-space surface normal vector data for the exact structure in this input. Return a tangent-space RGB normal map, purple flat front faces (#8080ff), right-facing red, left-facing cyan, up-facing bright green, down-facing magenta, positive Z toward camera. Absolute black background. Preserve pixel positions, border and scale precisely. ';
const cache = '.cache/stage',
  dir = 'stage/surfaces';
await mkdir(cache, { recursive: true });
await mkdir(dir, { recursive: true });
const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith('--'));
for (const name of names) if (!Object.hasOwn(jobs, name)) throw Error('Unknown surface ' + name);

async function extract(name: keyof typeof jobs) {
  const [w, h, rows, detail] = jobs[name],
    layer = stage.layers[name]!;
  const out = dir + '/' + name + '.webp',
    raw = cache + '/' + name + '.norm.png';
  if ((await Bun.file(out).exists()) && !args.includes('--force')) return;
  const card = cache + '/surface-' + name + '.png';
  const sw = layer.w * stage.scale,
    sh = layer.h * stage.scale,
    strip = Math.ceil(sw / rows);
  const x = Math.floor((w - strip) / 2),
    y = Math.floor((h / rows - sh) / 2);
  if (x < 14 || y < 14) throw Error('Surface no longer fits card: ' + name);
  const ops: string[] = [];
  for (let i = 0; i < rows; i++) {
    ops.push(
      '(',
      'public/' + layer.file,
      '-crop',
      strip + 'x' + sh + '+' + i * strip + '+0',
      '+repage',
      ')',
      '-geometry',
      '+' + x + '+' + (y + (i * h) / rows),
      '-composite',
    );
  }
  await Bun.$`magick -size ${w + 'x' + h} xc:black ${ops} -alpha off ${card}`;
  if (args.includes('--cached')) {
    if (!(await Bun.file(raw).exists())) throw Error('Missing cached surface: ' + raw);
  } else {
    const aspect = w === h ? '1:1' : w * 2 === h * 3 ? '3:2' : w > h ? '16:9' : '9:16';
    const options = cache + '/' + name + '.json';
    await Bun.write(
      options,
      JSON.stringify({ google: { imageConfig: { imageSize: w > 768 ? '2K' : '1K' } } }),
    );
    const cli = Bun.which('ai') ? ['ai'] : ['bunx', 'ai-cli'];
    await Bun.$`${cli} image ${prompt + detail + ' No lighting, albedo, highlights or shadows.'} -i ${card} -m ${FOLIAGE_MODEL} --aspect-ratio ${aspect} --provider-options ${options} -o ${raw} --api generateText --no-preview --timeout 200 --max-retries 0`;
  }
  // Match each strip independently. Compare the black card's foreground with the blue
  // channel of the normal field (Z points toward us). Include the margins in the score.
  const read = async (path: string) =>
    PNG.sync.read(
      Buffer.from(await Bun.$`magick ${path} -resize ${w + 'x' + h + '!'} PNG32:-`.arrayBuffer()),
    );
  const data = await read(raw);
  const paint = PNG.sync.read(
    Buffer.from(await Bun.$`magick ${'public/' + layer.file} PNG32:-`.arrayBuffer()),
  );
  if (paint.width !== sw || paint.height !== sh) throw Error('Layer size differs from stage.json: ' + name);
  const valid = (i: number) => data.data[4 * i + 2]! > 92;
  const aligned = new PNG({ width: sw, height: sh });
  for (let row = 0; row < rows; row++) {
    const top = (row * h) / rows + y;
    const samples: number[] = [];
    let area = 0;
    for (let v = top - 8; v < top + sh + 8; v++)
      for (let u = x - 8; u < x + strip + 8; u++) {
        const i = v * w + u;
        const col = u - x,
          py = v - top,
          px = row * strip + col;
        const inside =
          py >= 0 &&
          py < sh &&
          col >= 0 &&
          col < strip &&
          px < sw &&
          paint.data[(py * sw + px) * 4 + 3]! >= 128;
        if (inside) area++;
        samples.push(inside ? i : -i);
      }
    let best = Infinity,
      shift = 0;
    for (let dy = -6; dy <= 6; dy++)
      for (let dx = -6; dx <= 6; dx++) {
        const d = dy * w + dx;
        let error = 0;
        for (const index of samples) {
          const inside = index > 0;
          if (valid(Math.abs(index) + d) !== inside) error++;
        }
        if (error < best) {
          best = error;
          shift = d;
        }
      }
    console.log(
      name,
      row,
      'shift',
      shift - Math.round(shift / w) * w,
      Math.round(shift / w),
      'mask mismatch',
      ((100 * best) / area).toFixed(2) + '%',
    );
    if (!area || best > area * 0.12) throw Error('Check surface registration: ' + name);
    for (let v = 0; v < sh; v++)
      for (let u = 0; u < Math.min(strip, sw - strip * row); u++) {
        const i = (v + top) * w + x + u + shift;
        const j = (v * sw + row * strip + u) * 4;
        aligned.data.set(
          valid(i)
            ? [data.data[i * 4]!, data.data[i * 4 + 1]!, data.data[i * 4 + 2]!, 255]
            : [128, 128, 255, 255],
          j,
        );
      }
  }
  const alignedFile = cache + '/' + name + '.aligned.png';
  await Bun.write(alignedFile, PNG.sync.write(aligned));
  await Bun.$`magick ${alignedFile} -alpha off -define webp:lossless=true ${out}`;
}
const pending = (Object.keys(jobs) as (keyof typeof jobs)[]).filter(
  (n) => !names.length || names.includes(n),
);
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (pending.length) await extract(pending.shift()!);
  }),
);
