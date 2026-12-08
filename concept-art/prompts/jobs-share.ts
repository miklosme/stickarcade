// Step 9: the Share illustrations, the key art a post on X shows as its link card. Four moments of
// the fight, each with the Cast in front of the Stage. `bun run share:build` crops them to the
// card's size, lays the game's logo over the open sky at the top, and writes the Share pages.
//
// Image 1 of every job is the cast sheet, for the characters' designs. Image 2 is the Foliage
// frame, for the Stage. Image 3 is the Skeleton with its body of bones, which the cast sheet
// predates, and image 4 the octopus with its tentacle, which the cast sheet leaves out. They run on Nano Banana 3 (the user's choice, 2026-12-09).
//
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-share.ts
import type { Job, JobFile } from '../tools/gen';

const CAST = 'renders/02-cast/cast--hero-ring-head.png';
const STAGE = 'renders/04-scenes/scene-foliage.png';
const SKELETON = 'renders/06-charsheets/charsheet-warrior-skeleton-armed.png';
const OCTOPUS = 'renders/06-charsheets/charsheet-octopus-attack.png';
const MODEL = 'google/gemini-nano-banana-3';

const job = (name: string, prompt: string): Job => ({
  name,
  refs: [CAST, STAGE, SKELETON, OCTOPUS],
  aspect: '16:9',
  model: MODEL,
  prompt,
});

const jobs: Job[] = [
  job(
    'share-kick',
    `
The hero kicks a bean out of the fight. He stands a little left of the centre, facing right, balanced on his left leg, his right leg straight out in a high side kick, his arms out for balance, his face as bored as ever. The bean he has just kicked flies away to the upper right, tumbling, its arms and legs spread, its eyes wide, with a short curved streak of motion behind it and a small white star-shaped flash where the foot met it.

From the right, four more beans run toward him in a loose line across the grass, leaning forward, arms pumping, small and determined. One of them at the back has tripped and is in mid-air, face down. Behind them the windmill and a golden tree; the barn is at the far right edge, small. Little tufts of grass and dust fly up at the hero's standing foot.`,
  ),
  job(
    'share-duel',
    `
The hero fights the Skeleton, one against one. The hero is on the left, facing right, lunging forward on a deeply bent front leg with his right arm fully stretched in a straight punch. His fist lands on the Skeleton's steel shield with a white star-shaped flash and a ring of shock, and the shield is knocked back at an angle.

The Skeleton is on the right, facing left, leaning back from the blow on its heels, its skull tilted, its jawless grin unchanged, its ribcage and bone limbs clear against the sky. Its other arm holds the broad sword high above its head, ready to come down. The two figures are the same height and fill the middle of the picture, seen from a low camera so they stand tall against the sky. Between and behind them, far off and soft: the windmill. Two beans watch from behind a round bush at the lower left, only their tops and eyes showing.`,
  ),
  job(
    'share-crates',
    `
Crates rain from the sky. The hero is in the middle of the picture, facing right, leaping up with one arm stretched high in an uppercut, and his fist goes straight through a falling wooden crate, which bursts into a fan of broken planks, splinters and a round puff of cream-white cartoon smoke. His face stays bored.

Two more crates are falling behind him, tilted at different angles, one high at the left and one lower at the right, each with a short streak of motion above it. On the grass at the right, the blue octopus looks up at the falling crate above it, its pupils rolled upward, its tentacle raised out of the ground beside it as if to catch the crate. At the left a sheep bolts away to the left in mid-leap, all four legs stretched out. Broken planks lie on the grass. Behind them the red barn at the right and a golden tree at the left. The Skeleton is not in this picture, and neither is the bean: the only characters are the hero, the octopus with its tentacle, and the sheep.`,
  ),
  job(
    'share-surrounded',
    `
The hero is surrounded, and does not care. He stands in the exact middle of the picture, facing the camera, upright and relaxed with one hand on his hip, his half-closed eyes looking straight at the viewer.

His enemies close in on him from both sides in a ring that opens toward the camera. On the left: the Skeleton stalking forward with its sword raised and its shield in front, and in front of it two beans running. On the right: the blue octopus, its tentacle out of the ground in front of it and lashing toward the hero, and above it a sheep in mid-leap toward the hero, its head lowered to ram, and one more bean at the far right. Every enemy faces the hero. A wooden crate falls from the sky directly above the hero's head, tilted, still high up, casting a small round shadow on the grass at his feet. Behind them the windmill at the left and the barn at the right, soft and pale.`,
  ),
];

export default { dir: '09-share', style: 'g-keyart.txt', jobs } satisfies JobFile;
