// Step 6: character sheets. The turnarounds of step 5 turn the game pose, which
// hides the limbs behind the gear and behind each other. A character sheet
// shows one character alone in a neutral pose from the front, the side and the
// back, and its head and gear as separate objects, so every part can be
// modelled from views that show it whole. The design is the approved render in
// 03-objects; these sheets only show it from the angles it does not.
//
// The pose comes from a diagram (tools/tpose.ts), because Nano Banana keeps the
// hunch of the game pose however the prompt asks for straight limbs. GPT Image
// follows the diagram line for line but simplifies the skull, so the body
// sheets take two steps: GPT Image turns the diagram into the 3D figure
// (`-pose`), then Nano Banana replaces its skulls with the approved one.
//
// Inputs to build first:
//   bun concept-art/tools/tpose.ts
//   bun concept-art/tools/crop.ts concept-art/renders/05-sheets/turnaround-warrior.png \
//     concept-art/inputs/ref-warrior-skulls.png 240 40 1000 200 2   # the three skulls of the turnaround
import type { Job, JobFile } from '../tools/gen';

const RENDER = 'renders/03-objects/warrior.png';
const TURNAROUND = 'renders/05-sheets/turnaround-warrior.png';
const SKULLS = 'inputs/ref-warrior-skulls.png';
const SHEET = (n: string) => `renders/06-charsheets/charsheet-warrior-${n}.png`;
const GPT = { model: 'openai/gpt-image-2.6-sunburst', api: 'generateImage' } as const;

const SKULL = `The approved skull is not a plain ball: it is a wide matte ivory dome that narrows below the eye sockets into a short upper jaw, with two large dark round eye sockets, a small nose hole and a row of four or five blocky teeth along its bottom edge. It has no lower jaw and is not anatomical.`;
const RODS = `Every black line stays exactly where it is, with the same length, the same angle and the same perfect straightness, and becomes a round rod of satin charcoal-black rubber with a plain rounded tip, as thick as the limbs in image 3. Do not bend or curve any line and do not add knees, elbows, shoulders, hands or feet.`;

const jobs: Job[] = [
  {
    name: 'charsheet-warrior-pose',
    ...GPT,
    refs: ['inputs/tpose-warrior.png', SKULLS, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: four views of a stick figure in a T-pose, in one row. Image 2 shows the approved skull of this character, the skeleton warrior from a side-scrolling brawler, from three angles. Image 3 is the approved 3D design of the whole character in its game pose. Use images 2 and 3 only for the design: the skull, the rod limbs, the materials and the colours. Ignore their pose, the sword and the shield.

Edit image 1 into a T-pose character model sheet. Keep its composition unchanged. ${RODS} Every disc stays where it is and becomes the approved skull of image 2, copied faithfully and seen from that view's angle: view 1 from the front, view 2 turned 45 degrees, view 3 in true profile facing the right edge of the picture, view 4 from directly behind as a smooth dome with no face. ${SKULL} Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the feet.`,
  },
  {
    name: 'charsheet-warrior-body',
    refs: [SHEET('pose'), SKULLS, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a T-pose model sheet of a stick-figure character: four views in one row. Its pose and its black rods are correct, but its skulls are not the approved design. Image 2 shows the approved skull of this character from three angles, and image 3 the approved 3D design of the whole character in another pose.

Edit image 1. Replace only the four skulls with the approved skull of image 2, each seen from its view's angle: view 1 from the front, view 2 turned 45 degrees, view 3 in true profile facing the right edge of the picture, view 4 from directly behind as a smooth dome with no face. ${SKULL} Each skull keeps the position and the size of the skull it replaces and sits level on top of the spine. Change nothing else: every rod stays exactly where it is, perfectly straight and as thick as it is, and the backdrop, the lighting and the layout stay as they are.`,
  },
  {
    name: 'charsheet-warrior-head',
    refs: [SKULLS, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 shows the approved skull of the skeleton warrior, a character from a side-scrolling brawler, from three angles. Image 2 is the approved 3D design of the whole character.

Make a model sheet of this exact skull alone, enlarged, with no body: five orthographic views of the same skull in one row, at the same scale, on one level, evenly spaced and not overlapping:
1. Front view, the face looking straight at the camera.
2. Three-quarter view, turned 45 degrees.
3. Side view, true profile, the face pointing at the right edge of the picture.
4. Back view, a smooth dome with no features.
5. View from directly below, showing the flat underside, the arc of the teeth along its front edge and the round hole where the neck rod plugs in. The hole sits behind the centre of the underside, a third of the way toward the back.

${SKULL} No cheekbones, no cracks, no brow ridge. The skull sits level in every view, not tilted. A short stub of the thin black neck rod shows under the skull in views 1 to 4. The stub is perfectly vertical in every view, pointing straight down, never slanted, and it leaves the skull behind the teeth, toward the back of the underside. View 3 is an exact profile: only one eye socket is visible. The design is identical in all five views.`,
  },
  {
    name: 'charsheet-warrior-gear',
    refs: [RENDER, TURNAROUND],
    aspect: '21:9',
    prompt: `
Image 1 is the approved 3D design of the skeleton warrior from a side-scrolling brawler: a black stick figure with a skull head, a broadsword and a kite shield. Image 2 shows the same model from three angles.

Make a model sheet of this character's two pieces of gear alone, exactly as designed in image 1, with no character and no hands: five orthographic views in one row, evenly spaced and not overlapping, both objects at the same scale they have in image 1. The shield is the taller of the two: the whole sword, pommel to tip, is four fifths as long as the shield is tall.

The sword, standing upright with its tip down, two views:
1. Flat view, showing the full width of the broad blade.
2. Edge view, the same sword turned 90 degrees about its length, showing how thin the blade is and how thick the crossguard and the pommel are.
It is the sword of image 1: a short dark grip, a ball pommel, a thick straight crossguard, and a broad flat blade of the same width along its whole length that ends in a blunt angled tip. Cool steel with a bright bevelled edge.

The shield, standing upright with its point down, three views:
3. Front view, the outer face.
4. Side view, turned 90 degrees, showing its thickness and its gentle curve.
5. Back view, the inner face, with one dark arm strap and one grip handle.
It is the shield of image 1: a tall narrow kite shape with a notched top edge, a raised rim and a smooth plain face. The outer face is one smooth continuous surface, with no ridge, crease, fold or line down its middle. The plate is bent only from side to side, like a piece cut from the wall of a wide upright cylinder, so in the side view its front and back edges are straight vertical lines: it does not bow from top to bottom. The sword's blade ends in the blunt slanted tip of image 1, cut at an angle, not a symmetric point.`,
  },
  {
    name: 'charsheet-warrior-armed-pose',
    ...GPT,
    refs: ['inputs/apose-warrior.png', SHEET('gear'), RENDER, SHEET('body')],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: three views of a stick figure standing in a relaxed A-pose, in one row. Image 2 is the model sheet of this character's sword and shield. Image 3 is the approved 3D design of the character, the skeleton warrior from a side-scrolling brawler, in its game pose. Image 4 is its T-pose model sheet. Use images 2, 3 and 4 only for the design. Ignore the pose of image 3.

Edit image 1 into a model sheet that shows how this character carries its gear. Keep its composition unchanged. ${RODS} Every disc stays where it is and becomes the skull of image 4 seen from that view's angle: view 1 from the front, view 2 in true profile facing the right edge of the picture, view 3 from directly behind as a smooth dome with no face.

Then add the gear of image 2, the same in all three views. The end of his right arm holds the sword by its grip, the blade pointing down and outward, away from the body. His left forearm carries the shield, strapped to the outside of the arm, upright with its point down, its top level with his neck.
View 1, from the front: the sword is on the left of the picture and the shield on the right, showing its outer face.
View 2, in profile, seen from his right side: the sword arm is nearest the camera and the shield is on the far side of the body, seen edge-on behind the spine.
View 3, from behind: the sword is on the right of the picture and the shield on the left, showing its inner face with the strap around the forearm.

Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the feet.`,
  },
  {
    name: 'charsheet-warrior-armed',
    refs: [SHEET('armed-pose'), SKULLS, SHEET('gear'), RENDER],
    aspect: '21:9',
    prompt: `
Image 1 is a model sheet of a stick-figure character carrying a sword and a shield: three views in one row. Its pose, its black rods and the placement of the gear are correct, but the skulls and the gear are not the approved design. Image 2 shows the approved skull from three angles, image 3 the approved sword and shield, and image 4 the approved 3D design of the whole character in another pose.

Edit image 1. Replace the three skulls with the approved skull of image 2, each seen from its view's angle: view 1 from the front, view 2 in true profile facing the right edge of the picture, view 3 from directly behind as a smooth dome with no face. ${SKULL} Each skull keeps the position and the size of the skull it replaces. Make the sword match the sword of image 3 exactly, in the place, size and angle it has now. Replace the small shield with the shield of image 3, which is much taller and narrower: a tall kite shield that reaches from the level of his neck down to just above the ground, still carried on the same forearm, upright with its point down, in all three views (outer face in view 1, edge-on in view 2, inner face with the arm strap in view 3). Change nothing else: every rod stays exactly where it is, perfectly straight and as thick as it is, and the backdrop, the lighting and the layout stay as they are.`,
  },
];

export default { dir: '06-charsheets', style: 'e-modelsheet.txt', jobs } satisfies JobFile;
