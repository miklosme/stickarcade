// Step 6d: the sheep's character sheet. Like the warrior's (jobs-charsheets.ts)
// and the bean's, it shows the design of the approved render in 03-objects from
// the angles that render does not: the whole sheep standing square, its head
// alone with the jaw closed and open, its fleece alone and a leg.
//
// The sheep is a quadruped, so the neutral pose is not a T-pose: it stands on
// four straight upright legs, as in s_sheep_run frame 1. The poses come from
// diagrams (tools/tpose-sheep.ts), drawn from that frame's pixels, the rig's
// leg pivots and, for the open jaw, the jaw angles of s_sheep_jump frame 1.
// Every panel runs on the default Google model.
//
// Inputs to build first:
//   bun concept-art/tools/tpose-sheep.ts
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-sheep.ts
//   bun concept-art/tools/charsheet.ts sheep
import type { Job, JobFile } from '../tools/gen';

const RENDER = 'renders/03-objects/sheep.png';
const TURNAROUND = 'renders/05-sheets/turnaround-sheep.png';

const FLEECE = `The fleece is one plump ball of wool made of a few large, soft, smooth, rounded ivory-white lobes pressed together, like a cumulus cloud or a scoop of whipped cream, with soft creases between the lobes. No fibres, no curls, no fur strands. It is as tall as it is long and four fifths as wide.`;
const HEAD = `The head is small, smooth and satin charcoal-black, with no eyes, no nostrils, no mouth line and no horns. Seen from the side it is a rounded wedge: the face slopes forward and down from the top of the head to a blunt rounded muzzle. Seen from the front it is a rounded shield, widest near the top and narrowing to the muzzle. One small smooth black teardrop ear stands out level from each side of the head, near its top.`;
const LEGS = `The four legs are thin black rubber rods, of the same thickness along their whole length, each ending in a plain rounded tip. No hooves, no feet, no visible knees, no fur on the legs.`;

const jobs: Job[] = [
  {
    name: 'charsheet-sheep-body',
    refs: ['inputs/pose-sheep.png', TURNAROUND, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: five views of a sheep standing still, in one row. Image 2 shows the approved 3D design of this character, the sheep from a side-scrolling brawler, from three angles, and image 3 the same design in its game pose. Use images 2 and 3 only for the design: the surface of the wool, the head, the legs, the materials and the colours. Ignore their pose and their proportions.

Edit image 1 into a character model sheet. Keep its composition unchanged: every sheep stays where it is, with the same size and the same outline. Each cluster of pale balls becomes the fleece of image 2, with a lobe where each ball is. ${FLEECE} Every black line stays exactly where it is, with the same length and the same perfect straightness, and becomes a leg: all four legs are vertical, parallel and straight, not splayed, not slanted and not bent, and the sheep stands square on them. ${LEGS} The legs are short: the underside of the fleece is one fifth of the sheep's height above the ground. The black shape on each sheep stays where it is, with the same small size, and becomes the head. ${HEAD} The back of the head is sunk into the wool; there is no neck. The head is held level and the mouth is closed. The sheep has no tail.
View 1 is a true profile facing the right edge of the picture: the head shows as a small black wedge at the front of the fleece, the two back legs stand side by side and so do the two front legs. View 2 is seen from the front: the face looks straight at the camera, both ears show, and two legs show. View 3 is turned 45 degrees toward the right. View 4 is seen from directly behind: only the fleece and two legs show, no head and no ears. View 5 is seen from directly above, the sheep facing the right edge of the picture: the fleece is a rounded oval of lobes, the top of the head and its two ears show at its right edge, and no legs show.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the legs of views 1 to 4.`,
  },
  {
    // No approved render shows the mouth: the sprite draws it as a gap in the
    // black head (s_sheep_run frames 6 to 8, s_sheep_jump frame 1). Its inside
    // follows the bean's bite panel, a design the user has not judged yet.
    name: 'charsheet-sheep-head',
    refs: ['inputs/head-sheep.png', TURNAROUND],
    aspect: '21:9',
    prompt: `
Image 1 is a diagram: five views of the head of a sheep alone, enlarged, in one row. Image 2 shows the approved 3D design of this character, the sheep from a side-scrolling brawler, from three angles. Use image 2 only for the design of the head: its smooth surface, its ears, its material and its colour.

Edit image 1 into a model sheet of this head alone, with no wool, no body and no neck. Keep its composition unchanged: every head stays where it is, with the same size, the same outline and the same angle, and becomes one smooth rounded solid in satin charcoal-black rubber, like a polished river pebble: its outline is one flowing curve in every view, with no dents, no bumps, no facets and no corners. ${HEAD} The back of the head, which the wool hides on the whole sheep, is closed and smoothly rounded.
View 1 is seen from the front: the face looks at the camera, the muzzle is at the bottom and the two ears stand out to the left and right. View 2 is a true profile facing the right edge of the picture, mouth closed: one ear shows as a small round bump. View 3 is seen from directly below, the muzzle toward the right. Views 4 and 5 show the mouth wide open, in profile and turned 45 degrees toward the right: the head is cut in two from the front of the muzzle straight back to its hinge at the back of the head, the upper part is lifted and the lower jaw is dropped, exactly as drawn. The two rims are smooth and rounded, with no lips and no teeth. Every red area of image 1 stays red and becomes the inside of the mouth: one smooth shallow hollow in a saturated warm red, with one rounded pink tongue lying on the lower jaw. No teeth, no fangs, no uvula, no saliva.
Replace the flat backdrop with a plain light-grey studio backdrop.`,
  },
  {
    // The dead sheep (s_sheep_dead) is the bare fleece, so the fleece is an
    // object of its own, closed where the head and the legs sit.
    name: 'charsheet-sheep-fleece',
    refs: ['inputs/fleece-sheep.png', TURNAROUND, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a diagram: five views of a ball of wool, the fleece of a sheep without its head and legs, in one row. Image 2 shows the approved 3D design of this character, the sheep from a side-scrolling brawler, from three angles, and image 3 the same design in its game pose. Use images 2 and 3 only for the design of the wool: its surface, its material and its colour.

Edit image 1 into a model sheet of this fleece alone: no head, no ears, no legs, no tail. Keep its composition unchanged: every cluster of balls stays where it is, with the same size and the same outline, and becomes the wool of image 2, with a lobe where each ball is. ${FLEECE} The surface is closed all around: where the head and the legs would be there are only more lobes, with no holes, no stumps and no dark patches.
View 1 is seen from the side, view 2 from the front, view 3 from behind, view 4 from directly above and view 5 from directly below. The design is identical in all five views.
Replace the flat backdrop with a plain light-grey studio backdrop.`,
  },
  {
    name: 'charsheet-sheep-leg',
    refs: [TURNAROUND, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 shows the approved 3D design of the sheep, a character from a side-scrolling brawler, from three angles. Image 2 is the same design in its game pose.

Make a model sheet of one leg of this sheep alone, enlarged many times, with no body and no wool: five orthographic views in one row, evenly spaced and not overlapping.
1. The whole leg seen from the side, straight and vertical: one thin rod, about fifteen times as long as it is thick.
2. The same straight vertical leg seen from the front: it looks the same, because the rod is round.
3. The leg bent at the knee, seen from the side: the upper half slants, the lower half hangs, and the bend at half length is one smooth rounded elbow of the same thickness, with no kneecap and no joint ring. Its lower end is the same rounded tip as in view 1.
4. The lower end of the leg, enlarged again, seen from the side: a straight, exactly vertical cylinder whose bottom is a hemisphere, like the bottom of a test tube, standing on the ground. It does not lean, curve, hook or turn into a foot.
5. The same lower end seen from directly below: a plain round disc.

${LEGS} The material is satin charcoal-black rubber with one soft highlight along the rod.`,
  },
];

export default { dir: '06-charsheets', style: 'e-modelsheet-sheep.txt', jobs } satisfies JobFile;
