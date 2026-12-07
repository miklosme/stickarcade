// Rigid 3D prop definitions (the four power-ups) for the Cast layer.
//
// Unlike the rigged characters and crate in src/anim/index.ts, these props have no skeleton or
// rig JSON; they load straight from blender/models/<id>/<id>-body.glb and receive a deterministic
// render-only 3D tilt/rock driven purely by game state (actor fields and game tickCount) so their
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
  /** Deterministic render-only 3D orientation from actor fields and game tickCount. */
  pose(actor: Actor | null, tick: number): PropPose;
}

const DEG = Math.PI / 180;

/**
 * Continuous phase in radians for floating pick-ups.
 *
 * In live play, `actor.pulse` advances by 4 deg/tick (wrapping seamlessly at 360 deg = 2*pi) and
 * `tick` advances by 1/tick (2 deg/tick here), for a 6 deg/tick (2.0 s at 30 fps) gentle rock.
 * In staged frames (`pulse = 0, tick = 0`), `phase = 0` so `cos(phase) = 1` presents a clear
 * three-quarter angle instead of a flat dead-on view. Freezing the game freezes both inputs.
 */
export function floatPhase(actor: Actor | null, tick: number): number {
  const pulse = actor ? actor.pulse : 0;
  return (pulse * Math.PI) / 180 + tick * (Math.PI / 90);
}

export const CAST_PROPS: readonly PropDef[] = [
  {
    id: 'models/powerup-hp',
    sprite: 's_powerup_hp',
    pose(actor, tick) {
      const p = floatPhase(actor, tick);
      return {
        yaw: 20 * DEG * Math.cos(p),
        pitch: (-6 + 4 * Math.sin(p)) * DEG,
      };
    },
  },
  {
    id: 'models/powerup-shield',
    sprite: 's_powerup_shield',
    pose(actor, tick) {
      const p = floatPhase(actor, tick);
      return {
        yaw: 18 * DEG * Math.cos(p),
        pitch: (-5 + 3.5 * Math.sin(p)) * DEG,
      };
    },
  },
  {
    id: 'models/powerup-bonus',
    sprite: 's_powerup_bonus',
    pose(actor, tick) {
      const p = floatPhase(actor, tick);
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
