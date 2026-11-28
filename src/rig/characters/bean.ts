// Not rigged yet: see RIGGING.md. Fill skeletons, timing (from src/game/engine.ts)
// and src/rig/data/bean.json; the review page lists the character once it has animations.
import type { Character } from '../character';
import rig from '../data/bean.json';
import type { RigFile } from '../skeletons';

const bean: Character = {
  id: 'bean',
  label: 'Bean (s_bean_*)',
  rig: rig as unknown as RigFile,
  skeletons: {},
  timing: {},
};

export default bean;
