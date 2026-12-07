// Models that can be posed from their rig, by the model's folder under blender/.
import type { Character } from '../rig/character';
import type { RigSpec } from './solve';
import bean from './bean';
import sheep from './sheep';
import octopus from './octopus';
import stickman from './stickman';
import skeleton from './skeleton';
import crate from './crate';

export interface AnimatedModel {
  character: Character;
  spec: RigSpec;
  /**
   * Rig joints the model does not pass through (the sheep's leg pivots). The shared test skips
   * them; the model's own test says how near it comes.
   */
  offRig?: string[];
  /** Other GLBs of the model's folder that the spec drives, by part name (the octopus's tentacle). */
  gear?: string[];
}

export const animated: Record<string, AnimatedModel> = {
  'models/bean': bean,
  'models/sheep': sheep,
  'models/octopus': octopus,
  'models/stickman': stickman,
  'models/skeleton': skeleton,
  'models/crate': crate,
};
