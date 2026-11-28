// Not rigged yet: see RIGGING.md. Fill skeletons, timing (from src/game/engine.ts)
// and src/rig/data/sheep.json; the review page lists the character once it has animations.
import type { Character } from '../character';
import rig from '../data/sheep.json';
import type { RigFile } from '../skeletons';

const sheep: Character = {
  id: 'sheep',
  label: 'Sheep (s_sheep_*)',
  rig: rig as unknown as RigFile,
  skeletons: {},
  timing: {},
};

export default sheep;
