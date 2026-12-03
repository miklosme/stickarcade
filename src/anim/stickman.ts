// How the stickman's rig (src/rig/data/stickman.json) drives its model
// (blender/models/stickman/). MODELS.md describes the model's parts.
import stickman from '../rig/characters/stickman';
import type { BoneSpec, RigSpec } from './solve';

// The model's limbs end in a round tip, with no part for a hand or a foot. The lengths are the
// rig's stand frame, the ones the model was built with.
const FOREARM = 17.9;
const SHIN = 33.1;
// A leg leaves the pelvis 6 degrees from the vertical, and the shin runs on in the thigh's line.
const KNEE = [0, -33.3607, 3.4731] as const;
const KNEE_LENGTH = Math.hypot(...KNEE);

const limbs = (side: 'near' | 'far'): BoneSpec[] => {
  const z = side === 'near' ? 1 : -1;
  return [
    // In the T-pose the arms point at and away from the camera. Lowered into the game plane, the
    // side that was up faces the camera on the near arm, and the side that was down on the far one.
    { part: `${side}UpperArm`, from: 'chest', to: `${side}Elbow`, camera: [0, z, 0] },
    {
      part: `${side}Forearm`,
      from: `${side}Elbow`,
      to: `${side}Hand`,
      tip: [0, 0, z * FOREARM],
      camera: [0, z, 0],
    },
    { part: `${side}Thigh`, from: 'pelvis', to: `${side}Knee` },
    {
      part: `${side}Shin`,
      from: `${side}Knee`,
      to: `${side}Foot`,
      tip: [0, (KNEE[1] / KNEE_LENGTH) * SHIN, (z * KNEE[2] * SHIN) / KNEE_LENGTH],
    },
  ];
};

export const spec: RigSpec = {
  root: { part: 'pelvis', joint: 'pelvis' },
  bones: [
    { part: 'lowerSpine', from: 'pelvis', to: 'spine' },
    { part: 'chest', from: 'spine', to: 'chest' },
    // The rig's `neck` joint is a point on the head's outline; the model's neck runs to its centre.
    { part: 'neck', from: 'chest', to: 'head' },
    ...limbs('near'),
    ...limbs('far'),
  ],
  // The head stays level and shows its face to the game camera, as every sprite frame does. That
  // turn is not in the rig; the angles are the ones that matched the stand sprite (MODELS.md).
  attach: [
    { part: 'head', joint: 'head', yaw: -82 },
    { part: 'face', joint: 'head', yaw: -74 },
  ],
  // Both arms leave the chest joint, so in the game plane they would lie inside each other and
  // inside the spine. The near arm is kept in front of the spine and the far arm behind it. The
  // legs keep the depths of the model's rest pose (3.5 at the knee, 6.9 at the foot).
  depth: { nearElbow: 5, nearHand: 7, farElbow: -5, farHand: -7 },
  // The punch draws the near arm across the face. The head's shell is 18.75 in radius, its
  // opening shows the face out to about 15 from the centre, and a limb is 2 in radius.
  clear: [{ joint: 'head', radius: 18.75, within: 15, margin: 3 }],
};

export default { character: stickman, spec };
