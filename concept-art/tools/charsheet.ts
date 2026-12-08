// Lay the four model-sheet renders of a character out as one labelled
// character sheet. The renders carry no text (labels leak between renders
// when they are used as references), so the names of the views are added here.
//   bun concept-art/tools/charsheet.ts            -> renders/06-charsheets/charsheet-warrior.png (+ .webp)
//   bun concept-art/tools/charsheet.ts skeleton   -> charsheet-warrior-skeleton.png, from the
//                                                    panels of jobs-charsheets-skeleton.ts
//   bun concept-art/tools/charsheet.ts bean       -> charsheet-bean.png, from jobs-charsheets-bean.ts
//   bun concept-art/tools/charsheet.ts stickman   -> charsheet-stickman.png, from jobs-charsheets-stickman.ts
//   bun concept-art/tools/charsheet.ts stickman-faces -> charsheet-stickman-faces.png, from jobs-faces-stickman.ts
//   bun concept-art/tools/charsheet.ts sheep      -> charsheet-sheep.png, from jobs-charsheets-sheep.ts
//   bun concept-art/tools/charsheet.ts octopus    -> charsheet-octopus.png, from jobs-charsheets-octopus.ts
// Needs ImageMagick (`magick`).
import { existsSync } from 'node:fs';
import { out } from './lib';
import { FACES } from './faces-stickman';
import { webp } from './webp';

const dir = `${out}/renders/06-charsheets`;
const which = process.argv[2] ?? 'warrior'; // 'warrior', 'skeleton' or 'bean'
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
interface Sheet {
  /** File name of the sheet, without extension. */
  name: string;
  title: string;
  subtitle: string;
  panels: Panel[];
}

/** The warrior's panels are named `charsheet-warrior-<variant>-<panel>`. */
function warrior(variant?: 'skeleton'): Sheet {
  const body = (panel: string) => `charsheet-warrior-${variant ? `${variant}-` : ''}${panel}`;
  return {
    name: body('').replace(/-$/, ''),
    title: 'Skeleton warrior: character sheet',
    subtitle:
      variant === 'skeleton'
        ? 'The design of renders/03-objects/warrior with a skeleton body, in neutral poses. Image-model renders: the sprite wins for shape and proportions.'
        : 'The design of renders/03-objects/warrior in neutral poses. Image-model renders: the sprite wins for shape and proportions.',
    panels: [
      {
        file: body('body'),
        title: 'Body, T-pose, no gear',
        labels: [
          [262, 'front'],
          [680, 'three-quarter'],
          [972, 'side (game view)'],
          [1322, 'back'],
        ],
      },
      {
        file: body('armed-shield'),
        title:
          variant === 'skeleton'
            ? 'With gear: sword in the right hand, shield held by its handle in the left hand'
            : 'With gear: sword in the right hand, shield on the left forearm',
        labels: [
          [330, 'front'],
          [800, 'side (game view)'],
          [1250, 'back'],
        ],
      },
      {
        file: body('head'),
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
        file: body('gear'),
        title: 'Sword and shield',
        labels: [
          [160, 'sword, flat'],
          [420, 'sword, edge'],
          [750, 'shield, front'],
          [1065, 'shield, side'],
          [1375, 'shield, back'],
        ],
      },
    ],
  };
}

const bean: Sheet = {
  name: 'charsheet-bean',
  title: 'Bean: character sheet',
  subtitle:
    'The design of renders/03-objects/bean in neutral poses. Image-model renders: the sprite wins for shape and proportions.',
  panels: [
    {
      file: 'charsheet-bean-body',
      title: 'Whole bean, T-pose, mouth closed',
      labels: [
        [265, 'front'],
        [665, 'three-quarter'],
        [962, 'side'],
        [1320, 'back'],
      ],
    },
    {
      file: 'charsheet-bean-bite',
      title: 'The bite: leaning forward, mouth open. The inside of the mouth is a new design',
      labels: [
        [240, 'front'],
        [630, 'three-quarter'],
        [975, 'side'],
        [1342, 'back'],
      ],
    },
    {
      file: 'charsheet-bean-torso',
      title: 'Body alone',
      labels: [
        [170, 'front'],
        [475, 'three-quarter'],
        [785, 'side'],
        [1095, 'back'],
        [1400, 'from above'],
      ],
    },
    {
      file: 'charsheet-bean-limbs',
      title: 'Hand and foot',
      labels: [
        [185, 'hand, back'],
        [520, 'hand, palm'],
        [835, 'hand, edge'],
        [1130, 'foot, side'],
        [1415, 'foot, from above'],
      ],
    },
  ],
};

const stickman: Sheet = {
  name: 'charsheet-stickman',
  title: 'Stickman: character sheet',
  subtitle:
    'The design of renders/03-objects/stickman in neutral poses. Image-model renders: the sprite wins for shape and proportions.',
  panels: [
    {
      file: 'charsheet-stickman-body',
      title: 'Body, T-pose, head facing forward',
      labels: [
        [255, 'front'],
        [665, 'three-quarter'],
        [975, 'side'],
        [1330, 'back'],
      ],
    },
    {
      file: 'charsheet-stickman-stance',
      title: 'Stand pose of the game: the head is turned to the camera',
      labels: [
        [380, 'side (game view)'],
        [805, 'three-quarter'],
        [1195, 'front'],
      ],
    },
    {
      file: 'charsheet-stickman-head',
      title: 'Head',
      labels: [
        [185, 'front'],
        [495, 'three-quarter'],
        [800, 'side'],
        [1108, 'back'],
        [1410, 'from above'],
      ],
    },
    {
      file: 'charsheet-stickman-joints',
      title: 'Rod ends and joints',
      labels: [
        [180, 'arm end'],
        [490, 'leg end'],
        [745, 'elbow'],
        [1075, 'chest, front'],
        [1415, 'hips, front'],
      ],
    },
  ],
};

const sheep: Sheet = {
  name: 'charsheet-sheep',
  title: 'Sheep: character sheet',
  subtitle:
    'The design of renders/03-objects/sheep standing square, the pose of s_sheep_run frame 1. Image-model renders: the sprite wins for shape and proportions.',
  panels: [
    {
      file: 'charsheet-sheep-body',
      title: 'Whole sheep, standing square, jaw closed',
      labels: [
        [205, 'side (game view)'],
        [510, 'front'],
        [795, 'three-quarter'],
        [1075, 'back'],
        [1380, 'from above'],
      ],
    },
    {
      file: 'charsheet-sheep-head',
      title: 'Head alone. The jaw hinges at the back of the head; the inside of the mouth is a new design',
      labels: [
        [225, 'front'],
        [555, 'side'],
        [815, 'from below'],
        [1105, 'jaw open, side'],
        [1410, 'jaw open, three-quarter'],
      ],
    },
    {
      file: 'charsheet-sheep-fleece',
      title: 'Fleece alone (the dead sheep is this ball)',
      labels: [
        [195, 'side'],
        [493, 'front'],
        [763, 'back'],
        [1062, 'from above'],
        [1390, 'from below'],
      ],
    },
    {
      file: 'charsheet-sheep-leg',
      title: 'Leg and its tip',
      labels: [
        [168, 'side'],
        [420, 'front'],
        [720, 'bent at the knee'],
        [1090, 'tip, side'],
        [1382, 'tip, from below'],
      ],
    },
  ],
};

const octopus: Sheet = {
  name: 'charsheet-octopus',
  title: 'Octopus: character sheet',
  subtitle:
    'The design of renders/03-objects/octopus and octopus-tentacle in neutral poses. Image-model renders: the sprite wins for shape and proportions.',
  panels: [
    {
      file: 'charsheet-octopus-body',
      title: 'Body at rest. The game shows it turned 28 degrees from the front, toward its facing',
      labels: [
        [211, 'front'],
        [588, 'three-quarter'],
        [981, 'side'],
        [1373, 'back'],
      ],
    },
    {
      file: 'charsheet-octopus-attack',
      title: 'The attack on its hit frame: the tentacle comes out of the ground in front of the body',
      labels: [
        [351, 'side (game view)'],
        [961, 'three-quarter'],
        [1376, 'front'],
      ],
    },
    {
      file: 'charsheet-octopus-eyes',
      title: 'From above, and one eye enlarged: a ball half sunk into the body',
      labels: [
        [302, 'from above, face down'],
        [840, 'eye, straight on'],
        [1238, 'eye, in profile'],
      ],
    },
    {
      file: 'charsheet-octopus-tentacle',
      title: 'Tentacle alone, straight, at the scale of the body panel',
      labels: [
        [300, 'front'],
        [686, 'side'],
        [1268, 'from above'],
      ],
    },
  ],
};

/** The stickman's expressions: a row of four faces a panel, labelled from tools/faces-stickman.ts. */
const stickmanFaces: Sheet = {
  name: 'charsheet-stickman-faces',
  title: 'Stickman: expressions',
  subtitle:
    'A grumpy man who wants the monsters to leave him alone. Only the eyes move: the lids, the pupils and, for a few, a mark in place of each eye.',
  panels: Object.entries(FACES).map(([row, { title, faces }]) => ({
    file: `charsheet-stickman-faces-${row}`,
    title,
    labels: faces.map((f, i) => [(PW / faces.length) * (i + 0.5), `${f.name}\n${f.use}`]),
  })),
};

const sheet =
  which === 'stickman-faces'
    ? stickmanFaces
    : which === 'octopus'
      ? octopus
      : which === 'sheep'
        ? sheep
        : which === 'stickman'
          ? stickman
          : which === 'bean'
            ? bean
            : warrior(which === 'skeleton' ? 'skeleton' : undefined);
const panels = sheet.panels;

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

text('Helvetica-Bold', 46, '#1c1c1e', 'NorthWest', MARGIN, 26, sheet.title);
text('Helvetica', 24, '#5c5c62', 'NorthWest', MARGIN, 82, sheet.subtitle);
panels.forEach((p, i) => {
  const x = MARGIN + (i % 2) * (PW + MARGIN),
    y = HEAD + Math.floor(i / 2) * (cellH + MARGIN);
  text('Helvetica-Bold', 28, '#1c1c1e', 'NorthWest', x, y + 12, p.title);
  // a fresh clone has only the WebP copy of a render, as in gen.ts
  const png = `${dir}/${p.file}.png`;
  args.push('(', existsSync(png) ? png : png.replace(/\.png$/, '.webp'), '-resize', `${PW}x${PH}!`, ')');
  args.push('-gravity', 'NorthWest', '-geometry', `+${x}+${y + TITLE}`, '-composite');
  // Centre each label on its view: annotate from the top centre of the canvas.
  for (const [lx, label] of p.labels)
    text('Helvetica', 24, '#3a3a40', 'North', x + lx - W / 2, y + TITLE + PH + 10, label);
});

const target = `${dir}/${sheet.name}.png`;
const proc = Bun.spawn(['magick', ...args, target], { stderr: 'pipe' });
if ((await proc.exited) !== 0) throw new Error(await new Response(proc.stderr).text());
await webp(target);
console.log(target, `${W}x${H}`);
