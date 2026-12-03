// Step 3b: the greenery of the stage, the background layers that had no render of their own. Image 1
// is the layer as the game draws it (cards.ts: obj-cypresses, obj-hedges, obj-trees); image 2 is the
// approved environment frame, which already shows these plants in 3D, passed for the look.
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-greenery.ts
import type { Job, JobFile } from '../tools/gen';

const SCENE = 'renders/04-scenes/scene-environment.png';

const layer = (name: string, what: string, extra: string): Job => ({
  name,
  refs: [`inputs/obj-${name}.png`, SCENE],
  aspect: '21:9',
  prompt: `
Image 1 is a background layer of a 2D side-scrolling brawler: ${what}, standing on a flat ground line. Image 2 is an approved 3D frame of the same game, where this layer stands among the other scenery; match how it renders this greenery (shapes, materials, lighting), but copy nothing else from it.

Render only the plants of image 1 as 3D game scenery models in the style described above. Keep every plant's outline, height, width and position, and the gaps between them, exactly as in image 1: the layer is placed in the game by its outline. ${extra}

Show them at full colour, without the pale atmospheric haze of image 2: the game adds the haze. Camera: straight side-on, orthographic, like a 2D side-scroller built in 3D, the same framing as image 1. The plants stand on a thin flat strip of plain ground at the bottom edge. Backdrop: plain, bright, soft pale-sky to warm-cream studio gradient with soft contact shadows. No other scenery, no buildings, no characters, no text, no labels, no watermark.`,
});

export default {
  dir: '03-objects',
  style: 'd-daylight.txt',
  jobs: [
    layer(
      'cypresses',
      'the far row of tall slim cypress trees (thujas), standing alone, in pairs and in a group of three',
      'Each cypress is a tall, narrow, upright column of soft foliage with a rounded top and nearly straight sides, like a clipped topiary: its surface is a few big, smooth, rounded bulges stacked up the column, soft and cushiony. Not spiky, not scaly, no pointed leaf tips, nothing like a cactus or an artichoke; no visible trunk. Muted sage green, lighter where the sun catches the upper bulges, darker olive toward the base, as in image 1.',
    ),
    layer(
      'hedges',
      'a stretch of the long continuous hedge band that runs behind the stage, with a wavy, lumpy top',
      'The hedge is one continuous mass of chunky rounded foliage clumps that fills the band from the ground up to the wavy skyline of image 1, with the same humps and dips in the same places. It reads as two depths, as in image 1: a lighter fresh-green row of clumps on top, and a darker deep-green row lower down and in front of it. Big soft lobes, not fine leaves. The hedge runs out of the frame at both sides.',
    ),
    layer(
      'trees',
      'a row of five round-crowned deciduous trees with golden autumn foliage, in three sizes',
      'Each tree has a chunky, slightly tapering red-brown trunk that flares a little at the ground, a short spray of thick branches at its top, and a dense round crown of golden-ochre foliage built from a few big soft overlapping lobes, lighter and more yellow on top, olive-gold underneath, as in image 1. Two of the trunks have a dark oval knot hole where image 1 shows one. The tree at the right edge is cut off in image 1; render it whole, just as wide as its left half suggests.',
    ),
  ],
} satisfies JobFile;
