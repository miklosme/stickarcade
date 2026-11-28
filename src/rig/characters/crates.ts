// Crates. Poses: src/rig/data/crates.json, measured by scripts/rig-crates-fit.ts.
// Timing: src/game/engine.ts (dropBox(), the box Step, hit(), breakBox(),
// animate()) and PORTING.md (scripts/drop_box.gml, o_box).
//
// Skeleton design: every crate sprite draws the same crate (≈86 px square
// front face, diagonal brace, same art) as ONE rigid piece. No lid, loose
// plank or fragment is ever drawn: breaking removes the crate actor and
// spawns separate s_plank / s_smoke actors (s_plank's 4 frames are random
// piece variants picked by index with image_speed 0, not an animation, so
// it is not rigged). So all five sprites share one topology: the four outer
// corners of the face, named for the crate at rest (the drawn brace runs
// bottomLeft → topRight), plus the edges and the brace as bones. The corners
// keep their identity through every rotation, so the 3D crate can take its
// position, rotation (and any squash) straight from them.
import type { Character } from '../character';
import rig from '../data/crates.json';
import type { RigFile, SkeletonDef } from '../skeletons';
import { spriteMask, type AnimTiming } from '../timing';

const crate: SkeletonDef = {
  id: 'crate',
  label: 'Crate (rigid block, front face)',
  joints: [
    { id: 'topLeft', side: 'center', label: 'Top-left corner (at rest)' },
    { id: 'topRight', side: 'center', label: 'Top-right corner (at rest; brace end)' },
    { id: 'bottomRight', side: 'center', label: 'Bottom-right corner (at rest)' },
    { id: 'bottomLeft', side: 'center', label: 'Bottom-left corner (at rest; brace end)' },
  ],
  bones: [
    ['topLeft', 'topRight'],
    ['topRight', 'bottomRight'],
    ['bottomRight', 'bottomLeft'],
    ['bottomLeft', 'topLeft'],
    // the drawn diagonal brace; also catches shear
    ['bottomLeft', 'topRight'],
  ],
};

// Every crate collides with s_box3's mask (dropBox sets b.mask = 's_box3'),
// whatever it shows, including while it rolls.
const mask = spriteMask('s_box3');

// Landing animations. dropBox() creates the crate at Y = 0 showing frame 0
// with image_speed 0 (vy 10, gravity +1). On reaching the ground the Step
// sets image_speed 0.5 and plays 'impact'; animate() then stops on the last
// frame (box, like deadplayer, holds). A headbutt (s_stickman_headup frame 6)
// or a rolling wheel breaks a resting crate at once: breakBox() removes it
// and spawns planks and smoke, with no crate animation.
const landing = (extra: AnimTiming['events'] = []): AnimTiming => ({
  speed: 0.5,
  mode: 'hold',
  mask,
  events: [
    { frame: 0, kind: 'sound', label: 'held while falling; lands: impact, playback starts' },
    ...extra,
  ],
});

// hit() (a punch or kick hitbox on a resting, unkicked crate) picks roll1 or
// roll2, frame 0, image_speed 0.5, facing the player. Each step hitX moves
// 10 px and an enemy on the ground there breaks the crate early (and dies,
// unless a warrior). Otherwise the Step breaks it once image_index > 11,
// moving x by 210: frames 12–23 are never shown in play.
const roll: AnimTiming = {
  speed: 0.5,
  mode: 'once',
  mask,
  events: [
    { frame: 0, kind: 'state', label: 'hit: kicked, rolls toward facing (hitX +10/step finds enemies)' },
    {
      frame: 11,
      kind: 'state',
      label: 'last frame shown: breaks next step at x + 210 (break sound, planks, smoke)',
    },
  ],
};

const crates: Character = {
  id: 'crates',
  label: 'Crates (s_box*)',
  rig: rig as unknown as RigFile,
  skeletons: { crate },
  timing: {
    s_box1: landing(),
    s_box2: landing([{ frame: 9, kind: 'sound', label: 'impact (lands from the tumble)' }]),
    s_box3: landing(),
    s_box_roll1: roll,
    s_box_roll2: roll,
  },
};

export default crates;
