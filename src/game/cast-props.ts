// Rigid 3D prop definitions (the four power-ups) for the Cast layer.
//
// Unlike the rigged characters and crate in src/anim/index.ts, these props have no skeleton or
// rig JSON; they load straight from blender/models/<id>/<id>-body.glb and receive a deterministic
// render-only 3D tilt/rock driven purely by game state (the game's tickCount) so their
// volume reads clearly under the orthographic game camera while staying inside each Original
// sprite's silhouette.
import type { Actor } from './engine';

export interface PropPose {
  /** Tilt around X in radians (applied after the engine's Z angle, before yaw). */
  pitch: number;
  /** Turn around Y in radians (positive turns the front face right, exposing the left side). */
  yaw: number;
}

export interface PropDef {
  /** Model folder under blender/, e.g. 'models/powerup-hp'. */
  id: string;
  /** Engine sprite name this 3D model replaces in world rendering. */
  sprite: string;
  /** Deterministic render-only 3D orientation from game state (today the game's tickCount only). */
  pose(actor: Actor | null, tick: number): PropPose;
}

const DEG = Math.PI / 180;

/**
 * Continuous phase in radians for floating pick-ups: 6 deg per game tick (a 2.0 s rock at 30 fps).
 *
 * It reads the game tick only. The engine's `pulse` is no input: collecting a pick-up replaces it
 * with a `fade` actor whose `pulse` restarts at 0, which would snap the model to another angle
 * while it fades out. In staged frames (`tick = 0`), `phase = 0` so `cos(phase) = 1` presents a
 * clear three-quarter angle instead of a flat dead-on view. Freezing the game freezes the tick.
 */
export function floatPhase(tick: number): number {
  return tick * (Math.PI / 30);
}

export const CAST_PROPS: readonly PropDef[] = [
  {
    id: 'models/powerup-hp',
    sprite: 's_powerup_hp',
    pose(_actor, tick) {
      const p = floatPhase(tick);
      return {
        yaw: 20 * DEG * Math.cos(p),
        pitch: (-6 + 4 * Math.sin(p)) * DEG,
      };
    },
  },
  {
    id: 'models/powerup-shield',
    sprite: 's_powerup_shield',
    pose(_actor, tick) {
      const p = floatPhase(tick);
      return {
        yaw: 18 * DEG * Math.cos(p),
        pitch: (-5 + 3.5 * Math.sin(p)) * DEG,
      };
    },
  },
  {
    id: 'models/powerup-bonus',
    sprite: 's_powerup_bonus',
    pose(_actor, tick) {
      const p = floatPhase(tick);
      return {
        yaw: (2 + 20 * Math.cos(p)) * DEG,
        pitch: (-4 + 3 * Math.sin(p)) * DEG,
      };
    },
  },
  {
    id: 'models/powerup-wheel',
    sprite: 's_powerup_wheel',
    pose() {
      // Spins around its own local Z axle via the engine's `angle`; this slight fixed three-quarter
      // tilt reveals the bevelled teeth, rim thickness, raised hub and protruding wooden bar.
      return {
        yaw: 20 * DEG,
        pitch: -6 * DEG,
      };
    },
  },
];
