// Step 6c: the bean's character sheet. Like the warrior's (jobs-charsheets.ts),
// it shows the design of the approved render in 03-objects from the angles that
// render does not: the whole bean in a T-pose, its body alone, its hand and
// foot, and its open mouth.
//
// The poses come from diagrams (tools/tpose.ts bean), drawn from the stand
// sprite's outline, the rig's limb lengths and, for the bite, the jaw angles of
// the rig's bite frame 5. The T-pose held on the default Google model, unlike
// the warrior's; only the bite needs GPT Image (see that job).
//
// Inputs to build first:
//   bun concept-art/tools/tpose.ts bean
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-bean.ts   # run it until no job fails for a missing reference
//   bun concept-art/tools/charsheet.ts bean
import type { Job, JobFile } from '../tools/gen';

const RENDER = 'renders/03-objects/bean.png';
const TURNAROUND = 'renders/05-sheets/turnaround-bean.png';
const SHEET = (n: string) => `renders/06-charsheets/charsheet-bean-${n}.png`;
const GPT = { model: 'openai/gpt-image-2.6-sunburst', api: 'generateImage' } as const;

const BEAN = `The body is one smooth, plump, satin charcoal-black bean, about one and two thirds times as tall as it is wide and as deep as it is wide, with a rounded top that tapers a little and a rounded bottom. Its only features are two small glossy black bead eyes on its front, a third of the way down from the top. It has no mouth, no nose, no neck and no clothes.`;
const LIMBS = `The arms and the legs are thin black rubber wires, about one tenth of the body's width, of the same thickness along their whole length. Each arm ends in a tiny mitten hand with a thumb, and each leg in a small flat foot. No thick arms, no fists, no boots, no muscles, no visible elbows or knees.`;

const jobs: Job[] = [
  {
    name: 'charsheet-bean-body',
    refs: ['inputs/tpose-bean.png', TURNAROUND, RENDER, SHEET('limbs')],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: four views of a small bean-shaped creature in a T-pose, in one row. Image 2 shows the approved 3D design of this character, the bean from a side-scrolling brawler, from three angles, and image 3 the same design in its game pose. Image 4 shows its hand and its foot enlarged. Use images 2, 3 and 4 only for the design: the surface of the body, the eyes, the hands, the feet, the materials and the colours. Ignore their pose and their proportions.

Edit image 1 into a T-pose character model sheet. Keep its composition unchanged: every body stays where it is, with the same size and the same outline, and becomes a smooth rounded body in the material of image 2. ${BEAN} Every black line stays exactly where it is, with the same length, the same angle and the same perfect straightness, and becomes a thin round wire of satin black rubber: the arms point straight out sideways, level, and the legs point straight down, vertical and parallel, not splayed and not bent. ${LIMBS} The legs are very short, as in image 1: the underside of the body is only one fifth of the body's height above the ground, and each leg is less than half as long as an arm. Each hand is the mitten of image 4, held flat with the thumb pointing up: one rounded pad and one thumb, with no separate fingers. Each foot is the flat pad of image 4 and points forward, the way the character faces.
View 1 is seen from the front: both eyes look at the camera. View 2 is turned 45 degrees toward the right. View 3 is a true profile facing the right edge of the picture: one eye shows at the front edge, the near arm points straight at the camera and shows as the round end of the wire with its hand, and the two legs overlap. View 4 is seen from directly behind: no eyes.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the feet.`,
  },
  {
    name: 'charsheet-bean-torso',
    refs: [TURNAROUND, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 shows the approved 3D design of the bean, a small bean-shaped creature from a side-scrolling brawler, from three angles. Image 2 is the same design in its game pose.

Make a model sheet of this exact body alone, enlarged, with no arms and no legs: five orthographic views of the same body in one row, at the same scale, standing upright on one level, evenly spaced and not overlapping:
1. Front view, both eyes looking straight at the camera.
2. Three-quarter view, turned 45 degrees toward the right.
3. Side view, true profile, the face pointing at the right edge of the picture: exactly one eye shows, at the front edge.
4. Back view, smooth, with no features.
5. View from directly above, looking down on the top of the body: a round outline, the two eyes just visible at its front edge.

${BEAN} Where each limb would attach there is nothing: the surface is closed and smooth. In the side view the back is evenly rounded and the front is flatter, almost a straight vertical line with a very slight hollow at half height, like a kidney bean. The design is identical in all five views.`,
  },
  {
    name: 'charsheet-bean-limbs',
    refs: [TURNAROUND, RENDER],
    aspect: '21:9',
    prompt: `
Image 1 shows the approved 3D design of the bean, a small bean-shaped creature from a side-scrolling brawler, from three angles. Image 2 is the same design in its game pose.

Make a model sheet of this character's hand and foot alone, enlarged many times, with no body: five orthographic views in one row, evenly spaced and not overlapping, all at the same scale.

The hand, at the end of a short straight piece of the arm wire that comes in level from the left, three views:
1. Seen from the back of the hand.
2. Seen from the palm.
3. Seen from the thumb side, edge-on, showing how thick the hand is.
It is the hand of image 1: a tiny rounded mitten of the same satin black rubber as the wire, about three times as wide as the wire, with one short stubby thumb and no separate fingers. The palm is flat and open.

The foot, at the end of a short straight piece of the leg wire that comes straight down from above, two views:
4. Side view, the toe pointing at the right edge of the picture.
5. Seen from directly above, the toe pointing at the right edge of the picture.
It is the foot of image 1: the wire turns forward at the ankle into a small flat rounded pad, about four times as long as the wire is thick and twice as wide as the wire, with a flat sole and a rounded toe. No toes, no heel, no shoe.

${LIMBS}`,
  },
  {
    // No approved render shows the mouth: the sprite draws it as a wedge cut
    // out of the silhouette (s_bean_bite frames 4 and 5). Its inside is a
    // design made here, for the user to judge.
    //
    // The pose is a diagram too (inputs/bite-bean.png), and this step runs on
    // GPT Image, the fallback AGENTS.md allows: Nano Banana opened the mouth
    // but left the body upright, both when asked in words to lean it forward
    // and when given the diagram to edit. GPT Image keeps the diagram's lean.
    name: 'charsheet-bean-bite',
    ...GPT,
    refs: ['inputs/bite-bean.png', SHEET('body')],
    aspect: '21:9',
    prompt: `
Image 1 is a pose diagram: four views of a small bean-shaped creature biting, in one row (front, three-quarter, side, back). Its body leans forward over its feet into the bite, and its mouth is wide open: the body is cut in two at half height and the top half is hinged open like a lid. Image 2 is the approved model sheet of this character, the bean from a side-scrolling brawler, with its mouth closed. Use image 2 only for the design: the smooth rounded surface of the body, the eyes, the hands, the feet, the materials and the colours. Ignore its pose.

Edit image 1 into a model sheet of the bite. Keep its composition unchanged: every body stays where it is, with the same size, the same lean and the same open mouth, and becomes the smooth, plump, satin charcoal-black body of image 2 with its two small glossy black bead eyes. Every black line stays exactly where it is, with the same length and the same angle, and becomes the thin black rubber wire of image 2, each arm ending in the mitten hand of image 2 and each leg in its small flat foot. The feet stay flat on the ground.
The mouth: its two rims are smooth and rounded, with no lips and no teeth. Every red area of image 1 stays red and becomes the inside of the mouth: one smooth hollow in a saturated warm red, darker toward the throat, with one rounded pink tongue lying on the bottom half. No teeth, no fangs, no uvula, no saliva.
View 3 is a true profile facing the right edge of the picture: keep its wedge-shaped gap exactly as drawn, open toward the right, its corner at the middle of the body, the lower jaw pointing forward and a little down, the upper jaw forward and up, the whole body leaning toward the right. View 4 is seen from directly behind: no mouth and no eyes show.
Replace the flat backdrop with a plain light-grey studio backdrop and add a faint contact shadow under the feet.`,
  },
];

export default { dir: '06-charsheets', style: 'e-modelsheet-bean.txt', jobs } satisfies JobFile;
