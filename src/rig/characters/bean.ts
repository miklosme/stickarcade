// The bean enemy. Poses: src/rig/data/bean.json. Timing: src/game/engine.ts
// (spawnEnemy, enemyStep, enemyEnd, kill, the mud step) and PORTING.md.
//
// Skeleton design. The bean is a filled black bean-shaped body with stubby
// line limbs, drawn in a three-quarter view (both arms and legs show, the near
// ones on the -x side like the stickman's):
// - Body: a centre line crown → belly → base (lean and squash/stretch of the
//   height) plus back and front, the body edges at belly height (its width).
//   In stand/run the drawn body is rigid (37 × 23 px); it squashes into a ball
//   only while chewing in the bite.
// - Mouth: hinge (the corner of the mouth) and the upperJaw/lowerJaw tips. The
//   mouth is only drawn in bite frames 4–5; elsewhere it is closed: both tips
//   sit on the body front and the hinge 9 px inside, all inferred.
// - Limbs: shoulder → elbow → hand and hip → knee → foot per side. Shoulders
//   and hips are where the line leaves the body silhouette.
// The die and mud animations are not the bean's body but effects, so they get
// their own topologies (see the notes in the JSON):
// - burst (s_bean_die): the body breaks into an upper and a lower half, each a
//   blob of five points (centre and four extents), plus the two feet.
// - splat (s_bean_mud): a ground stain left by the separate mud actor: the main
//   splat's centre and extents plus three secondary blobs.
import type { Character } from '../character';
import rig from '../data/bean.json';
import type { RigFile, SkeletonDef } from '../skeletons';
import { spriteMask, type AnimTiming } from '../timing';

const bean: SkeletonDef = {
  id: 'bean',
  label: 'Bean body',
  joints: [
    { id: 'crown', side: 'center', label: 'Top of the body' },
    { id: 'belly', side: 'center', label: 'Body centre' },
    { id: 'base', side: 'center', label: 'Bottom of the body (legs attach)' },
    { id: 'back', side: 'center', label: 'Back edge at belly height' },
    { id: 'front', side: 'center', label: 'Front edge at belly height' },
    { id: 'hinge', side: 'center', label: 'Mouth corner (jaw hinge)' },
    { id: 'upperJaw', side: 'center', label: 'Upper lip tip' },
    { id: 'lowerJaw', side: 'center', label: 'Lower lip tip' },
    { id: 'nearShoulder', side: 'near', label: 'Near shoulder' },
    { id: 'nearElbow', side: 'near', label: 'Near elbow' },
    { id: 'nearHand', side: 'near', label: 'Near hand' },
    { id: 'farShoulder', side: 'far', label: 'Far shoulder' },
    { id: 'farElbow', side: 'far', label: 'Far elbow' },
    { id: 'farHand', side: 'far', label: 'Far hand' },
    { id: 'nearHip', side: 'near', label: 'Near hip' },
    { id: 'nearKnee', side: 'near', label: 'Near knee' },
    { id: 'nearFoot', side: 'near', label: 'Near foot' },
    { id: 'farHip', side: 'far', label: 'Far hip' },
    { id: 'farKnee', side: 'far', label: 'Far knee' },
    { id: 'farFoot', side: 'far', label: 'Far foot' },
  ],
  bones: [
    ['belly', 'crown'],
    ['belly', 'base'],
    ['belly', 'back'],
    ['belly', 'front'],
    ['belly', 'hinge'],
    ['hinge', 'upperJaw'],
    ['hinge', 'lowerJaw'],
    ['belly', 'nearShoulder'],
    ['nearShoulder', 'nearElbow'],
    ['nearElbow', 'nearHand'],
    ['belly', 'farShoulder'],
    ['farShoulder', 'farElbow'],
    ['farElbow', 'farHand'],
    ['base', 'nearHip'],
    ['nearHip', 'nearKnee'],
    ['nearKnee', 'nearFoot'],
    ['base', 'farHip'],
    ['farHip', 'farKnee'],
    ['farKnee', 'farFoot'],
  ],
  // Shoulders and hips are wherever the line leaves the silhouette, and the
  // hinge depth is a convention for the closed mouth: none has a fixed length.
  flexible: [
    ['belly', 'hinge'],
    ['belly', 'nearShoulder'],
    ['belly', 'farShoulder'],
    ['base', 'nearHip'],
    ['base', 'farHip'],
  ],
};

const blobJoints = (part: string, name: string): SkeletonDef['joints'] => [
  { id: `${part}Centre`, side: 'center', label: `${name}: centre` },
  { id: `${part}Back`, side: 'center', label: `${name}: back (-x) end` },
  { id: `${part}Front`, side: 'center', label: `${name}: front (+x) end` },
  { id: `${part}Top`, side: 'center', label: `${name}: top edge` },
  { id: `${part}Bottom`, side: 'center', label: `${name}: bottom edge` },
];
const blobBones = (part: string): [string, string][] =>
  ['Back', 'Front', 'Top', 'Bottom'].map((e) => [`${part}Centre`, `${part}${e}`]);

// Blob extents grow, shrink and vanish, so no burst or splat bone has a fixed length.
const burstBones: [string, string][] = [
  ...blobBones('upper'),
  ...blobBones('lower'),
  ['lowerBottom', 'nearFoot'],
  ['lowerBottom', 'farFoot'],
];
const burst: SkeletonDef = {
  id: 'burst',
  label: 'Bean bursting in two',
  joints: [
    ...blobJoints('upper', 'Upper half'),
    ...blobJoints('lower', 'Lower half'),
    { id: 'nearFoot', side: 'near', label: 'Near foot' },
    { id: 'farFoot', side: 'far', label: 'Far foot' },
  ],
  bones: burstBones,
  flexible: burstBones,
};

const splatBones: [string, string][] = [
  ...blobBones('splat'),
  ['splatBack', 'backBlob'],
  ['backBlob', 'farBackBlob'],
  ['splatFront', 'frontBlob'],
];
const splat: SkeletonDef = {
  id: 'splat',
  label: 'Mud stain on the ground',
  joints: [
    { id: 'splatCentre', side: 'center', label: 'Main splat: centre' },
    { id: 'splatBack', side: 'center', label: 'Main splat: back (-x) end' },
    { id: 'splatFront', side: 'center', label: 'Main splat: front (+x) end' },
    { id: 'splatTop', side: 'far', label: 'Main splat: top edge (far side of the stain)' },
    { id: 'splatBottom', side: 'near', label: 'Main splat: lowest spray tip (near side)' },
    { id: 'backBlob', side: 'center', label: 'Blob behind (appears frame 4)' },
    { id: 'farBackBlob', side: 'center', label: 'Far blob behind (appears frame 6)' },
    { id: 'frontBlob', side: 'center', label: 'Blob in front (appears frame 5)' },
  ],
  bones: splatBones,
  flexible: splatBones,
};

// The bean keeps the s_bean_stand mask whatever it plays (set once in spawnEnemy).
const mask = spriteMask('s_bean_stand');
const timing: Record<string, AnimTiming> = {
  s_bean_stand: { speed: 0.5, mode: 'loop', mask },
  s_bean_run: { speed: 0.5, mode: 'loop', mask },
  s_bean_bite: {
    speed: 0.5,
    mode: 'once',
    mask,
    events: [
      // enemyStep: needHit and image_index >= attackPoint (6), i.e. step 12.
      // No hitbox: the bite starts when the player is within range 50 and
      // always lands unless the player has a shield.
      { frame: 6, kind: 'hit', label: 'bite: player loses a life' },
    ],
  },
  // kill(): a separate 'dead' actor plays this at the bean's image_speed with
  // image_xscale = -player.sx, and is destroyed after the last frame.
  s_bean_die: {
    speed: 0.5,
    mode: 'once',
    events: [{ frame: 17, kind: 'state', label: 'dead actor removed after this frame' }],
  },
  // kill(): a separate 'mud' actor, same position, image_xscale = the bean's.
  // It stops on lastFrame = 2 + irandom(8) (2..10), waits 200..499 steps, then
  // fades out at 0.005 alpha per step.
  s_bean_mud: {
    speed: 0.5,
    mode: 'hold',
    events: [{ frame: 2, kind: 'state', label: 'may stop here or on any later frame (random 2..10)' }],
  },
};

const beanCharacter: Character = {
  id: 'bean',
  label: 'Bean (s_bean_*)',
  rig: rig as unknown as RigFile,
  skeletons: { bean, burst, splat },
  timing,
};

export default beanCharacter;
