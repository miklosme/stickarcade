// The sheep enemy. Poses: src/rig/data/sheep.json, measured from the pixels by
// scripts/rig-sheep-generate.ts. Timing: src/game/engine.ts (enemyStep(),
// enemyEnd(), kill(), kickBall(), the sheepball Step) and PORTING.md.
//
// Skeleton design: the sheep is a rigid fleece ball (the same drawing on
// every frame, only moved and turned) with a black head stuck on its front
// and four stick legs. `body` is the fleece centre, drawn as its circle; the
// fleece's rotation is carried by `hips` and `shoulders`, the leg pivots,
// which sit inside the fleece at fixed fleece-local offsets (where the upper
// leg strokes meet, measured over the run), so they are always inferred. The
// head hangs off the shoulders: `neck` is where the head meets the fleece,
// `head` its centre, `snout` the nose (upper front corner) and `jaw` the chin
// (lower front corner, hinged from the neck), which drops open in run frames
// 6–8 and s_sheep_jump frame 1. Each leg is pivot → knee → hoof, the knee
// halfway along the leg (snapped to the drawn bend when one is close; on a
// standing leg it is where the leg leaves the fleece). The two legs of a pair
// never overlap, so near = the one rooted lower on the fleece (the inner leg
// when standing), far = the outer one. No tail is drawn. The dead sheep
// (sheepball) is the bare fleece: `fleeceBall` keeps body, hips and
// shoulders so its spin is visible.
import type { Character } from '../character';
import rig from '../data/sheep.json';
import type { JointDef, RigFile, SkeletonDef } from '../skeletons';
import { spriteMask } from '../timing';

const fleeceJoints: JointDef[] = [
  { id: 'body', side: 'center', label: 'Body (fleece centre)' },
  { id: 'hips', side: 'center', label: 'Hips (back-leg pivot, inside the fleece)' },
  { id: 'shoulders', side: 'center', label: 'Shoulders (front-leg pivot, inside the fleece)' },
];
const fleeceBones: [string, string][] = [
  ['body', 'hips'],
  ['body', 'shoulders'],
];
const FLEECE_RADIUS = 28;

const leg = (side: 'near' | 'far', part: 'Back' | 'Front'): JointDef[] => [
  { id: `${side}${part}Knee`, side, label: `${side === 'near' ? 'Near' : 'Far'} ${part.toLowerCase()} knee` },
  { id: `${side}${part}Hoof`, side, label: `${side === 'near' ? 'Near' : 'Far'} ${part.toLowerCase()} hoof` },
];

const quadruped: SkeletonDef = {
  id: 'quadruped',
  label: 'Sheep (fleece, head, four stick legs)',
  joints: [
    ...fleeceJoints,
    { id: 'neck', side: 'center', label: 'Neck (head meets the fleece)' },
    { id: 'head', side: 'center', label: 'Head centre' },
    { id: 'snout', side: 'center', label: 'Snout (nose, upper front of the head)' },
    { id: 'jaw', side: 'center', label: 'Jaw (chin, lower front of the head)' },
    ...leg('near', 'Back'),
    ...leg('far', 'Back'),
    ...leg('near', 'Front'),
    ...leg('far', 'Front'),
  ],
  bones: [
    ...fleeceBones,
    ['shoulders', 'neck'],
    ['neck', 'head'],
    ['head', 'snout'],
    // the jaw hinges at the back of the head, so the chin hangs off the neck
    ['neck', 'jaw'],
    ['hips', 'nearBackKnee'],
    ['nearBackKnee', 'nearBackHoof'],
    ['hips', 'farBackKnee'],
    ['farBackKnee', 'farBackHoof'],
    ['shoulders', 'nearFrontKnee'],
    ['nearFrontKnee', 'nearFrontHoof'],
    ['shoulders', 'farFrontKnee'],
    ['farFrontKnee', 'farFrontHoof'],
  ],
  // the run's head is about 15 × 19 px; bigger heads carry a frameMeta scale
  circles: { body: FLEECE_RADIUS, head: 8 },
};

const fleeceBall: SkeletonDef = {
  id: 'fleeceBall',
  label: 'Sheepball (bare fleece)',
  joints: fleeceJoints,
  bones: fleeceBones,
  circles: { body: FLEECE_RADIUS },
};

// A living sheep always collides with s_sheep_run's mask (spawn sets
// e.mask = animations.sheep[0]), also while it shows s_sheep_jump.
const mask = spriteMask('s_sheep_run');

const sheep: Character = {
  id: 'sheep',
  label: 'Sheep (s_sheep_*)',
  rig: rig as unknown as RigFile,
  skeletons: { quadruped, fleeceBall },
  timing: {
    // enemyEnd(): on the ground (y = GROUND) the sheep shows the run at 0.5.
    s_sheep_run: {
      speed: 0.5,
      mode: 'loop',
      mask,
      events: [
        {
          frame: 0,
          kind: 'state',
          label: 'any frame: player ahead within 190 px → leap (vx × 1.3, vy −10, gravity +0.6)',
        },
      ],
    },
    // In the air enemyEnd() shows s_sheep_jump with image_speed 0 and picks
    // the frame from the height: 1 above GROUND − 70, else 0. enemyStep()
    // tilts the sprite: angle = vy × 3 × −sign(xscale) (nose up rising).
    s_sheep_jump: {
      speed: 0,
      mode: 'hold',
      mask,
      events: [
        {
          frame: 0,
          kind: 'hit',
          label: 'in the air below GROUND − 70; damage once if player within 40 px (x only)',
          box: { left: -39, top: -150, right: 39, bottom: 0 },
        },
        {
          frame: 1,
          kind: 'hit',
          label: 'in the air above GROUND − 70; damage once if player within 40 px (x only)',
          box: { left: -39, top: -150, right: 39, bottom: 0 },
        },
      ],
    },
    // kill() replaces the sheep with a 'sheepball' actor 50 px up, image_speed
    // 0, origin at the fleece centre. It bounces at GROUND − 30 and, when
    // kicked (vx 30, xscale = player facing), spins −10° per step toward its
    // motion and knocks enemies over, ricocheting and fading out.
    s_sheep_dead: {
      speed: 0,
      mode: 'hold',
      mask: spriteMask('s_sheep_dead'),
      events: [
        {
          frame: 0,
          kind: 'state',
          label: 'sheepball: kickable after 2 steps; spins −10°/step × sign(vx) while moving',
        },
      ],
    },
  },
};

export default sheep;
