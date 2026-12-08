// Step 6f: the stickman's expressions. His face is two eyes and nothing else,
// so an expression is the shape of the lids, where the pupils sit and, for a
// few, a mark in place of each eye. He is a grumpy man who wants the monsters
// to leave him alone: the rest face is the deadpan of the approved head, and
// most of the others are degrees of annoyance.
//
// The eyes come from diagrams (tools/faces-stickman.ts, which also lists the
// expressions and what each is for), one picture per row of the sheet.
//
// Inputs to build first:
//   bun concept-art/tools/faces-stickman.ts
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-faces-stickman.ts
//   bun concept-art/tools/charsheet.ts stickman-faces
import type { Job, JobFile } from '../tools/gen';
import { FACES } from '../tools/faces-stickman';

const HEADS = 'renders/06-charsheets/charsheet-stickman-head.png';

const jobs: Job[] = Object.keys(FACES).map((row) => ({
  name: `charsheet-stickman-faces-${row}`,
  refs: [`inputs/faces-stickman-${row}.png`, HEADS],
  aspect: '21:9',
  prompt: `
Image 1 is a diagram: four front views of one cartoon head in a row, each with a different expression drawn in flat black on the pale face. Image 2 is the approved 3D model sheet of this head, the head of the stickman hero of a side-scrolling brawler; its first view is the front view.

Edit image 1 into a 3D expression sheet. Keep its composition unchanged: four heads in one row, each where it is, at the same size, seen exactly from the front. Every head becomes the approved head of image 2's front view: a smooth matte off-white ball inside a satin-black rubber shell with a thick rounded rim, a pale disc inside a black ring, on a short vertical stub of the thin black neck rod.

The black marks on each face are that head's eyes. Copy them exactly from image 1: every mark stays where it is, with the same shape, the same length, the same thickness and the same angle, and the four faces stay different from each other. Each mark becomes a low raised shape of the same satin-black rubber as the eyes in image 2, lying on the curve of the ball, with softly rounded edges and a faint contact shadow. A straight line is an eyelid, a small half disc or dot is a pupil. Do not straighten a tilted line, do not level two lines of different height, and do not add anything: no eyebrows, no nose, no mouth, no ears, no hair, no tears, no sweat, no blush.`,
}));

export default { dir: '06-charsheets', style: 'e-modelsheet-stickman.txt', jobs } satisfies JobFile;
