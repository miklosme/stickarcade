// Render the painted Stage to a PNG the size of the Concept frame
// (concept-art/renders/04-scenes/scene-environment, 1376 x 768), for side-by-side comparison.
//
//   bun run stage:render [out.png] [--view X] [--wheel DEG] [--size WxH]
//
// It lays the layers of public/assets/stage/ out with the game's own placement (src/game/stage.ts)
// and composes them with ImageMagick. The default is the Concept frame's camera (--view 574) and the
// wheel's starting angle; the default output is .cache/stage/stage.png. Only the Stage is drawn: no
// Cast, no HUD.
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { HEIGHT, VIEW_WIDTH } from '../src/game/assets';
import { SHADOW, stage, stageBack, stageGround, type StageDraw } from '../src/game/stage';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const opt = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
const VALUE = ['--view', '--wheel', '--size'];
const out = resolve(
  args.find((a, i) => !a.startsWith('--') && !VALUE.includes(args[i - 1]!)) ??
    `${root}/.cache/stage/stage.png`,
);
const viewX = Number(opt('--view') ?? 574);
const wheel = Number(opt('--wheel') ?? 0);
const [w, h] = (opt('--size') ?? '1376x768').split('x').map(Number);
await mkdir(dirname(out), { recursive: true });

// Compose at the layers' own resolution, then scale the whole frame once.
const K = stage.scale;
const size = `${VIEW_WIDTH * K}x${HEIGHT * K}`;
const cmd = ['magick', '-size', size, 'xc:black'];
/** One layer on a canvas of its own. `then`: operations on that picture alone. */
const placed = (d: StageDraw, then: string[] = []) => {
  const l = stage.layers[d.name]!;
  // -distort SRT: pivot in the picture, scale, angle (clockwise, so a GameMaker angle is negated), pivot on the canvas
  return [
    '(',
    `${root}/public/${l.file}`,
    '-alpha',
    'set',
    '-background',
    'none',
    '-virtual-pixel',
    'transparent',
    '-define',
    `distort:viewport=${size}+0+0`,
    '-distort',
    'SRT',
    `${d.ox * K},${d.oy * K} ${d.w / l.w},1 ${-d.angle} ${d.x * K},${d.y * K}`,
    ...then,
    ')',
  ];
};
const put = (d: StageDraw) => {
  cmd.push(...placed(d), '-compose', 'Over', '-composite');
  if (!d.shadow) return;
  // The shadow d.shadow casts on d (stage.ts, SHADOW): its silhouette, blurred, cut to d's paint,
  // as the alpha of the shadow's tint, multiplied onto the canvas. The game's shader does the same.
  const tint = SHADOW.tint.map((v) => Math.round(v * 255)).join(',');
  cmd.push(
    '(',
    '-size',
    size,
    `xc:rgb(${tint})`,
    '(',
    ...placed(d.shadow, ['-alpha', 'extract', '-blur', `0x${SHADOW.soft * K}`]),
    ...placed(d, ['-alpha', 'extract']),
    '-compose',
    'Multiply',
    '-composite',
    ')',
    '-alpha',
    'off',
    '-compose',
    'CopyOpacity',
    '-composite',
    ')',
    '-compose',
    'Multiply',
    '-composite',
  );
};
for (const d of [...stageBack(viewX, VIEW_WIDTH, wheel), stageGround(viewX)]) put(d);
cmd.push('-resize', `${w}x${h}!`, out);
const p = Bun.spawnSync(cmd, { stderr: 'pipe' });
if (p.exitCode !== 0) throw new Error(`magick failed: ${p.stderr.toString()}`);
console.log(out, `${w}x${h}`, `view ${viewX}`);
