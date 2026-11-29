// Step 2: the cast line-up in the chosen direction. It becomes the style
// reference ("cast sheet") passed to every later render.
import type { JobFile } from '../tools/gen';

const subject = (hero: string) => `
The reference image shows six subjects from a side-scrolling brawler, left to right: a small black bean creature with tiny bent arms and stubby legs; a fluffy white sheep with a wedge-shaped black muzzle and four slim black legs; the hero, a tall black stickman with one hand on his hip; a skeleton stick-warrior with a round white skull head, a grey broadsword and a tall grey kite shield; a blue dome-shaped octopus blob rising straight out of the ground; a wooden crate braced with a bold X.

Render all six as 3D models in the style described above. Keep every subject's silhouette, proportions, pose, facing direction and size relative to the others exactly as in the reference: the game's hitboxes depend on them. The stick figures stay stick figures: limbs are thin round rods with clear gaps between arms, torso and legs; no clothes, no muscles, no added props.

Per character:
- Bean: a featureless tapered black body, no face, at most two tiny eye glints; one broad satin highlight.
- Sheep: wool as a few large ivory lobes following the scalloped outline.
- Hero: ${hero}
- Warrior: a simple round ivory skull with two dark eye sockets and a short row of teeth along the bottom edge, not an anatomical skull; the sword keeps its broad blunt tip and the shield its notched top.
- Octopus: an upright dome with straight vertical sides and a flat base where it meets the ground, no flared skirt; two small white eyes set into the surface, off-centre as in the reference.
- Crate: square, chunky bevelled frame, the X braces lighter than the recessed boards behind them.

Camera: straight side-on, orthographic, like a 2D side-scroller built in 3D. All six stand on one ground line. Backdrop: plain, bright, soft pale-sky to warm-cream studio gradient. No text, no labels, no UI, no watermark.`;

export default {
  dir: '02-cast',
  style: 'd-daylight.txt',
  jobs: [
    {
      name: 'cast--hero-dark-head',
      refs: ['inputs/card-lineup.png'],
      aspect: '16:9',
      prompt: subject(
        'a solid round charcoal-black head, softly lit, with two flat narrow white eye slits for a deadpan, unimpressed look (not sleepy, not angry).',
      ),
    },
    {
      name: 'cast--hero-ring-head',
      refs: ['inputs/card-lineup.png'],
      aspect: '16:9',
      prompt: subject(
        'his head is a pale off-white ball wrapped in a thick black rim, like the outlined circle of the original drawing, with two short black half-closed eyelid lines for a deadpan, unimpressed look.',
      ),
    },
  ],
} satisfies JobFile;
