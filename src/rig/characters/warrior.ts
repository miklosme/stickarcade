// The warrior enemy: a skeleton-man with a sword (near hand) and a kite
// shield (far hand). Poses: src/rig/data/warrior.json. Timing: src/game/engine.ts
// (spawnEnemy, enemyStep, enemyEnd, animate, kill) and PORTING.md.
//
// Skeleton design:
// - `warrior` (stand, run, attack) is the stickman `humanoid` (same joint ids)
//   plus two rigid props of two points each: the sword (crossguard centre →
//   blade tip; the fist sits on the grip just behind the guard) and the shield
//   (middle of the top edge → bottom point). The far hand holds the shield's
//   top inner corner. Both props were measured as rigid copies of the stand
//   frame's drawing, so their rotation is exact even where they are partly hidden.
// - `warriorDebris` (die) is the same body cut into the loose pieces the death
//   animation throws around: skull, torso, upper arms, forearms and whole legs
//   are separate rigid sticks with no bones between them. Each piece's second
//   end gets its own joint (nearShoulder, nearForearmElbow, nearHip, …); while
//   the body is intact those coincide with chest, elbow and pelvis. The fist
//   stays on the sword's hilt once the arm lets go.
import type { Character } from '../character';
import rig from '../data/warrior.json';
import { humanoid, type JointDef, type RigFile, type SkeletonDef } from '../skeletons';
import { spriteMask } from '../timing';

const props: JointDef[] = [
  { id: 'swordHilt', side: 'near', label: 'Sword crossguard centre (fist on the grip behind it)' },
  { id: 'swordTip', side: 'near', label: 'Sword blade tip' },
  { id: 'shieldTop', side: 'far', label: 'Shield top edge, middle' },
  { id: 'shieldTip', side: 'far', label: 'Shield bottom point' },
];
const propBones: [string, string][] = [
  ['swordHilt', 'swordTip'],
  ['shieldTop', 'shieldTip'],
];

const warriorSkeleton: SkeletonDef = {
  id: 'warrior',
  label: 'Skeleton warrior (humanoid + sword + shield)',
  joints: [...humanoid.joints, ...props],
  bones: [
    ...humanoid.bones,
    ...propBones,
    // grips: fist → crossguard (a few px, rigid), far hand → shield top edge
    ['nearHand', 'swordHilt'],
    ['farHand', 'shieldTop'],
  ],
  circles: { head: 17 },
  flexible: humanoid.flexible,
};

const debris: SkeletonDef = {
  id: 'warriorDebris',
  label: 'Skeleton warrior coming apart (loose rigid pieces)',
  joints: [
    { id: 'head', side: 'center', label: 'Skull centre' },
    { id: 'neck', side: 'center', label: 'Skull bottom (jaw), gives its rotation' },
    { id: 'chest', side: 'center', label: 'Torso top' },
    { id: 'spine', side: 'center', label: 'Torso middle' },
    { id: 'pelvis', side: 'center', label: 'Torso bottom' },
    { id: 'nearShoulder', side: 'near', label: 'Near upper arm, shoulder end' },
    { id: 'nearElbow', side: 'near', label: 'Near upper arm, elbow end' },
    { id: 'nearForearmElbow', side: 'near', label: 'Near forearm, elbow end' },
    { id: 'nearHand', side: 'near', label: 'Near forearm, wrist end (the fist stays on the sword)' },
    { id: 'farShoulder', side: 'far', label: 'Far upper arm, shoulder end' },
    { id: 'farElbow', side: 'far', label: 'Far upper arm, elbow end' },
    { id: 'farForearmElbow', side: 'far', label: 'Far forearm, elbow end' },
    { id: 'farHand', side: 'far', label: 'Far forearm, hand end (stays on the shield)' },
    { id: 'nearHip', side: 'near', label: 'Near leg, hip end' },
    { id: 'nearKnee', side: 'near', label: 'Near knee' },
    { id: 'nearFoot', side: 'near', label: 'Near foot' },
    { id: 'farHip', side: 'far', label: 'Far leg, hip end' },
    { id: 'farKnee', side: 'far', label: 'Far knee' },
    { id: 'farFoot', side: 'far', label: 'Far foot' },
    ...props,
  ],
  bones: [
    ['head', 'neck'],
    ['chest', 'spine'],
    ['spine', 'pelvis'],
    ['nearShoulder', 'nearElbow'],
    ['nearForearmElbow', 'nearHand'],
    ['farShoulder', 'farElbow'],
    ['farForearmElbow', 'farHand'],
    ['nearHip', 'nearKnee'],
    ['nearKnee', 'nearFoot'],
    ['farHip', 'farKnee'],
    ['farKnee', 'farFoot'],
    ...propBones,
  ],
  circles: { head: 17 },
  // head→neck is the skull radius (derived)
  flexible: [['head', 'neck']],
};

// Enemies collide with their first animation's sprite whatever plays.
const mask = spriteMask('s_skeleton_stand');

const warrior: Character = {
  id: 'warrior',
  label: 'Warrior (s_skeleton_*)',
  rig: rig as unknown as RigFile,
  skeletons: { warrior: warriorSkeleton, warriorDebris: debris },
  timing: {
    // shown while the warrior waits (e.g. after an attack, or for one step)
    s_skeleton_stand: { speed: 0.5, mode: 'loop', mask },
    s_skeleton_run: { speed: 0.5, mode: 'loop', mask },
    // Starts when the player is within range (75..85 px). image_speed is 0.5,
    // or 1 once the player crosses to the other side mid-attack. On frame 6 the
    // player takes damage (no hitbox: range check only), s_swing spawns at the
    // warrior's origin for 5 steps and image_speed resets to 0.5. Then stand.
    s_skeleton_attack: {
      speed: 0.5,
      mode: 'once',
      mask,
      events: [{ frame: 6, kind: 'hit', label: 'player hit (range check) + s_swing' }],
    },
    // Plays on a separate 'dead' actor at the warrior's image_speed when killed
    // (0.5, or 1 if killed while unlocked mid-attack), turned to face the
    // player; the actor is removed after the last frame. Only punches kill it.
    s_skeleton_die: { speed: 0.5, mode: 'once' },
  },
};

export default warrior;
