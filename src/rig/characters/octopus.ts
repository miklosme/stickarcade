// Not rigged yet: see RIGGING.md. Fill skeletons, timing (from src/game/engine.ts)
// and src/rig/data/octopus.json; the review page lists the character once it has animations.
import type { Character } from '../character';
import rig from '../data/octopus.json';
import type { RigFile } from '../skeletons';

const octopus: Character = {
  id: 'octopus',
  label: 'Octopus (s_oct_*)',
  rig: rig as unknown as RigFile,
  skeletons: {},
  timing: {},
};

export default octopus;
