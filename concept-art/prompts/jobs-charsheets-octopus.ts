// Step 6d: the octopus's character sheet. Like the warrior's and the bean's
// (jobs-charsheets.ts, jobs-charsheets-bean.ts), it shows the design of the
// approved renders in 03-objects from the angles those renders do not.
//
// The octopus has no arms or legs, so its neutral pose is not a T-pose: it is
// the dome of s_oct_stand, upright on the ground, and the tentacle alone,
// straight and upright. The tentacle is a separate limb that comes out of the
// ground in front of the body and is drawn only in s_oct_attack, so it has a
// panel of its own and a panel that shows it in the attack.
//
// Every panel is an edit of a diagram (tools/tpose-octopus.ts), drawn from the
// sprite's outline, the rig's eyes and the rig's tentacle chain. All four ran
// on the default Google model; none needed the GPT Image fallback.
//
// Inputs to build first:
//   bun concept-art/tools/tpose-octopus.ts
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-octopus.ts   # run it until no job fails for a missing reference
//   bun concept-art/tools/charsheet.ts octopus
import type { Job, JobFile } from '../tools/gen';

const RENDER = 'renders/03-objects/octopus.png';
const ATTACK = 'renders/03-objects/octopus-tentacle.png';
const TURNAROUND = 'renders/05-sheets/turnaround-octopus.png';
const SHEET = (n: string) => `renders/06-charsheets/charsheet-octopus-${n}.png`;

const DOME = `The body is one smooth dome shaped like a thimble: round seen from above, a little taller than it is wide, its sides nearly straight and leaning in slightly toward the top, its top one full round cap. It stands on a flat base and meets the ground in a plain edge: no skirt, no flare, no feet and no visible tentacles. It is opaque glossy jelly-like saturated blue with one broad soft highlight. It has no mouth, no nose and no other features.`;
const EYES = `Its only features are two eyes. Each eye is a plain matte white ball, about one eighth as wide as the body, half sunk into the surface of the dome, with one small black pupil dot. No eyelids, no rims, no rings, no sockets and no eyebrows. The eyes sit at half the body's height, level with each other and far apart.`;
const TENTACLE = `The tentacle is one smooth limb of the same opaque glossy blue, round in cross-section. At the ground it is about one fifth as thick as the body is wide; it keeps nearly that thickness over its lower third and then tapers evenly to a pointed tip. No suckers, no rings, no segments, no wrinkles and no fins.`;

const jobs: Job[] = [
  {
    name: 'charsheet-octopus-body',
    refs: ['inputs/pose-octopus-body.png', TURNAROUND, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: four views of a dome-shaped creature in one row, standing on one level. Image 2 shows the approved 3D design of this character, the octopus from a side-scrolling brawler (a blue dome that rises out of the ground), from three angles, and image 3 is the same design as the game shows it. Use images 2 and 3 only for the design: the surface, the material, the colours and the eyes.

Edit image 1 into a character model sheet. Keep its composition unchanged: every dome stays where it is, with the same size and the same outline, and becomes the smooth glossy body of image 2. The proportions are those of image 1, not of images 2 and 3, which are drawn too tall: each dome is about half the picture's height tall and only 1.07 times as tall as it is wide at the ground, and its top stays where image 1 has it, one third of the way down the picture. ${DOME} Every white ball stays exactly where it is, with the same size, and becomes an eye of image 2; every black dot stays where it is on its ball and becomes the pupil. ${EYES}
View 1 is seen from the front: the face looks straight at the camera, one eye near the left edge of the body and one near the right edge. View 2 is turned 45 degrees toward the right: one eye sits near the middle of the body and the other on the right rim, half of it poking past the outline. View 3 is a true profile facing the right edge of the picture: exactly one eye shows, close to the right edge, and the rest of the body is plain, with no second eye and no mark on its left half. View 4 is seen from directly behind: no eyes, a plain smooth dome.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow where each dome meets the ground.`,
  },
  {
    name: 'charsheet-octopus-eyes',
    refs: ['inputs/pose-octopus-eyes.png', RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a diagram with three drawings in one row. Left: a dome-shaped creature seen from directly above, its face toward the bottom of the picture; its two eyes show as two small white bumps on the lower part of the round outline. Middle: one of its eyes enlarged many times, seen straight on, on a square patch of the body's surface. Right: the same eye enlarged, seen in profile: the eye is a ball half sunk into the wall of the body, and the wall fills the left part of the square. Image 2 is the approved 3D design of this character, the octopus from a side-scrolling brawler. Use image 2 only for the design: the surface, the material, the colours and the eyes.

Edit image 1 into a model sheet. Keep its composition unchanged: every shape stays where it is, with the same size and the same outline.
The left drawing becomes the body seen from directly above: a perfectly round glossy blue dome with a soft highlight on its top, and the two white eye balls poking out past its outline at the lower left and the lower right. ${DOME}
The middle and the right drawing stay two square close-up crops with sharp straight edges. Every blue area stays blue and becomes the glossy surface of the body. The white ball stays where it is and becomes the eye: a plain matte white ball, perfectly round, with a soft shade on its lower right. The black dot stays exactly where image 1 has it and becomes the pupil, a small glossy black dot lying flat on the surface of the ball: in the middle drawing it sits at the left edge of the ball, in the right drawing on the right half of the ball. The ball is pressed halfway into the body like a marble into soft clay: the blue surface closes tightly around it, level and smooth right up to the ball, with no hole, no groove, no recess, no shadow line and no dark ring around the ball. No eyelids, no rim, no socket and no iris.
Replace the flat backdrop with a plain light-grey studio backdrop.`,
  },
  {
    name: 'charsheet-octopus-tentacle',
    refs: ['inputs/pose-octopus-tentacle.png', ATTACK],
    aspect: '21:9',
    prompt: `
Image 1 is a diagram with three drawings in one row. Left and middle: a tentacle that stands perfectly straight and upright on the ground, seen from the front and from the side. Right: the same tentacle seen from directly above. Image 2 is the approved 3D design of the octopus from a side-scrolling brawler, attacking: a blue dome and its tentacle, a separate limb that comes out of the ground beside the body. Use image 2 only for the design of the tentacle: its surface, its material and its colour. Ignore its pose and do not draw the body.

Edit image 1 into a model sheet of the tentacle alone. Keep its composition unchanged: every shape stays where it is, with the same size and the same outline. ${TENTACLE}
In the left and the middle drawing the tentacle is perfectly straight and vertical, not bent, not curled and not leaning, and the two drawings look the same because it is round. Its lower end is cut off flat by the ground, as wide there as in image 1: no flare, no root, no hole, no dirt and no cracks. Its tip is a soft point.
The right drawing is the tentacle seen from directly above: a small round disc, the tip a small point at its centre. The disc keeps the size it has in image 1: it is exactly as wide as the tentacle is at the ground in the other two drawings, about one twentieth of the picture's width.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow where the tentacle meets the ground.`,
  },
  {
    // The tentacle shows only in the attack, and the body squashes in it, so the
    // attack gets a panel. The pose is the rig's hit frame, s_oct_attack frame 13.
    name: 'charsheet-octopus-attack',
    refs: ['inputs/pose-octopus-attack.png', ATTACK, SHEET('body')],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: three views of a dome-shaped creature attacking, in one row. Its body is squashed a little lower than at rest and its eyes look up. Its tentacle has come out of the ground in front of the body and lashes forward and up in an S-curve. Image 2 is the approved 3D design of this attack at another moment, and image 3 is the approved model sheet of the body, the octopus from a side-scrolling brawler. Use images 2 and 3 only for the design: the surface, the material, the colours and the eyes. Ignore their poses.

Edit image 1 into a model sheet of the attack. Keep its composition unchanged: every body and every tentacle stays where it is, with the same size, the same outline and the same curve, and becomes the smooth glossy blue of image 3. ${DOME} Every white ball stays exactly where it is, with the same size, and becomes an eye of image 3; every black dot stays where it is on its ball and becomes the pupil. ${TENTACLE} The tentacle is a separate limb that is rooted in the ground a short way in front of the body: it does not grow out of the body. Where it leaves the ground it is cut off flat by the ground, with no flare, no hole, no dirt and no cracks.
View 1 is the game's side view, the body facing the right edge of the picture: the tentacle stands clear of the body, to its right. View 2 is the same scene turned 45 degrees toward the camera: the root of the tentacle overlaps the lower right of the body. View 3 is seen from the front: the tentacle stands in front of the body and hides the middle of it.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow where the body and the tentacle meet the ground.`,
  },
];

export default { dir: '06-charsheets', style: 'e-modelsheet-octopus.txt', jobs } satisfies JobFile;
