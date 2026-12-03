// Step 6d: the stickman's character sheet. Like the warrior's
// (jobs-charsheets.ts) and the bean's, it shows the design of the approved
// render in 03-objects from the angles that render does not: the whole figure
// in a T-pose, the head alone, the ends and the joints of the rods, and the
// game's stand pose with the head turned to the camera.
//
// The poses come from diagrams (tools/tpose-stickman.ts), drawn from the rig's
// limb lengths and the stand sprite's head ring.
//
// Inputs to build first:
//   bun concept-art/tools/tpose-stickman.ts
//   magick concept-art/renders/05-sheets/turnaround-stickman.webp /tmp/turnaround-stickman.png
//   bun concept-art/tools/crop.ts /tmp/turnaround-stickman.png \
//     concept-art/inputs/ref-stickman-heads.png 230 30 950 200 2   # the three heads of the turnaround
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-stickman.ts   # run it until no job fails for a missing reference
//   bun concept-art/tools/charsheet.ts stickman
import type { Job, JobFile } from '../tools/gen';

const RENDER = 'renders/03-objects/stickman.png';
const TURNAROUND = 'renders/05-sheets/turnaround-stickman.png';
const HEADS = 'inputs/ref-stickman-heads.png';
const SHEET = (n: string) => `renders/06-charsheets/charsheet-stickman-${n}.png`;

const HEAD = `The head is a smooth matte off-white ball that sits inside a satin-black rubber shell, like a ball held in a cup. The shell is a sphere that covers the back, the top, the bottom and both sides of the ball and has one round opening at the front, edged by a thick rounded rim. Seen from the front the head is a pale disc inside a black ring, and the ring is one ninth as wide as the head. The pale ball fills the opening and bulges a little out of it. The face has only two eyes: each is a short thick black horizontal eyelid line with a small black half-disc pupil hanging under its middle, half closed, deadpan and unimpressed. No eyebrows, no nose, no mouth, no ears, no hair.`;
const RODS = `Every black line stays exactly where it is, with the same length, the same angle and the same perfect straightness, and becomes a thin round rod of satin charcoal-black rubber with a plain rounded tip, as thick as the limbs in image 3. Do not bend or curve any line and do not add shoulders, hands, fingers, feet, shoes, knees or elbows.`;

const jobs: Job[] = [
  {
    name: 'charsheet-stickman-body',
    refs: ['inputs/tpose-stickman.png', HEADS, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: four views of a stick figure in a T-pose, in one row. Image 2 shows the approved head of this character, the stickman hero of a side-scrolling brawler, from three angles. Image 3 is the approved 3D design of the whole character in its game pose. Use images 2 and 3 only for the design: the head, the rod limbs, the materials and the colours. Ignore their pose.

Edit image 1 into a T-pose character model sheet. Keep its composition unchanged. ${RODS} The two arms leave one point just under the head and point straight out sideways, level. The two legs leave one point at the bottom of the spine and run straight down to the ground, a little apart at the feet, like a narrow upside-down V. Every head stays where it is, with the same size, and becomes the approved head of image 2 seen from that view's angle. ${HEAD}
View 1 is seen from the front: the face looks at the camera. View 2 is turned 45 degrees toward the right. View 3 is a true profile facing the right edge of the picture: the head is the black shell, with the rim and a thin slice of the pale ball at its right edge and one eye just showing; the arms point at the camera and away from it, so only the round end of the near arm shows, on the spine just under the head; the two legs overlap. View 4 is seen from directly behind: the head is a plain black ball, with no face.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the feet.`,
  },
  {
    name: 'charsheet-stickman-head',
    refs: [HEADS, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 shows the approved head of the stickman, the hero of a side-scrolling brawler, from three angles. Image 2 is the approved 3D design of the whole character.

Make a model sheet of this exact head alone, enlarged, with no body: five orthographic views of the same head in one row, at the same scale, on one level, evenly spaced and not overlapping:
1. Front view, the face looking straight at the camera: a pale disc inside a black ring of even width.
2. Three-quarter view, turned 45 degrees toward the right.
3. Side view, true profile, the face pointing at the right edge of the picture: the black shell is a round ball, the rim stands at its right, and the pale ball bulges a little out of the opening. Exactly one eye shows, at the right edge.
4. Back view: a plain smooth black ball with no features and no opening.
5. View from directly above, looking down on the top of the head, the face pointing at the bottom edge of the picture: a black disc, with the rim and a thin crescent of the pale ball along its bottom edge.

${HEAD} A short stub of the thin black neck rod shows under the head in views 1 to 4. The stub is perfectly vertical in every view, pointing straight down from the middle of the underside of the shell. The head sits level in every view, not tilted. The design is identical in all five views.`,
  },
  {
    name: 'charsheet-stickman-joints',
    refs: [RENDER, TURNAROUND],
    aspect: '21:9',
    prompt: `
Image 1 is the approved 3D design of the stickman, the hero of a side-scrolling brawler: a figure made of thin round rods of satin-black rubber. Image 2 shows the same model from three angles.

Make a model sheet of the details of this character's body, enlarged many times, with no head: five orthographic views in one row, evenly spaced and not overlapping, all at the same scale. Every rod has the same thickness along its whole length and the same thickness in all five views.
1. The end of an arm: a short straight piece of rod that comes in level from the left and ends in a plain rounded tip. The tip is nowhere wider than the rod: the two edges of the rod stay parallel right up to the end, where a half circle of the rod's own width closes them, like the end of a capsule. There is no ball, no knob and no hand.
2. The end of a leg, standing on the ground: a short straight piece of rod that comes straight down from above and ends on the ground in the same capsule end, nowhere wider than the rod. There is no ball and no foot.
3. The elbow, bent at a right angle: two short pieces of rod that meet in one smoothly rounded corner, with no ball and no thickening at the bend.
4. The chest, seen from the front: the top of the vertical spine rod, with the two arm rods leaving it at the same point, one level to the left and one level to the right, and the short neck rod going straight up from that point. The rods merge smoothly. There are no shoulders and no ball at the joint.
5. The hips, seen from the front: the bottom of the vertical spine rod, where it splits into the two leg rods, which run down and a little apart like a narrow upside-down V. The rods merge smoothly, with no ball at the joint.`,
  },
  {
    // The game shows him from the side with his face to the camera: the head is
    // turned on the neck, as the sprite draws it. The turnaround's side view
    // drew the head in profile, which the approved render does not.
    name: 'charsheet-stickman-stance',
    refs: ['inputs/stance-stickman.png', SHEET('body'), RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: three views of a stick figure standing with one hand on his hip, in one row. Image 2 is the approved T-pose model sheet of this character, the stickman hero of a side-scrolling brawler, and image 3 the approved 3D design in this same standing pose. Use images 2 and 3 only for the design: the head, the rod limbs, the materials and the colours.

Edit image 1 into a model sheet of the standing pose. Keep its composition unchanged. Every black line stays exactly where it is, with the same length and the same angle, and becomes a thin round rod of satin charcoal-black rubber with a plain rounded tip, as thick as the limbs in image 2. Do not add shoulders, hands, fingers, feet or shoes. Every head stays where it is, with the same size and turned the same way as in image 1, and becomes the head of image 2. ${HEAD}
The body walks toward the right edge of the picture in view 1, but the head is turned on the neck to look at the camera.
View 1 is the game's side view: the body is in profile and the whole face shows, a pale disc inside the black ring, the eyes a little right of its middle. View 2 is the same figure turned 45 degrees toward the camera: the face is turned toward the left edge of the picture. View 3 is the figure seen from its front: the head is seen from its side, the black shell on the right and the rim and a slice of the pale ball at its left edge, with one eye showing.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the feet.`,
  },
];

export default { dir: '06-charsheets', style: 'e-modelsheet-stickman.txt', jobs } satisfies JobFile;
