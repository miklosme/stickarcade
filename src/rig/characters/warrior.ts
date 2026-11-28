// Not rigged yet: see RIGGING.md. Fill skeletons, timing (from src/game/engine.ts)
// and src/rig/data/warrior.json; the review page lists the character once it has animations.
import type { Character } from '../character';
import rig from '../data/warrior.json';
import type { RigFile } from '../skeletons';

const warrior: Character = {
  id: 'warrior',
  label: 'Warrior (s_skeleton_*)',
  rig: rig as unknown as RigFile,
  skeletons: {},
  timing: {},
};

export default warrior;
