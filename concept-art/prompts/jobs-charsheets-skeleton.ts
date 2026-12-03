// Step 6b: the warrior's character sheet with a skeleton body. The user asked
// for the skeleton warrior to have a body of bones, not the black stick body of
// the approved render, keeping the skull, the gear and the T-pose.
//
// Each job edits a render of jobs-charsheets.ts, so whatever the user did not
// ask to change carries over:
// - body: the stick body becomes bones; the armed view reads the skeleton
//   T-pose render for the bone design.
// - head: the black neck rod under the skull becomes a stub of bone vertebrae.
// - gear: the shield becomes left-right symmetric and keeps one handle on its
//   back (the user asked for both); the sword is unchanged.
// - armed: the armed skeleton render, edited again to carry the new shield. It
//   is a separate job because it reads the gear render, which comes later.
//
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-skeleton.ts   # run it until no job fails for a missing reference
//   bun concept-art/tools/charsheet.ts skeleton
import type { Job, JobFile } from '../tools/gen';

const SKULLS = 'inputs/ref-warrior-skulls.png';
const SHEET = (n: string) => `renders/06-charsheets/charsheet-warrior-${n}.png`;

const BONES = `The body becomes a cartoon skeleton made of the same matte ivory bone as the skull, in the same chunky, smooth, toy-like style: no cracks, no anatomical detail. Every limb keeps exactly the position, length and angle of the black rod it replaces, so the figure stays as tall, slim and straight-limbed as before:
- The spine becomes a column of small rounded vertebrae from the base of the skull down to the hips.
- A small simple rib cage of three or four curved ribs on each side hangs from the top of the spine, no wider than a third of the distance between the shoulders.
- A small rounded pelvis sits where the legs meet the spine.
- Each arm is an upper-arm bone and a forearm bone, meeting at a small round elbow knob halfway along the arm, and ends in a small bony hand of three stubby fingers.
- Each leg is a thigh bone and a shin bone, meeting at a small round knee knob halfway down the leg, and ends in a small flat bony foot.
- Each bone is a slim straight shaft, a little thicker than the black rod it replaces, that swells into rounded knobs at both ends, like a cartoon dog bone.
No black rods remain anywhere.`;

const jobs: Job[] = [
  {
    name: 'charsheet-warrior-skeleton-body',
    refs: [SHEET('body'), SKULLS],
    aspect: '21:9',
    prompt: `
Image 1 is the approved T-pose model sheet of the skeleton warrior, a character from a side-scrolling brawler: four views in one row (front, three-quarter, side, back). Its skulls, its pose and its layout are correct, but its body is a black stick figure, and it must become a skeleton. Image 2 shows the approved skull from three angles, for the bone material.

Edit image 1. ${BONES} In the side view the rib cage is seen in profile and the arms point straight at the camera, hidden behind the body as they are now. In the back view the ribs are seen from behind. Keep the four skulls exactly as they are, in the same place and size, each now sitting on the top vertebra. Change nothing else: the backdrop, the lighting, the spacing and the layout stay as they are.`,
  },
  {
    name: 'charsheet-warrior-skeleton-armed',
    refs: [SHEET('armed'), SHEET('skeleton-body'), SHEET('gear')],
    aspect: '21:9',
    prompt: `
Image 1 is the approved model sheet of the skeleton warrior carrying its sword and shield: three views in one row (front, side, back). Its skulls, its gear, its pose and its layout are correct, but its body is a black stick figure, and it must become a skeleton. Image 2 is the same character's T-pose model sheet with the approved skeleton body: copy that bone design exactly. Image 3 shows the sword and the shield alone.

Edit image 1. ${BONES} The right hand's bony fingers close around the sword's grip. The left forearm still carries the shield on its strap, so where the shield covers the body the bones stay hidden behind it. Keep the skulls, the sword and the shield exactly as they are, in the same place, size and angle. Change nothing else: the backdrop, the lighting, the spacing and the layout stay as they are.`,
  },
  {
    name: 'charsheet-warrior-skeleton-head',
    refs: [SHEET('head'), SHEET('skeleton-body')],
    aspect: '21:9',
    prompt: `
Image 1 is the approved model sheet of the skeleton warrior's skull alone: five views in one row (front, three-quarter, side, back, and from directly below). Image 2 shows the same character's skeleton body, for the bone design of its neck.

Edit image 1. In views 1 to 4 the short black rod under each skull goes, and in its place, in the same spot and pointing straight down, is a short stub of the neck from image 2: two or three small rounded vertebrae of the same matte ivory bone as the skull, as long as the black rod was. Change nothing else: the five skulls, the hole in the underside in view 5, the backdrop, the lighting and the layout stay exactly as they are. No black rod remains anywhere.`,
  },
  {
    name: 'charsheet-warrior-skeleton-gear',
    refs: [SHEET('gear')],
    aspect: '21:9',
    prompt: `
Image 1 is the approved model sheet of the skeleton warrior's sword and shield: five views in one row (sword flat, sword edge, shield front, shield side, shield back).

Edit image 1. Leave the two sword views exactly as they are. Make the shield perfectly left-right symmetric about a vertical centre line in its front and back views: the two horns of the notched top edge are mirror images of each other, the same height and the same shape, with the notch exactly in the middle, the two sides curve down identically, and the point at the bottom sits exactly on the centre line. Keep its size, its outline style, its raised rim, its smooth plain face and its steel material. On the back view, the inner face carries only one handle: a single dark grip handle, upright, in the middle of the shield. Remove the second strap. The side view stays a thin edge-on shield of the same thickness. Change nothing else: the backdrop, the lighting and the layout stay as they are.`,
  },
  {
    name: 'charsheet-warrior-skeleton-armed-shield',
    refs: [SHEET('skeleton-armed'), SHEET('skeleton-gear')],
    aspect: '21:9',
    prompt: `
Image 1 is the approved model sheet of the skeleton warrior carrying its sword and shield: three views in one row (front, side, back). Image 2 shows the approved sword and shield alone; its shield is the correct design.

Edit image 1. Replace the shield with the shield of image 2 in all three views, in the same place and size, standing upright, not tilted: perfectly left-right symmetric, its top edge with two equally tall horns at the corners and a third small point in the middle, exactly as in image 2, and the point at the bottom on its centre line. The shield in image 1 is lopsided, with one corner lower than the other: that is wrong, both top corners are at the same height. In the back view its inner face has only one handle, a single upright grip in the middle, and the left skeleton hand holds that grip; there is no strap around the forearm. Change nothing else: the skeleton, the skulls, the sword, the backdrop, the lighting and the layout stay exactly as they are.`,
  },
];

export default { dir: '06-charsheets', style: 'e-modelsheet-skeleton.txt', jobs } satisfies JobFile;
