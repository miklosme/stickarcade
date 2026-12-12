// How the sheep's rig (src/rig/data/sheep.json) drives its model (blender/models/sheep/).
// MODELS.md describes the model's parts.
//
// The sheep is not a chain of bones that start on the rig's joints, so it solves its own poses:
//
//   - `body` is on the rig's `body` joint and turns with the fleece (the line from `hips` to
//     `shoulders`). The fleece hangs on its socket and turns with it.
//   - The rig gives a pair of legs one pivot; the model gives each leg its own, a few px beside
//     it. A leg stays on its own pivot in the fleece and is aimed at the rig's knee, then at the
//     hoof. Knees and hooves are the rig's; `hips` and `shoulders` are not on the model.
//   - The neck runs from its own place in the fleece to the rig's `neck` joint, the head's hinge.
//   - The skull is stretched along the muzzle to reach `snout`. The jaw is stretched the same way
//     and opened until its chin is on `jaw`, when that leaves a real gap; else the mouth is shut.
//     The head's size comes from those two points, not from `frameMeta.scale`: that is the
//     drawn skull against the review tool's circle, and the model's head is not that circle.
//   - The dead sheep's rig has the fleece's three joints only: every other part is hidden.
//   - The engine's own turns (the tilt in the air, the sheepball's spin) are the renderer's: it
//     turns the whole model, as it turns the sprite.
import * as THREE from 'three';
import sheep from '../rig/characters/sheep';
import type { FrameMeta, Pose } from '../rig/rigs';
import {
  frameOf,
  liftPose,
  type BoneSpec,
  type DepthMode,
  type Rest,
  type RestBone,
  type RigSpec,
  type SolvedPart,
  type SolvedPose,
} from './solve';

// The model was built on this frame (MODELS.md): the directions below are the model's at rest.
const REST = sheep.rig.animations.s_sheep_run![1]!;
const between = (from: string, to: string) =>
  new THREE.Vector2(REST[to]![0] - REST[from]![0], REST[from]![1] - REST[to]![1]);
/** The fleece's direction. */
const SPINE = between('hips', 'shoulders').angle();
/** From the head's hinge to the nose: the length the skull and the jaw are stretched along. */
const MUZZLE = between('neck', 'snout');
/** The chin from the hinge: along the muzzle and across it (negative is below). */
const CHIN = {
  along: between('neck', 'jaw').dot(MUZZLE) / MUZZLE.length(),
  across: MUZZLE.cross(between('neck', 'jaw')) / MUZZLE.length(),
};
/**
 * The mouth's plane against the muzzle: the model's head is cut 22.8 degrees below level, from the
 * hinge to the front of the muzzle.
 */
const CUT_ANGLE = THREE.MathUtils.degToRad(-22.8);
const RIM = Math.tan(CUT_ANGLE - MUZZLE.angle());
/**
 * The foremost vertex of the material Sheep's skull lies on the cut, 9.505 px along
 * `MUZZLE`. On long stretches its overhang must not scale linearly past the sprite's muzzle.
 */
const HEAD_TIP = 9.505;
const RIM_PERP = -HEAD_TIP * RIM;
const REST_OVERHANG = HEAD_TIP - MUZZLE.length();
/**
 * The mouth counts as open from this gap between the two rims. The rig's `snout` and `jaw` are
 * corners of a drawn blob, and on the closed frames they wander a few degrees apart.
 */
const OPEN = THREE.MathUtils.degToRad(15);

// A lower leg ends in a round tip 1 px past the hoof joint; these are the lengths to the joint.
const SHIN = { nearBack: 13.5, farBack: 13.5, nearFront: 12.0, farFront: 12.5 };
const LEGS = Object.keys(SHIN) as (keyof typeof SHIN)[];
const pivotOf = (leg: string) => (leg.endsWith('Back') ? 'hips' : 'shoulders');
const tip = [MUZZLE.x, MUZZLE.y, 0] as [number, number, number];

const bones: BoneSpec[] = [
  { part: 'neck', from: 'shoulders', to: 'neck' },
  { part: 'head', from: 'neck', to: 'snout', tip },
  // The jaw is stretched along the muzzle too, so a shut mouth is the skull's other half exactly.
  // Its far end is therefore not the chin; the solver below puts the chin on `jaw`.
  { part: 'jaw', from: 'neck', to: 'jaw', tip },
  ...LEGS.flatMap((leg): BoneSpec[] => [
    { part: `${leg}UpperLeg`, from: pivotOf(leg), to: `${leg}Knee` },
    { part: `${leg}LowerLeg`, from: `${leg}Knee`, to: `${leg}Hoof`, tip: [0, -SHIN[leg], 0] },
  ]),
];

const CAMERA = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const about = (angle: number) => new THREE.Quaternion().setFromAxisAngle(CAMERA, angle);
const HIDDEN = new THREE.Vector3(0, 0, 0);

/**
 * A head drawn longer is drawn thicker too, but much less: the jump's head is 2.8 times the run's
 * in length and about 1.25 times in height. The fourth root fits both jump frames and the bleat.
 * The head's depth, which no drawing shows, grows the same way.
 */
export const girthOf = (stretch: number) => Math.max(1, stretch) ** 0.25;
/** Where the chin of a jaw is, as an angle below the jaw's own length, when stretched by `stretch`. */
const chinBelow = (stretch: number, girth: number) => Math.atan2(CHIN.across * girth, CHIN.along * stretch);
/** The same for the rim of the mouth, on the skull or on the jaw. */
const rimBelow = (stretch: number, girth: number) => Math.atan((RIM * girth) / stretch);

/**
 * Head stretch along `MUZZLE` so the mesh's front tip reaches `snout` without stretching the rest
 * nose-pad overhang linearly past the sprite's muzzle on long or upward-pitched frames.
 */
export function snoutStretch(snout: THREE.Vector2) {
  const len = snout.length();
  const raw = len / MUZZLE.length();
  if (len <= MUZZLE.length()) return raw;
  const t = Math.min(1, (len - MUZZLE.length()) / 6);
  const pad = REST_OVERHANG * (1 - t) + 0.5 * t;
  let stretch = Math.min(raw, (len + pad) / HEAD_TIP);
  const theta = snout.angle();
  const cosT = Math.cos(theta),
    sinT = Math.sin(theta);
  if (cosT > 0.2 && sinT > 0) {
    const pitchCap = (snout.x + pad - girthOf(raw) * RIM_PERP * sinT) / (HEAD_TIP * cosT);
    stretch = Math.min(stretch, Math.max(0.5, pitchCap));
  }
  return stretch;
}

/**
 * The jaw for a mouth whose skull is at `skull` (direction and stretch) and whose chin is drawn at
 * `chin` from the hinge: its direction, its stretch, and whether the mouth is open.
 */
export function solveJaw(skull: { angle: number; stretch: number; girth: number }, chin: THREE.Vector2) {
  const { girth } = skull;
  // Stretched along its length, the chin keeps its distance across: that gives the stretch.
  const reach = Math.sqrt(Math.max(0, chin.lengthSq() - (CHIN.across * girth) ** 2));
  const stretch = Math.max(reach / CHIN.along, 0.5);
  let angle = chin.angle() - chinBelow(stretch, girth);
  // Angles are in the game plane, turning from +X toward +Y; keep the difference near zero.
  angle = skull.angle + Math.atan2(Math.sin(angle - skull.angle), Math.cos(angle - skull.angle));
  const gap = skull.angle + rimBelow(skull.stretch, girth) - (angle + rimBelow(stretch, girth));
  return gap >= OPEN ? { angle, stretch, open: true, gap } : { ...skull, open: false, gap };
}

function solve(
  rest: Rest,
  pose: Pose,
  origin: { x: number; y: number },
  mode: DepthMode,
  _meta?: FrameMeta,
): SolvedPose {
  // The depth lanes are the model's own; a leg that leans out of the plane is handled below,
  // from the leg's own pivot.
  const joints = liftPose(rest, pose, origin, 'flat');
  const boneOf = new Map(rest.bones.map((b) => [b.spec.part, b]));
  const parts: Record<string, SolvedPart> = {};
  /** Part → its orientation and its origin, in model space. */
  const world: Record<string, { q: THREE.Quaternion; at: THREE.Vector3 }> = {};
  const place = (part: string, q: THREE.Quaternion, at: THREE.Vector3, stretch = 1, shown = true) => {
    const above = world[rest.parent[part] ?? ''];
    world[part] = { q, at };
    parts[part] = {
      quaternion: above ? above.q.clone().invert().multiply(q) : q.clone(),
      stretch,
      scale: shown ? new THREE.Vector3(1, 1, 1) : HIDDEN.clone(),
    };
  };
  const hide = (part: string) => {
    const above = world[rest.parent[part]!]!;
    place(part, above.q.clone(), above.at.clone(), 1, false);
  };
  /** Turns a bone part at `from` toward `to` and stretches it to reach. */
  const aim = (bone: RestBone, from: THREE.Vector3, to: THREE.Vector3) => {
    const along = to.clone().sub(from);
    const q = frameOf(along, CAMERA, UP).multiply(bone.frame.clone().invert());
    place(bone.spec.part, q, from, along.length() / bone.length);
  };
  /** A part's own place on the turned body. */
  const onBody = (part: string) =>
    rest.position[part]!.clone().applyQuaternion(world.body!.q).add(world.body!.at);

  const root = joints.body?.clone() ?? new THREE.Vector3();
  const { hips, shoulders } = joints;
  const turn = hips && shoulders ? Math.atan2(shoulders.y - hips.y, shoulders.x - hips.x) - SPINE : 0;
  place('body', about(turn), root);

  for (const leg of LEGS) {
    const upper = boneOf.get(`${leg}UpperLeg`)!,
      lower = boneOf.get(`${leg}LowerLeg`)!;
    const knee = joints[`${leg}Knee`],
      hoof = joints[`${leg}Hoof`];
    if (!knee || !hoof) {
      hide(upper.spec.part);
      hide(lower.spec.part);
      continue;
    }
    const pivot = onBody(upper.spec.part);
    if (mode === 'foreshorten') {
      // A bone drawn shorter than the model's leans out of the plane, to the leg's own side.
      const side = Math.sign(pivot.z);
      const lean = (length: number, a: THREE.Vector3, b: THREE.Vector3) =>
        side * Math.sqrt(Math.max(0, length ** 2 - (b.x - a.x) ** 2 - (b.y - a.y) ** 2));
      knee.z = pivot.z + lean(upper.length, pivot, knee);
      hoof.z = knee.z + lean(lower.length, knee, hoof);
    }
    aim(upper, pivot, knee);
    aim(lower, knee, hoof);
  }

  const { neck, snout, jaw } = joints;
  if (!neck || !snout || !jaw) for (const part of ['neck', 'head', 'jaw']) hide(part);
  else {
    aim(boneOf.get('neck')!, onBody('neck'), neck);
    const flat = (to: THREE.Vector3) => new THREE.Vector2(to.x - neck.x, to.y - neck.y);
    const snoutVec = flat(snout);
    const stretch = snoutStretch(snoutVec);
    const skull = { angle: snoutVec.angle(), stretch, girth: girthOf(stretch) };
    const lower = solveJaw(skull, flat(jaw));
    place('head', about(skull.angle - MUZZLE.angle()), neck, skull.stretch);
    place('jaw', about(lower.angle - MUZZLE.angle()), neck, lower.stretch);
    // Across the muzzle and in depth; a bone's stretch node has its length on +Y.
    for (const part of ['head', 'jaw']) parts[part]!.scale.set(skull.girth, 1, skull.girth);
  }
  return { joints, root, rootQuaternion: about(turn), parts };
}

export const spec: RigSpec = {
  root: { part: 'body', joint: 'body' },
  bones,
  attach: [],
  // Both legs of a pair, and the neck, start beside these two; the joints themselves are in the
  // middle of the fleece.
  depth: { hips: 0, shoulders: 0 },
  solve,
  // Frame 12 repeats 11. Carry the hooves through the end of the stride into frame 0.
  smooth: { s_sheep_run: { steps: 4, held: [12] } },
  // Hide the red inner mouth and tongue meshes (`head_2`, `jaw_2`, `jaw_3`) whenever the mouth is
  // closed so they can never bleed through the black rubber rim seam.
  extra: {
    measure:
      () =>
      ({ joints }) => {
        const { neck, snout, jaw } = joints;
        let open = false;
        if (neck && snout && jaw) {
          const snoutVec = new THREE.Vector2(snout.x - neck.x, snout.y - neck.y);
          const stretch = snoutStretch(snoutVec);
          const skull = { angle: snoutVec.angle(), stretch, girth: girthOf(stretch) };
          open = solveJaw(skull, new THREE.Vector2(jaw.x - neck.x, jaw.y - neck.y)).open;
        }
        const s = open ? [1, 1, 1] : [0, 0, 0];
        return { 'head_2.scale': s, 'jaw_2.scale': s, 'jaw_3.scale': s };
      },
  },
};

/**
 * Rig joints the model does not pass through, and why. src/anim/sheep.test.ts says how near the
 * model comes to each.
 */
export const offRig = {
  hips: 'the back legs start on their own pivots, either side of it',
  shoulders: 'the front legs and the neck start on their own pivots, beside it',
  snout: 'the mesh tip extends past the rest snout; long stretches are capped so the tip stays on the sprite',
  jaw: 'the chin is on it only while the mouth is open',
  head: 'the centre of the drawn head; the model follows neck, snout and jaw',
};

export default { character: sheep, spec, offRig: Object.keys(offRig) };
