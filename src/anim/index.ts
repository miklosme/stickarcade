// Models that can be posed from their rig, by the model's folder under blender/.
import type { Character } from '../rig/character';
import type { RigSpec } from './solve';
import stickman from './stickman';

export interface AnimatedModel {
  character: Character;
  spec: RigSpec;
}

export const animated: Record<string, AnimatedModel> = {
  'models/stickman': stickman,
};
