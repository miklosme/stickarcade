// Step 3: one concept render per game object. Image 1 is the object's
// original sprite; image 2 is the approved cast sheet, passed for style only.
import type { Job, JobFile } from '../tools/gen';

const CAST = 'renders/02-cast/cast--hero-ring-head.png';

const frame = (what: string, extra = '') => `
Image 1 is the original 2D sprite of ${what} from a side-scrolling brawler. Image 2 is the approved 3D look of the game's cast: match its materials, lighting, colour and level of detail, but do not copy any of its characters into this picture.

Render only the subject of image 1 as a 3D model in the style described above. Keep its silhouette, proportions, pose and facing direction exactly as in image 1: the game's hitboxes depend on them. ${extra}

Camera: straight side-on, orthographic, like a 2D side-scroller built in 3D. The subject is alone, centred, filling about two thirds of the frame. Backdrop: plain, bright, soft pale-sky to warm-cream studio gradient with a soft contact shadow. No text, no labels, no UI, no watermark.`;

const obj = (name: string, what: string, extra = ''): Job => ({
  name,
  refs: [`inputs/obj-${name}.png`, CAST],
  prompt: frame(what, extra),
});

export default {
  dir: '03-objects',
  style: 'd-daylight.txt',
  jobs: [
    obj(
      'stickman',
      'the hero, a tall black stickman standing with one hand on his hip',
      'He stays a stick figure: thin round satin-black rods for limbs with clear gaps between arms, torso and legs, no clothes, no muscles. His head is a pale off-white ball wrapped in a thick black rim, like the outlined circle of the drawing, with two short black half-closed eyelid lines: deadpan and unimpressed.',
    ),
    obj(
      'warrior',
      'the skeleton warrior, a black stick figure with a white skull head, holding a broadsword low in one hand and a tall kite shield in the other',
      'Thin round satin-black rods for limbs. The head is a simple round ivory skull with two dark eye sockets and a short row of teeth along the bottom edge, not an anatomical skull. The sword keeps its broad blade and blunt angled tip, the shield its tall kite shape with the notched top; both are cool steel with a bright bevelled edge.',
    ),
    obj(
      'octopus',
      'the octopus, a blue dome-shaped blob that rises straight out of the ground',
      'An upright dome with straight vertical sides and a flat base where it meets the ground, no flared skirt, no visible tentacles. Glossy jelly-like saturated blue with a broad highlight. Opaque, not transparent. Two small eyes, each a plain matte white ball with a small black pupil dot, with no rim, ring or socket around it, placed off-centre exactly as in image 1.',
    ),
    {
      name: 'octopus-tentacle',
      refs: ['inputs/obj-octopus-tentacle.png', 'renders/03-objects/octopus.png'],
      prompt: `
Image 1 is the original 2D sprite of the octopus attacking, from a side-scrolling brawler: the blue dome blob with one long tentacle that has burst out of the ground beside it and curls over at the top. Image 2 is the approved 3D model of the same octopus at rest.

Render the attack pose of image 1 using the exact 3D character of image 2: the same opaque glossy saturated blue (not transparent, not glass), the same straight-sided dome with a flat base, the same two small plain white eyes with black pupil dots in the same off-centre places. Add the tentacle as a separate tapering limb of the same opaque blue coming out of the ground next to the body, thick at the base, pointed at the tip, curling over exactly as in image 1. Keep the size relation between body and tentacle from image 1.

Camera: straight side-on, orthographic. Body and tentacle together fill about two thirds of the frame. Backdrop: plain, bright, soft pale-sky to warm-cream studio gradient with a soft contact shadow. No text, no labels, no UI, no watermark.`,
    },
    {
      name: 'bean',
      refs: ['inputs/ref-cast-bean.png', 'inputs/obj-bean.png'],
      prompt: `
Image 1 is a small, blurry crop of the approved 3D model of the bean, a little black bean-shaped creature from a side-scrolling brawler. Image 2 is its original 2D sprite.

Re-render the character of image 1 large and sharp, with the identical design: a small tapered satin-black bean body with one broad soft highlight and a cool rim light along its edge, two tiny eye glints, no mouth. Its arms and legs are thin black wires, as thin as the lines in image 2, about one tenth of the body's width, bent as in image 2, with a clear gap between each arm and the body, ending in tiny hands and small flat feet. Thin wire limbs are the most important thing in this picture: no thick arms, no fists, no boots, no muscles.

Camera: straight side-on, orthographic. The bean is alone, centred, filling about two thirds of the frame. Backdrop: plain, bright, soft pale-sky to warm-cream studio gradient with a soft contact shadow. No text, no labels, no UI, no watermark.`,
    },
    obj(
      'sheep',
      'the sheep, a round white woolly body with a wedge-shaped black muzzle and four slim black legs',
      'The wool is a few large soft ivory lobes following the scalloped outline of the drawing, not fine fur. The head is a smooth black wedge. The legs stay thin black rods.',
    ),
    obj(
      'crate',
      'a wooden crate that falls from the sky and can be smashed',
      'Square and chunky with a bevelled frame, recessed boards, and a bold X of two braces that are lighter than the boards behind them. Warm painted wood with broad grain.',
    ),
    obj(
      'planks',
      'four broken wooden planks, the debris of a smashed crate',
      'Four separate pieces laid out as in image 1, two above and two below, large in the frame: two long planks, one short pointed splinter and one wide board, each a thick chunky board with bevelled edges and a snapped, jagged end. Same warm painted wood as the crate in image 2.',
    ),
    obj(
      'smoke',
      'three stages of a dust puff that appears when a crate smashes: a small puff, a big puff, and the puff breaking apart',
      'Each puff is a few broad, soft-edged white billows with faint grey shading and small wisps at the edge, light and airy like dust, clearly softer and less solid than sheep wool. No outline. Show the three stages left to right as in image 1.',
    ),
    obj(
      'powerup-hp',
      'a health pick-up: a white first-aid box with a red cross on its face',
      'A chunky rounded white box with a dark rim, slightly glossy and perfectly clean (no dirt, stains or smudges), with a bold red cross inset on the front face. It floats just above the ground with a soft warm glow behind it.',
    ),
    obj(
      'powerup-shield',
      'an invincibility pick-up: a small steel shield with a pair of white feathered wings',
      'A chunky cool grey steel heater shield (grey, not blue) with a bright bevelled edge, one large raised exclamation mark (a vertical bar above a dot) embossed in lighter steel on the right half of its face, where image 1 shows it, and two small white wings spread from its sides, each wing a few large soft feathers. It floats just above the ground with a soft pale glow behind it.',
    ),
    obj(
      'powerup-bonus',
      'a score-bonus pick-up: a chunky red capital letter B',
      'Model the letter B itself as a thick, extruded, bevelled, glossy red 3D object with a darker red side, like a collectable token, keeping the hand-drawn wobbly shape of the letter. No black outline and no painted edge lines on it. It floats just above the ground with a soft warm glow behind it. The letter B is the object; add no other text.',
    ),
    obj(
      'powerup-wheel',
      'a weapon pick-up: a circular saw blade with a short wooden axle through its hub',
      'A thick cool-steel disc with a ring of chunky pointed teeth, a darker hub, and a short wooden handle through the centre. Bright bevelled edges on the teeth.',
    ),
    obj(
      'windmill',
      'a background building: a tall wooden windmill tower with four sails',
      'A tapering dark red-brown plank tower with two small arched windows, and a hub carrying four wooden sail arms, each with a pale pink patched cloth sail. Keep the sails at the angle shown. Chunky and slightly crooked, hand-built.',
    ),
    obj(
      'barn',
      'a background building: a red wooden barn with a pitched red roof, white trim and a small lean-to',
      'Chunky red plank walls, white corner posts and a white X brace on the big door, a dark hayloft opening with yellow straw poking out, a pitched red roof. Keep the three-quarter angle of the drawing. Slightly crooked, hand-built.',
    ),
    obj(
      'sun',
      'the sun in the sky: a soft white-yellow disc glowing through haze',
      'A bright warm sun disc with a wide soft glow and a gentle gradient sky around it, as it would appear behind a 3D game scene. No face, no rays drawn as lines.',
    ),
    {
      name: 'swing',
      refs: ['inputs/obj-swing.png', 'renders/03-objects/warrior.png'],
      prompt: `
Image 1 is the original 2D sprite of a sword-swing trail from a side-scrolling brawler: a curved, tapering motion streak left in the air by the skeleton warrior's sword. Image 2 is the approved 3D model of that warrior, for the colour of his steel only.

Render the swing trail as a 3D game visual effect in the style described above: a curved crescent ribbon following exactly the arc shown in image 1, solid at the wide end and fading to nothing at the thin end. It must read against a bright daytime sky, so give it a cool steel-blue body, a darker blue outer edge and a thin bright white core line. Show only the effect, alone, centred, on a plain pale blue daytime sky gradient. No characters, no sword, no text, no watermark.`,
    },
    {
      name: 'mud',
      refs: ['inputs/obj-mud.png', CAST],
      prompt: `
Image 1 is the original 2D sprite of a black mud splat from a side-scrolling brawler: it is splashed across the front face of the ground where a bean creature was squashed, with drips running down. Image 2 is the approved 3D look of the game's cast, for style only.

Render the splat as a 3D game decal in the style described above: one flat, glossy, satin-black splatter with smooth rounded organic edges, thick in the middle, with spatter dots around it and several drips running straight down from it, slightly raised like thick wet paint. Smooth shapes, not pixelated. It follows the wide, low shape of image 1. Show the single splat alone, centred, on a plain bright warm-cream wall. No characters, no floor objects, no text, no watermark.`,
    },
  ],
} satisfies JobFile;
