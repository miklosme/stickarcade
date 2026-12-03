// Step 5: modelling sheets. The game only ever shows the side view, so each
// skeleton-driven character (and the crate) gets a turnaround built from its
// approved render, to pin down depth and the parts that the side view hides.
// Also the ground cross-section and a material board.
import type { Job, JobFile } from '../tools/gen';

const O = (n: string) => `renders/03-objects/${n}.png`;

const turn = (name: string, who: string, notes: string): Job => ({
  name: `turnaround-${name}`,
  refs: [O(name), `inputs/obj-${name}.png`],
  aspect: '16:9',
  prompt: `
Image 1 is the approved 3D model of ${who} from a side-scrolling brawler, seen from the side as the game shows it. Image 2 is its original 2D sprite.

Make a character turnaround sheet of this exact model for a 3D modeller: three views of the same character in the same neutral pose, in one row, at the same scale, feet on one shared ground line. Left: the game view, identical to image 1. Middle: the same character turned 45 degrees further toward the camera. Right: the front view, facing the camera squarely. The character turns the same way from one view to the next, like three stops of one turntable rotation. The design, colours, materials and proportions are identical in all three views; only the viewing angle changes. ${notes}

Orthographic camera, even bright daytime studio lighting, plain soft pale-sky to warm-cream backdrop, soft contact shadows. No text, no labels, no arrows, no UI, no watermark.`,
});

export default {
  dir: '05-sheets',
  style: 'd-daylight.txt',
  jobs: [
    turn(
      'stickman',
      'the hero, a black stickman',
      'His limbs are thin round satin-black rods in every view. His head is a pale cool-grey ball held inside a thick black ring: from the front the ring is seen edge-on as a black band around a sphere, and the face with its two half-closed eyelid lines sits on the side he is facing.',
    ),
    turn(
      'warrior',
      'the skeleton warrior, a black stick figure with a skull head, a broadsword and a kite shield',
      'The views must show how thick the skull, the sword blade and the shield are: the shield is a gently curved steel plate, the sword a flat broad blade. Thin round satin-black rods for limbs in every view.',
    ),
    {
      // The bean keeps drifting to thick mascot limbs when enlarged, so its
      // sheet starts from the crop of the cast-sheet bean, which has them right.
      name: 'turnaround-bean',
      refs: ['inputs/ref-cast-bean.png', 'inputs/obj-bean.png'],
      aspect: '16:9',
      prompt: `
Image 1 is a small, blurry crop of the approved 3D model of the bean, a little black bean-shaped creature from a side-scrolling brawler. Image 2 is its original 2D sprite: note how thin its arms and legs are.

Make a character turnaround sheet of this exact model for a 3D modeller: three views in one row, at the same scale, feet on one shared ground line. Left: the game view, as in image 1. Middle: the same character turned 45 degrees. Right: turned 90 degrees, seen from its narrow side. The body is a plump rounded satin-black bean, deeper than a disc, with a cool rim light and two tiny eye glints. In every view the arms and legs are thin black wires, as thin as the lines in image 2, about one tenth of the body's width, with a clear gap between each arm and the body, ending in tiny hands and small flat feet. Thin wire limbs are the most important thing in this picture: no thick arms, no fists, no boots, no muscles.

Orthographic camera, even bright daytime studio lighting, plain soft pale-sky to warm-cream backdrop, soft contact shadows. No text, no labels, no arrows, no UI, no watermark.`,
    },
    turn(
      'sheep',
      'the sheep, a white woolly ball with a black wedge muzzle and four thin black legs',
      'The views must show the wool as a rounded ball of large lobes, the wedge head with two small ears, and where the four thin legs attach under the body.',
    ),
    turn(
      'octopus',
      'the octopus, a glossy blue dome that rises out of the ground',
      'The dome is round in plan, like a thimble, with a flat base on the ground, opaque glossy blue in every view. It has exactly two small white eyes with black pupils, fixed on its front like a face, level with each other and set wide apart. In the left view (the game view) the body faces right, so the near eye sits on the visible side and the far eye just pokes past the right edge, as in image 1. In the middle view both eyes are visible, shifted toward the right half. In the right view the face looks straight at the camera with the two eyes symmetric left and right of centre. The eyes never change place on the body between views.',
    ),
    turn(
      'crate',
      'a wooden crate',
      'The views must show that the crate is a cube with the same bevelled frame and X brace on every face.',
    ),
    {
      name: 'ground-section',
      refs: ['inputs/ref-ground.png', 'renders/03-objects/crate.png'],
      aspect: '16:9',
      prompt: `
Image 1 is the ground of a 2D side-scrolling game: a strip of bright yellow-green grass on top of the cut face of the earth, red-brown soil in darker layers. Its flat white patches are pools of water, which the 3D version leaves out. Image 2 is an approved 3D prop from the same game, for style only.

Render this ground as a 3D game environment piece in the style described above, seen straight from the side like a slice through the earth: on top, a lip of chunky stylized grass tufts in fresh yellow-green that slightly overhangs the edge; below it, the cut soil face sculpted in two or three chunky strata of warm red-brown, darker toward the bottom. Leave out the white patches of image 1: no pools, no stones, nothing set into the soil. Broad sculpted shapes, no fine noise. The piece runs the full width of the frame as one continuous strip, like a tileable platform, lit by warm sun from the upper right with a soft shadow under the grass lip. Pale sky above. No characters, no props, no text, no watermark.`,
    },
    {
      name: 'material-board',
      refs: ['renders/02-cast/cast--hero-ring-head.png', 'renders/03-objects/powerup-wheel.png'],
      aspect: '16:9',
      prompt: `
Images 1 and 2 show the approved 3D look of a game's cast and props.

Make a material board for the 3D artist: eight spheres of equal size in one row on a plain soft pale backdrop, each a sample of one material exactly as it appears in the reference images, under the same bright daytime lighting (warm key, cool fill, rim light). Left to right: satin charcoal-black rubber (the stick figures and the bean); pale cool-grey matte face (the hero's head); matte ivory bone (the skull); semi-gloss cool grey steel with a bright edge highlight (sword, shield, saw blade); matte ivory wool in large soft lobes (the sheep); warm painted wood with broad grain (the crate); opaque glossy saturated blue (the octopus); glossy red (the bonus letter and the health cross). No text, no labels, no watermark.`,
    },
  ],
} satisfies JobFile;
