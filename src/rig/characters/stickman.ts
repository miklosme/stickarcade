// The player. Poses: src/rig/data/stickman.json. Timing: src/game/engine.ts
// (attack(), animate(), the player Step) and PORTING.md.
import type { Character } from '../character';
import rig from '../data/stickman.json';
import { humanoid, type RigFile } from '../skeletons';
import { hitBox, spriteMask } from '../timing';

// The player always collides with the stand mask, whatever animation plays.
const mask = spriteMask('s_stickman_stand');

const stickman: Character = {
  id: 'stickman',
  label: 'Stickman (player)',
  rig: rig as unknown as RigFile,
  skeletons: { humanoid },
  timing: {
    s_stickman_stand: { speed: 0.5, mode: 'loop', mask },
    s_stickman_run: {
      speed: 0.5,
      mode: 'loop',
      mask,
      events: [{ frame: 2, kind: 'sound', label: 'footstep' }],
    },
    s_stickman_punch: {
      speed: 0.5,
      mode: 'once',
      mask,
      events: [
        { frame: 3, kind: 'sound', label: 'swing' },
        { frame: 6, kind: 'hit', label: 'punch hit', box: hitBox(60, -140) },
      ],
    },
    s_stickman_headup: {
      speed: 0.5,
      mode: 'once',
      mask,
      events: [{ frame: 6, kind: 'hit', label: 'punch hit + crate breaks', box: hitBox(60, -140) }],
    },
    s_stickman_kick: {
      speed: 0.6,
      mode: 'once',
      mask,
      events: [
        { frame: 3, kind: 'sound', label: 'swing' },
        // image_index passes 4 at 4.2 (step 7)
        { frame: 4, kind: 'hit', label: 'kick hit', box: hitBox(42, -35) },
      ],
    },
    s_stickman_die: { speed: 0.3, mode: 'hold' },
  },
};

export default stickman;
