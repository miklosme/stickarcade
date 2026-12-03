// Step 4: gameplay scenes. Image 1 is a frame of the current 2D game (built
// by tools/scene.ts); the cast sheet and the object renders follow so the
// characters and props in the scene match their approved designs.
import type { Job, JobFile } from '../tools/gen';

const CAST = 'renders/02-cast/cast--hero-ring-head.png';
const O = (n: string) => `renders/03-objects/${n}.png`;

const GROUND = 'renders/05-sheets/ground-section.png';

const world = `
The world, back to front, exactly as layered in image 1: a clear blue gradient sky with a soft glowing sun; a far row of pale green cypress trees; the tall red-brown wooden windmill with pink patched sails; a band of green hedges; the red barn at the right edge; golden-leaved trees with brown trunks; near green bushes; the grass the fighters stand on; and in the foreground the cut face of the ground. Build all of it as chunky stylized 3D scenery, like a diorama seen straight from the side.

Three things matter most:
- The ground is real 3D: a lip of chunky yellow-green grass tufts along the top edge, low enough that it never hides the fighters' feet, over a sculpted cut face of warm red-brown soil in chunky strata. The white patches in the soil of image 1 are pools of water, which the 3D version leaves out: no pools, no stones, nothing set into the soil. Its top edge stays at exactly the height of the grass line in image 1.
- Everything behind the fighters sits back in light atmospheric haze: the trees, windmill, hedges and barn are paler, cooler and less saturated than the fighters, and the tree crowns keep their golden colour but slightly muted. The thin black limbs of the stick figures must stand out clearly against whatever is behind them.
- The sun in the sky is the key light: every fighter and prop has a warm bright rim on the sun side and a soft contact shadow on the grass.`;

const rules = `
Re-create image 1 as the same game frame with 3D graphics in the style described above. This is a faithful re-render, not a new composition: every character and object stays at the same position, the same size, in the same pose and facing the same way as in image 1, because the gameplay is unchanged. Same straight side-on camera, same framing, same horizon. The scenery is fixed too: the windmill, the barn, the sun and every tree, hedge and cypress stay exactly where image 1 has them, at the same size; do not add, remove, move or enlarge any of them. Characters and props must look like their approved 3D designs in the other reference images; use those images for design only and add nothing from them that is not in image 1. No text, no HUD, no UI, no watermark.`;

const scene = (name: string, refs: string[], cast: string, extra = ''): Job => ({
  name,
  refs,
  aspect: '16:9',
  prompt: `${rules}\n${world}\n\n${cast}${extra}`,
});

// The approved action scene is passed to the other scenes so all three share
// one environment: same ground build, same haze, same light.
const LOOK = 'renders/04-scenes/scene-action.png';
const look = `

The reference image that shows a full 3D game scene with a crate falling above a punching stickman is an already approved frame of this same game. Match its rendering of the environment exactly: the same chunky grass-tuft lip and sculpted soil, the same soft haze over the background, the same sunlight and soft shadows, and no ink outlines. Take only the look from it; the content and layout of this frame come from image 1.`;

const action = `
In this frame, left to right: a wooden crate resting on the grass at the far left; the small black bean running to the right; the blue octopus dome, half sunk into the grass; a white first-aid health pick-up floating in the air with a soft glow; the hero stickman (pale cool-grey face in a thick black rim, deadpan eyes) throwing a straight punch to the right; a second wooden crate tumbling down through the air above him; the skeleton warrior facing left with his shield in front and his sword held low behind him; a white sheep leaping through the air at the upper right, facing left; and the top of a second blue octopus just emerging from the ground at the far right edge.`;

const burst = `
In this frame, left to right: at the far left edge a dead sheep lying flat in the grass, only a low white woolly lump with no eyes; a red letter-B bonus pick-up and a winged grey steel shield pick-up floating above the grass, each with a soft glow; a black mud splat on the soil face below the grass; the hero stickman (pale cool-grey face in a thick black rim, deadpan eyes; the face is light grey, never yellow or green) in the middle, kicking to the right; right of him a wooden crate bursting apart, with broken planks flying outward in all directions and soft, airy white dust puffs; a steel circular saw blade rolling on the grass just right of the burst; and another wooden crate tumbling at the far right in front of the barn.`;

const empty = `
This frame is the empty stage with no characters and no props: only the scenery.`;

export default {
  dir: '04-scenes',
  style: 'd-daylight.txt',
  jobs: [
    scene(
      'scene-action',
      ['inputs/scene-action.png', CAST, O('windmill'), O('barn'), O('powerup-hp'), GROUND],
      action,
    ),
    scene(
      'scene-crate-burst',
      [
        'inputs/scene-crate-burst.png',
        CAST,
        O('planks'),
        O('smoke'),
        O('powerup-wheel'),
        O('powerup-shield'),
        O('powerup-bonus'),
        LOOK,
      ],
      burst,
      look,
    ),
    scene('scene-environment', ['inputs/scene-environment.png', O('windmill'), O('barn'), LOOK], empty, look),
  ],
} satisfies JobFile;
