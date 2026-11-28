// Not rigged yet: see RIGGING.md. Fill skeletons, timing (from src/game/engine.ts)
// and src/rig/data/crates.json; the review page lists the character once it has animations.
import type { Character } from '../character';
import rig from '../data/crates.json';
import type { RigFile } from '../skeletons';

const crates: Character = {
  id: 'crates',
  label: 'Crates (s_box*)',
  rig: rig as unknown as RigFile,
  skeletons: {},
  timing: {},
};

export default crates;
