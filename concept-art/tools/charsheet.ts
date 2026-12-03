// Lay the four model-sheet renders of a character out as one labelled
// character sheet. The renders carry no text (labels leak between renders
// when they are used as references), so the names of the views are added here.
//   bun concept-art/tools/charsheet.ts     -> renders/06-charsheets/charsheet-warrior.png (+ .webp)
// Needs ImageMagick (`magick`).
import { out } from './lib';
import { webp } from './webp';

const dir = `${out}/renders/06-charsheets`;
/** Size of one render, as laid out. Every label's x is in these pixels. */
const PW = 1584,
  PH = 672;
const MARGIN = 40,
  HEAD = 120,
  TITLE = 54,
  LABEL = 46;

interface Panel {
  file: string;
  title: string;
  labels: [x: number, text: string][];
}
const panels: Panel[] = [
  {
    file: 'charsheet-warrior-body',
    title: 'Body, T-pose, no gear',
    labels: [
      [262, 'front'],
      [680, 'three-quarter'],
      [972, 'side (game view)'],
      [1322, 'back'],
    ],
  },
  {
    file: 'charsheet-warrior-armed',
    title: 'With gear: sword in the right hand, shield on the left forearm',
    labels: [
      [330, 'front'],
      [800, 'side (game view)'],
      [1250, 'back'],
    ],
  },
  {
    file: 'charsheet-warrior-head',
    title: 'Skull',
    labels: [
      [185, 'front'],
      [490, 'three-quarter'],
      [805, 'side'],
      [1110, 'back'],
      [1410, 'from below'],
    ],
  },
  {
    file: 'charsheet-warrior-gear',
    title: 'Sword and shield',
    labels: [
      [160, 'sword, flat'],
      [420, 'sword, edge'],
      [750, 'shield, front'],
      [1065, 'shield, side'],
      [1375, 'shield, back'],
    ],
  },
];

const cellH = TITLE + PH + LABEL;
const W = MARGIN * 3 + PW * 2,
  H = HEAD + cellH * 2 + MARGIN * 2;
const args: string[] = ['-size', `${W}x${H}`, 'xc:#f3f1ec'];
const text = (font: string, size: number, fill: string, gravity: string, x: number, y: number, s: string) =>
  args.push(
    '-font',
    font,
    '-pointsize',
    `${size}`,
    '-fill',
    fill,
    '-gravity',
    gravity,
    '-annotate',
    `+${x}+${y}`,
    s,
  );

text('Helvetica-Bold', 46, '#1c1c1e', 'NorthWest', MARGIN, 26, 'Skeleton warrior: character sheet');
text(
  'Helvetica',
  24,
  '#5c5c62',
  'NorthWest',
  MARGIN,
  82,
  'The design of renders/03-objects/warrior in neutral poses. Image-model renders: the sprite wins for shape and proportions.',
);
panels.forEach((p, i) => {
  const x = MARGIN + (i % 2) * (PW + MARGIN),
    y = HEAD + Math.floor(i / 2) * (cellH + MARGIN);
  text('Helvetica-Bold', 28, '#1c1c1e', 'NorthWest', x, y + 12, p.title);
  args.push('(', `${dir}/${p.file}.png`, '-resize', `${PW}x${PH}!`, ')');
  args.push('-gravity', 'NorthWest', '-geometry', `+${x}+${y + TITLE}`, '-composite');
  // Centre each label on its view: annotate from the top centre of the canvas.
  for (const [lx, label] of p.labels)
    text('Helvetica', 24, '#3a3a40', 'North', x + lx - W / 2, y + TITLE + PH + 10, label);
});

const target = `${dir}/charsheet-warrior.png`;
const proc = Bun.spawn(['magick', ...args, target], { stderr: 'pipe' });
if ((await proc.exited) !== 0) throw new Error(await new Response(proc.stderr).text());
await webp(target);
console.log(target, `${W}x${H}`);
