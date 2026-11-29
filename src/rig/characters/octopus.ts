// The octopus enemy (kind `oct`). Poses: src/rig/data/octopus.json, built from
// pixel measurements by scripts/rig-octopus-build.ts. Timing: src/game/engine.ts
// (spawnEnemy, enemyStep, enemyEnd, animate, kill) and PORTING.md.
//
// Skeleton: the body is a soft dome cut off by the ground, so it is described
// by its outline rather than by rigid limbs: `base` (centre of the ground
// contact), `crown` (top of the dome along the body's axis), and a cross-section
// halfway up (`back`, `front`, with `mid` at its centre). Together they give the
// body's height, width, lean and bend, i.e. its squash and stretch. Two eyes
// hang off `mid`: the near eye sits on the face, the far eye on the front rim,
// so their spread tells which way the dome is turned. The tentacle is a separate
// limb that comes out of the ground in front of the body: a 7-point chain from
// `tentacleRoot` (where it leaves the ground) to `tentacleTip`, placed evenly
// along the drawn medial line. Only s_oct_attack draws it; the other animations
// use the body-only topology.
import type { Character } from '../character';
import rig from '../data/octopus.json';
import type { JointDef, RigFile, SkeletonDef } from '../skeletons';
import { spriteMask } from '../timing';

const bodyJoints: JointDef[] = [
  { id: 'base', side: 'center', label: 'Base (centre of the ground contact)' },
  { id: 'mid', side: 'center', label: 'Mid body (centre of the half-height cross-section)' },
  { id: 'crown', side: 'center', label: 'Crown (top of the dome)' },
  { id: 'back', side: 'center', label: 'Back edge at half height' },
  { id: 'front', side: 'center', label: 'Front edge at half height' },
  { id: 'nearEye', side: 'near', label: 'Near eye (on the face)' },
  { id: 'farEye', side: 'far', label: 'Far eye (on the front rim)' },
];
const bodyBones: [string, string][] = [
  ['base', 'mid'],
  ['mid', 'crown'],
  ['mid', 'back'],
  ['mid', 'front'],
  ['mid', 'nearEye'],
  ['mid', 'farEye'],
];

const tentacle = [
  'tentacleRoot',
  'tentacle1',
  'tentacle2',
  'tentacle3',
  'tentacle4',
  'tentacle5',
  'tentacleTip',
];
const tentacleBones = tentacle.slice(1).map((id, i) => [tentacle[i]!, id] as [string, string]);

const octopusBody: SkeletonDef = {
  id: 'octopusBody',
  label: 'Octopus body (dome + eyes)',
  joints: bodyJoints,
  bones: bodyBones,
};

const octopusFull: SkeletonDef = {
  id: 'octopus',
  label: 'Octopus body + tentacle',
  joints: [
    ...bodyJoints,
    { id: 'tentacleRoot', side: 'center', label: 'Tentacle root (where it leaves the ground)' },
    ...[1, 2, 3, 4, 5].map((n): JointDef => ({
      id: `tentacle${n}`,
      side: 'center',
      label: `Tentacle ${n}/6`,
    })),
    { id: 'tentacleTip', side: 'center', label: 'Tentacle tip' },
  ],
  bones: [...bodyBones, ['base', 'tentacleRoot'], ...tentacleBones],
  // The tentacle runs underground from the body to its root, and its drawn
  // length changes from a 10 px stub to a 120 px whip as it slides out of the
  // ground and back; its points are spread evenly over what is drawn.
  flexible: [['base', 'tentacleRoot'], ...tentacleBones],
};

// The mask stays s_oct_create until create frame 47, then s_oct_stand for the
// rest of the octopus's life (run and attack never change it).
const standMask = spriteMask('s_oct_stand');

const octopus: Character = {
  id: 'octopus',
  label: 'Octopus (s_oct_*)',
  rig: rig as unknown as RigFile,
  skeletons: { octopusBody, octopus: octopusFull },
  timing: {
    // Spawned at a random x in view with this sprite; the enemy AI ignores it
    // until the animation ends, then it goes to s_oct_stand (animate()).
    s_oct_create: {
      speed: 0.5,
      mode: 'once',
      mask: spriteMask('s_oct_create'),
      events: [
        { frame: 47, kind: 'state', label: 'mask → s_oct_stand (can now be hit like a standing octopus)' },
      ],
    },
    // Shown for a single step between create/attack and the next decision in enemyEnd.
    s_oct_stand: { speed: 0.5, mode: 'loop', mask: standMask },
    // Speed 5 + random(2) px/step toward the player.
    s_oct_run: { speed: 0.5, mode: 'loop', mask: standMask },
    // Starts when the player is within range 95..105 px. The hit has no hitbox:
    // on frame 13 the player is simply damaged. Speed becomes 1 if the player
    // crosses to the other side before the hit, and 0.5 again after it.
    s_oct_attack: {
      speed: 0.5,
      mode: 'once',
      mask: standMask,
      events: [{ frame: 13, kind: 'hit', label: 'player damaged (no hitbox; range 95..105)' }],
    },
    // A separate 'dead' actor (no mask) mirrored to face the player's back; it
    // plays at the octopus's last image_speed (0.5, or 1 mid-attack) and is removed at the end.
    s_oct_die: { speed: 0.5, mode: 'once' },
  },
};

export default octopus;
