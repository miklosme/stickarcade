// Static 3D models of the game's objects. Conventions are in MODELS.md.
import type { Object3D } from 'three';

export type ModelStatus = 'placeholder' | 'draft' | 'ready';

/** What the preview knows about a model before its code is loaded. Lives in registry.ts. */
export interface ModelMeta {
  /** Also the rig character id (src/rig/characters/<id>.ts). */
  id: string;
  label: string;
  /** The original sprite frame the model reproduces. */
  sprite: string;
  frame: number;
  /** The colour the game multiplies the sprite by (the player is drawn black). */
  spriteTint?: number;
  /** Concept renders to model from, as paths under concept-art/renders/. */
  references: string[];
}

/** The default export of src/models/creatures/<id>.ts. */
export interface ModelSource {
  status: ModelStatus;
  /** Judgment calls and known deviations, shown in the preview. One short sentence each. */
  notes: string[];
  /**
   * The depth (z, toward the game camera) the model gives each rig joint of its
   * sprite frame, by joint id. The rig only knows x and y; this is where the
   * modeller says how far each joint sits from the z = 0 plane. Joints left out
   * stay at 0. The preview draws the skeleton through these points.
   */
  jointDepth?: Record<string, number>;
  /**
   * The azimuth (degrees, as in the preview) from which the model's face is
   * seen head on. Sprites are often three-quarter drawings, so a faithful pose
   * has the face turned toward the game camera. Leave out when it looks along
   * the facing direction (90).
   */
  faceAz?: number;
  /**
   * Builds a fresh copy of the model. Model space: 1 unit = 1 original sprite
   * pixel, the origin is the sprite origin (the ground contact point), +X is
   * the facing direction, +Y is up and +Z points at the game camera (the near
   * side). Name every part; the preview lists them.
   */
  build(): Object3D;
}

export type Model = ModelMeta & ModelSource;
