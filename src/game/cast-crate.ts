// Procedural painted wood surface for the 3D crate model (blender/models/crate/crate-body.glb).
//
// The crate GLB is one mesh of 43 disconnected bevelled pieces (12 non-overlapping 45° mitered
// frame beams, 1 inner core, and on each of the 6 faces: 3 deeply recessed upright inner boards,
// 1 rear diagonal brace, 1 front diagonal brace) with vertex colours and no UVs. At model-prepare
// time we classify each connected component in object space, write per-piece grain and face-layout
// attributes onto the geometry, and replace the flat `wood` material with `CrateWoodMaterial`, a
// MeshStandardMaterial subclass whose shader adds broad hand-painted wood grain, seamless beam
// wrap across rounded outer corners, miter/recess cavity crevices, and object-space contact AO.
// Everything lives in object space so the surface turns and tumbles cleanly with the 3D crate.
import * as THREE from 'three';

/** Colour palette (sRGB hex) for `CrateWoodMaterial`. */
export interface CrateWoodPalette {
  /** Outer frame beams (mid body). */
  frame: number;
  /** Front diagonal brace (warm sunlit honey-caramel). */
  frontBrace: number;
  /** Rear diagonal brace (bright warm wood, distinct from the recessed inner boards). */
  rearBrace: number;
  /** Recessed inner vertical planks (deep shaded warm wood behind the frame and X-brace). */
  innerBoard: number;
  /** Broad lighter painted grain bands and bevel catchlights. */
  grainLight: number;
  /** Broad darker painted grain bands and tapering brushstrokes. */
  grainDark: number;
  /** Deep warm umber for plank seams, corner miters, and contact crevices (never grey/black). */
  crevice: number;
  /** Inner core box seen through the gaps between recessed planks. */
  core: number;
}

/**
 * Default wood base colours (sRGB hex), kept in one place so they can be retuned together if the
 * Cast lighting rig changes or overridden per variant via `CrateWoodMaterialOptions.palette`.
 * Tuned under the current CastRenderer rig toward `crate.webp`, `turnaround-crate.webp`,
 * `material-board.webp`, and `scene-action.webp`.
 */
export const CRATE_WOOD_PALETTE: Readonly<CrateWoodPalette> = {
  frame: 0xec9e58,
  frontBrace: 0xf0a661,
  rearBrace: 0xdb8e4d,
  innerBoard: 0xad622e,
  grainLight: 0xf8c282,
  grainDark: 0xa25929,
  crevice: 0x260c03,
  core: 0x1c0902,
};

export interface CrateWoodMaterialOptions extends THREE.MeshStandardMaterialParameters {
  /** Optional partial palette overrides (for future per-crate wood tone variants). */
  palette?: Partial<CrateWoodPalette>;
  /** Optional grain pattern seed offset (0 for the default crate). */
  grainSeed?: number;
}

const CRATE_HALF_SIDE = 43.0; // crate.py: H = S / 2 = 43.0
const CRATE_OPEN_HALF = 31.6; // crate.py: H - FW = 43.0 - 11.4
const FRONT_BRACE_HALF_W = 6.3; // crate.py: w = 12.6
const REAR_BRACE_HALF_W = 5.6; // crate.py: w = 11.2
const FRAME_HALF_W = 5.7; // crate.py: FW / 2 = 5.7

export const enum CratePartKind {
  Core = 0,
  InnerBoard = 1,
  RearBrace = 2,
  FrontBrace = 3,
  Frame = 4,
}

export interface CrateComponentSummary {
  core: number;
  frame: number;
  innerBoard: number;
  rearBrace: number;
  frontBrace: number;
}

interface Component {
  verts: number[];
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
  center: [number, number, number];
  kind: CratePartKind;
  faceAxis: number; // 0=X, 1=Y, 2=Z, -1 for core/frame
  faceSign: number; // +1 or -1
  faceKey: number; // 0..5 for face parts, -1 otherwise
}

function findConnectedComponents(geometry: THREE.BufferGeometry): Component[] {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const index = geometry.getIndex();
  const nVerts = pos.count;

  const parent = new Int32Array(nVerts);
  for (let i = 0; i < nVerts; i++) parent[i] = i;

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  if (index) {
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      union(arr[i]!, arr[i + 1]!);
      union(arr[i + 1]!, arr[i + 2]!);
    }
  } else {
    for (let i = 0; i < nVerts; i += 3) {
      union(i, i + 1);
      union(i + 1, i + 2);
    }
  }

  const byRoot = new Map<number, Component>();
  for (let v = 0; v < nVerts; v++) {
    const r = find(v);
    let comp = byRoot.get(r);
    if (!comp) {
      comp = {
        verts: [],
        min: [Infinity, Infinity, Infinity],
        max: [-Infinity, -Infinity, -Infinity],
        size: [0, 0, 0],
        center: [0, 0, 0],
        kind: CratePartKind.Core,
        faceAxis: -1,
        faceSign: 0,
        faceKey: -1,
      };
      byRoot.set(r, comp);
    }
    comp.verts.push(v);
    const x = pos.getX(v);
    const y = pos.getY(v);
    const z = pos.getZ(v);
    if (x < comp.min[0]) comp.min[0] = x;
    if (y < comp.min[1]) comp.min[1] = y;
    if (z < comp.min[2]) comp.min[2] = z;
    if (x > comp.max[0]) comp.max[0] = x;
    if (y > comp.max[1]) comp.max[1] = y;
    if (z > comp.max[2]) comp.max[2] = z;
  }

  const comps = [...byRoot.values()];
  const bracesByFace = new Map<number, Component[]>();
  for (const c of comps) {
    for (let k = 0; k < 3; k++) {
      c.size[k] = c.max[k]! - c.min[k]!;
      c.center[k] = (c.max[k]! + c.min[k]!) * 0.5;
    }
    const sorted = [...c.size].sort((a, b) => a - b);
    const minDim = sorted[0]!;
    const midDim = sorted[1]!;
    const maxDim = sorted[2]!;

    if (minDim > 55) {
      c.kind = CratePartKind.Core;
    } else if (maxDim > 80) {
      c.kind = CratePartKind.Frame;
    } else {
      const faceAxis =
        c.size[0] <= c.size[1] && c.size[0] <= c.size[2]
          ? 0
          : c.size[1] <= c.size[2]
            ? 1
            : 2;
      const faceSign = c.center[faceAxis]! >= 0 ? 1 : -1;
      c.faceAxis = faceAxis;
      c.faceSign = faceSign;
      c.faceKey = faceAxis * 2 + (faceSign > 0 ? 0 : 1);
      if (midDim < 30) {
        c.kind = CratePartKind.InnerBoard;
      } else {
        const list = bracesByFace.get(c.faceKey) ?? [];
        list.push(c);
        bracesByFace.set(c.faceKey, list);
      }
    }
  }
  // Classify each face's brace pair by radial depth from the crate centre so deeper/shallower
  // recess layouts in crate.py never misclassify FrontBrace vs RearBrace.
  for (const list of bracesByFace.values()) {
    list.sort((a, b) => Math.abs(b.center[b.faceAxis]!) - Math.abs(a.center[a.faceAxis]!));
    if (list[0]) list[0].kind = CratePartKind.FrontBrace;
    for (let i = 1; i < list.length; i++) list[i]!.kind = CratePartKind.RearBrace;
  }
  return comps;
}

/** Two in-plane axes `(uAxis, vAxis)` for a given face normal axis `0|1|2`. */
function faceAxes(normalAxis: number): [number, number] {
  if (normalAxis === 2) return [0, 1]; // ±Z face -> (X, Y)
  if (normalAxis === 0) return [2, 1]; // ±X face -> (Z, Y)
  return [0, 2]; // ±Y face -> (X, Z)
}

/**
 * Principal 2D unit direction along a diagonal brace in its face's `(u, v)` plane, computed from
 * the covariance of its vertices so no face-sign assumptions are needed.
 */
function principalDir2D(
  pos: THREE.BufferAttribute,
  verts: number[],
  uAxis: number,
  vAxis: number,
): [number, number] {
  let mu = 0;
  let mv = 0;
  const n = verts.length;
  for (const v of verts) {
    mu += pos.getComponent(v, uAxis);
    mv += pos.getComponent(v, vAxis);
  }
  mu /= n;
  mv /= n;
  let uu = 0;
  let vv = 0;
  let uv = 0;
  for (const v of verts) {
    const du = pos.getComponent(v, uAxis) - mu;
    const dv = pos.getComponent(v, vAxis) - mv;
    uu += du * du;
    vv += dv * dv;
    uv += du * dv;
  }
  const angle = 0.5 * Math.atan2(2 * uv, uu - vv);
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  if (dx < 0 || (Math.abs(dx) < 1e-4 && dy < 0)) {
    dx = -dx;
    dy = -dy;
  }
  return [dx, dy];
}

function vertexDeclarations(): string {
  return `
attribute vec4 aCrateGrain;
attribute vec4 aCrateFace;
varying vec3 vCrateLocalPos;
varying vec3 vCrateLocalNormal;
varying vec4 vCrateGrain;
varying vec4 vCrateFace;
`;
}

function vertexBody(): string {
  return `
  vCrateLocalPos = position;
  vCrateLocalNormal = normalize(normal);
  vCrateGrain = aCrateGrain;
  vCrateFace = aCrateFace;
`;
}

function fragmentDeclarations(): string {
  return `
uniform vec3 uWoodFrame;
uniform vec3 uWoodFrontBrace;
uniform vec3 uWoodRearBrace;
uniform vec3 uWoodInnerBoard;
uniform vec3 uWoodGrainLight;
uniform vec3 uWoodGrainDark;
uniform vec3 uWoodCrevice;
uniform vec3 uWoodCore;
uniform float uWoodSeed;

varying vec3 vCrateLocalPos;
varying vec3 vCrateLocalNormal;
varying vec4 vCrateGrain;
varying vec4 vCrateFace;

float crateHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float crateNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(crateHash(i), crateHash(i + vec2(1.0, 0.0)), u.x),
    mix(crateHash(i + vec2(0.0, 1.0)), crateHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Broad hand-painted wood grain along a board's length: organic flowing light-dark-light bands
// across narrow planks and braces, broader multi-band grain on wide inner planks, plus sparse
// tapering brushstrokes.
vec3 paintWoodBoard(vec3 baseCol, float along, float across, float halfW, float seed, bool widePlank) {
  float w1 = crateNoise(vec2(along * 0.036 + seed * 3.17, across * 0.08 + seed * 1.41)) - 0.5;
  float w2 = crateNoise(vec2(along * 0.082 - seed * 2.13, across * 0.16 + seed * 4.29)) - 0.5;
  float warpedAcross = across + w1 * 2.8 + w2 * 1.0;

  // Slight deterministic board-to-board tone variation (DESIGN.md: small value drift per board).
  float boardDrift = (fract(sin(seed * 19.73) * 43758.5453) - 0.5) * 0.10;
  vec3 col = baseCol * (1.0 + boardDrift);

  // Broad painterly tonal blotch along the length of the board (subtle, low contrast).
  float lengthTone = crateNoise(vec2(along * 0.024 + seed * 6.1, seed * 2.3)) - 0.5;
  col *= 1.0 + lengthTone * 0.09;

  if (widePlank) {
    // ~20 px wide inner board: 2-3 broad wavy vertical grain bands + soft tapering brush streaks,
    // scaled relative to the recessed base tone so cavities stay deeply shaded behind the frame.
    float gWave = sin(warpedAcross * 0.48 + seed * 2.1 + w1 * 1.5);
    float darkBand = smoothstep(-0.15, 0.72, -gWave);
    float lightBand = smoothstep(0.18, 0.82, gWave);
    float streak = smoothstep(0.55, 0.84, crateNoise(vec2(along * 0.030 + seed * 5.3, warpedAcross * 0.42 + seed)));
    vec3 innerDark = baseCol * vec3(0.58, 0.50, 0.42);
    vec3 innerLight = mix(baseCol, uWoodGrainLight, 0.34);
    col = mix(col, innerDark, darkBand * 0.42 + streak * 0.26);
    col = mix(col, innerLight, lightBand * 0.24);
  } else {
    // 11..12.6 px frame beam or diagonal brace: organic asymmetric light-dark-light painted grain
    // meandering gently along the board, with tapering darker grain streaks.
    float off = (fract(sin(seed * 37.13) * 43758.5453) - 0.5) * 0.42;
    float uNorm = warpedAcross / max(halfW, 1.0);
    float uMeander = uNorm + off + w1 * 0.52;
    float mainBand = exp(-pow(uMeander * 2.15, 2.0));
    float grainWave = smoothstep(0.25, 0.88, sin(warpedAcross * 0.72 + seed * 2.7 + w1 * 2.4));
    float sideLight = smoothstep(0.26, 0.74, abs(uMeander)) * (1.0 - smoothstep(0.82, 1.04, abs(across) / max(halfW, 1.0)));
    float stroke = smoothstep(0.56, 0.85, crateNoise(vec2(along * 0.032 + seed * 7.1, warpedAcross * 0.52 - seed * 1.9)));
    float lightStreak = smoothstep(0.60, 0.87, crateNoise(vec2(along * 0.036 - seed * 4.3, warpedAcross * 0.46 + seed * 2.7)));
    col = mix(col, uWoodGrainDark, mainBand * 0.32 + grainWave * 0.17 + stroke * 0.22);
    col = mix(col, uWoodGrainLight, sideLight * 0.26 + lightStreak * 0.18);
  }

  return col;
}
`;
}

function fragmentColorHook(): string {
  return `
  #include <color_fragment>
  {
    float partType = floor(vCrateGrain.w + 0.5);
    float along = vCrateGrain.x;
    float across = vCrateGrain.y;
    float seed = vCrateGrain.z + uWoodSeed;

    vec3 woodCol = uWoodFrame;
    float ao = 1.0;

    if (partType < 0.5) {
      // Core: deep warm shadow behind plank gaps.
      woodCol = uWoodCore;
    } else if (partType < 1.5) {
      // Inner recessed vertical planks: painted grain + plank seams + frame & X-brace crevices.
      float halfW = 10.0;
      woodCol = paintWoodBoard(uWoodInnerBoard, along, across, halfW, seed, true);

      // Plank edge bevel highlight just inside the edge, then dark seam right at the gap.
      float edgeDist = halfW - abs(across);
      float edgeRim = smoothstep(0.8, 2.0, edgeDist) * (1.0 - smoothstep(2.0, 3.6, edgeDist));
      woodCol = mix(woodCol, uWoodGrainLight, edgeRim * 0.12);
      float seamDark = 1.0 - smoothstep(0.3, 2.0, edgeDist);
      ao *= mix(1.0, 0.14, seamDark);

      // Analytical contact AO / cavity shadow under outer frame and both diagonal braces.
      vec2 fuv = vCrateFace.xy;
      float dFrame = ${CRATE_OPEN_HALF.toFixed(1)} - max(abs(fuv.x), abs(fuv.y));
      float frameAO = 1.0 - smoothstep(0.0, 7.2, dFrame);
      float dFront = abs(vCrateFace.z) - ${FRONT_BRACE_HALF_W.toFixed(2)};
      float frontAO = 1.0 - smoothstep(-0.3, 5.4, dFront);
      float dRear = abs(vCrateFace.w) - ${REAR_BRACE_HALF_W.toFixed(2)};
      float rearAO = 1.0 - smoothstep(-0.3, 4.8, dRear);
      float contact = max(frameAO, max(frontAO, rearAO));
      ao *= mix(1.0, 0.16, contact * contact * 0.50 + contact * 0.50);
    } else if (partType < 2.5) {
      // Rear diagonal brace: warm wood clearly separated from inner boards, with crisp
      // contact shadow where the front brace crosses over it and where it tucks under the frame.
      woodCol = paintWoodBoard(uWoodRearBrace, along, across, ${REAR_BRACE_HALF_W.toFixed(2)}, seed, false);

      float edgeDist = ${REAR_BRACE_HALF_W.toFixed(2)} - abs(across);
      float edgeDark = 1.0 - smoothstep(0.0, 1.3, edgeDist);
      ao *= mix(1.0, 0.56, edgeDark);

      vec2 fuv = vCrateFace.xy;
      float dFrame = ${CRATE_OPEN_HALF.toFixed(1)} - max(abs(fuv.x), abs(fuv.y));
      float frameAO = 1.0 - smoothstep(0.0, 5.4, dFrame);
      float dFront = abs(vCrateFace.z) - ${FRONT_BRACE_HALF_W.toFixed(2)};
      float frontCrossAO = 1.0 - smoothstep(-0.4, 5.0, dFront);
      float contact = max(frameAO * 0.85, frontCrossAO);
      ao *= mix(1.0, 0.24, contact);
    } else if (partType < 3.5) {
      // Front diagonal brace: bright honey-caramel wood with clear light-dark-light grain bands
      // and crisp bevelled edges so it pops cleanly over the rear brace and inner boards.
      woodCol = paintWoodBoard(uWoodFrontBrace, along, across, ${FRONT_BRACE_HALF_W.toFixed(2)}, seed, false);

      float edgeDist = ${FRONT_BRACE_HALF_W.toFixed(2)} - abs(across);
      float edgeDark = 1.0 - smoothstep(0.0, 1.25, edgeDist);
      ao *= mix(1.0, 0.68, edgeDark);

      vec2 fuv = vCrateFace.xy;
      float dFrame = ${CRATE_OPEN_HALF.toFixed(1)} - max(abs(fuv.x), abs(fuv.y));
      float frameAO = 1.0 - smoothstep(0.0, 3.8, dFrame);
      ao *= mix(1.0, 0.56, frameAO);
    } else {
      // Outer frame: 12 non-overlapping 45° mitered beams. Each beam carries its own continuous
      // along/across grain coordinates so grain wraps seamlessly over the rounded outer bevels
      // with zero face-boundary seam, while real 3D miter V-grooves separate adjacent beams.
      woodCol = paintWoodBoard(uWoodFrame, along, across, ${(FRAME_HALF_W * 1.45).toFixed(2)}, seed, false);

      // vCrateFace for Frame parts holds: (dMiter, cavityDepth, outerRidgeProx, 0)
      float dMiter = vCrateFace.x;
      float cavityDepth = vCrateFace.y;
      float outerRidge = vCrateFace.z;

      // Subtle warm catchlight along the rounded outer cube ridge so 3D edges read at phone size.
      woodCol = mix(woodCol, uWoodGrainLight, outerRidge * 0.28);

      // Crisp warm-umber shadow tucked into the physical 45° miter V-groove on outer faces.
      float onOuter = 1.0 - smoothstep(1.2, 3.2, cavityDepth);
      float miterGroove = (1.0 - smoothstep(0.25, 1.45, dMiter)) * onOuter;
      float miterLip = smoothstep(1.2, 2.2, dMiter) * (1.0 - smoothstep(2.2, 3.6, dMiter)) * onOuter;
      woodCol = mix(woodCol, uWoodGrainLight, miterLip * 0.22);
      ao *= mix(1.0, 0.28, miterGroove);

      // Progressive cavity AO down the inner step-in walls toward the recessed opening.
      float wallAO = smoothstep(1.2, 9.2, cavityDepth);
      ao *= mix(1.0, 0.62, wallAO);
    }

    // Apply warm crevice shading (tinted toward uWoodCrevice, never neutral grey/black).
    vec3 finalWood = mix(uWoodCrevice, woodCol, ao);
    diffuseColor.rgb = diffuseColor.rgb * finalWood;
  }
`;
}

/**
 * MeshStandardMaterial subclass for the crate's painted wood. Overrides `clone()` implicitly via
 * Three.js's `new this.constructor().copy(this)` so `CastRenderer`'s per-instance material cloning
 * keeps the procedural wood shader intact without modifying `src/game/cast.ts`.
 *
 * Variant hook: pass `palette` and/or `grainSeed` in the constructor options (or update the
 * `woodUniforms` after compile / on clone) to give individual crates distinct wood tones and grain.
 */
export class CrateWoodMaterial extends THREE.MeshStandardMaterial {
  readonly palette: CrateWoodPalette;
  grainSeed: number;

  constructor(options?: CrateWoodMaterialOptions) {
    const { palette, grainSeed = 0, ...parameters } = options ?? {};
    super({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      vertexColors: false,
      ...parameters,
    });
    this.name = 'wood';
    this.palette = { ...CRATE_WOOD_PALETTE, ...palette };
    this.grainSeed = grainSeed;
    this.customProgramCacheKey = () => 'stickarcade-crate-wood-v2';
    this.onBeforeCompile = (shader) => {
      shader.uniforms.uWoodFrame = { value: new THREE.Color(this.palette.frame) };
      shader.uniforms.uWoodFrontBrace = { value: new THREE.Color(this.palette.frontBrace) };
      shader.uniforms.uWoodRearBrace = { value: new THREE.Color(this.palette.rearBrace) };
      shader.uniforms.uWoodInnerBoard = { value: new THREE.Color(this.palette.innerBoard) };
      shader.uniforms.uWoodGrainLight = { value: new THREE.Color(this.palette.grainLight) };
      shader.uniforms.uWoodGrainDark = { value: new THREE.Color(this.palette.grainDark) };
      shader.uniforms.uWoodCrevice = { value: new THREE.Color(this.palette.crevice) };
      shader.uniforms.uWoodCore = { value: new THREE.Color(this.palette.core) };
      shader.uniforms.uWoodSeed = { value: this.grainSeed };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${vertexDeclarations()}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBody()}`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${fragmentDeclarations()}`)
        .replace('#include <color_fragment>', fragmentColorHook());
    };
  }

  override copy(source: this): this {
    super.copy(source);
    Object.assign(this.palette, source.palette);
    this.grainSeed = source.grainSeed;
    return this;
  }
}

/**
 * Classifies the crate mesh's connected components, attaches object-space grain & face-layout
 * attributes to its BufferGeometry, and installs `CrateWoodMaterial`.
 */
export function applyCrateSurface(
  template: THREE.Object3D,
  options?: CrateWoodMaterialOptions,
): CrateComponentSummary {
  const summary: CrateComponentSummary = {
    core: 0,
    frame: 0,
    innerBoard: 0,
    rearBrace: 0,
    frontBrace: 0,
  };

  template.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;

    const comps = findConnectedComponents(geom);

    // Precompute exact front and rear brace directions for each of the 6 faces.
    const faceFrontDir = new Map<number, [number, number]>();
    const faceRearDir = new Map<number, [number, number]>();
    for (const c of comps) {
      if (c.kind === CratePartKind.FrontBrace) {
        const [uAxis, vAxis] = faceAxes(c.faceAxis);
        faceFrontDir.set(c.faceKey, principalDir2D(pos, c.verts, uAxis, vAxis));
      } else if (c.kind === CratePartKind.RearBrace) {
        const [uAxis, vAxis] = faceAxes(c.faceAxis);
        faceRearDir.set(c.faceKey, principalDir2D(pos, c.verts, uAxis, vAxis));
      }
    }

    const grainAttr = new Float32Array(pos.count * 4);
    const faceAttr = new Float32Array(pos.count * 4);

    comps.forEach((c, compIdx) => {
      const seed = (compIdx + 1) * 1.6180339;
      if (c.kind === CratePartKind.Core) summary.core++;
      else if (c.kind === CratePartKind.Frame) summary.frame++;
      else if (c.kind === CratePartKind.InnerBoard) summary.innerBoard++;
      else if (c.kind === CratePartKind.RearBrace) summary.rearBrace++;
      else if (c.kind === CratePartKind.FrontBrace) summary.frontBrace++;

      if (c.kind === CratePartKind.Core) {
        for (const v of c.verts) {
          const i4 = v * 4;
          grainAttr[i4 + 2] = seed;
          grainAttr[i4 + 3] = c.kind;
        }
        return;
      }

      if (c.kind === CratePartKind.Frame) {
        // Each mitered beam runs along its longest axis (`beamAxis`), with cross-section on (o0, o1).
        const beamAxis =
          c.size[0] >= c.size[1] && c.size[0] >= c.size[2]
            ? 0
            : c.size[1] >= c.size[2]
              ? 1
              : 2;
        const [o0, o1] = beamAxis === 0 ? [1, 2] : beamAxis === 1 ? [0, 2] : [0, 1];
        const s0 = c.center[o0]! >= 0 ? 1 : -1;
        const s1 = c.center[o1]! >= 0 ? 1 : -1;
        const midCross = (CRATE_OPEN_HALF + CRATE_HALF_SIDE) * 0.5;

        for (const v of c.verts) {
          const along = pos.getComponent(v, beamAxis);
          const a0 = Math.abs(pos.getComponent(v, o0));
          const a1 = Math.abs(pos.getComponent(v, o1));
          // Continuous wrap coordinate across both outer faces and the rounded outer corner bevel,
          // offset from 0 so the dark central wood grain band stays on the flat faces, never on the ridge.
          const d0 = pos.getComponent(v, o0) * s0 - midCross;
          const d1 = pos.getComponent(v, o1) * s1 - midCross;
          const across = (d0 - d1) * 0.85 + 2.8;

          // Distance from the 45° miter plane (|along| == min(|o0|, |o1|)) and depth into cavity.
          const dMiter = Math.abs(Math.min(a0, a1) - Math.abs(along)) * Math.SQRT1_2;
          const cavityDepth = Math.max(0, CRATE_HALF_SIDE - Math.max(a0, a1));
          // Proximity to the rounded outer cube ridge where both cross-axes approach H.
          const ridgeDist = Math.hypot(CRATE_HALF_SIDE - a0, CRATE_HALF_SIDE - a1);
          const outerRidge = Math.max(0, Math.min(1, 1 - (ridgeDist - 0.8) / 3.2));

          const i4 = v * 4;
          grainAttr[i4] = along;
          grainAttr[i4 + 1] = across;
          grainAttr[i4 + 2] = seed;
          grainAttr[i4 + 3] = c.kind;

          faceAttr[i4] = dMiter;
          faceAttr[i4 + 1] = cavityDepth;
          faceAttr[i4 + 2] = outerRidge;
          faceAttr[i4 + 3] = 0;
        }
        return;
      }

      const [uAxis, vAxis] = faceAxes(c.faceAxis);
      const frontDir = faceFrontDir.get(c.faceKey) ?? [Math.SQRT1_2, Math.SQRT1_2];
      const rearDir = faceRearDir.get(c.faceKey) ?? [Math.SQRT1_2, -Math.SQRT1_2];
      const frontAcross: [number, number] = [-frontDir[1], frontDir[0]];
      const rearAcross: [number, number] = [-rearDir[1], rearDir[0]];

      const boardLongAxis = c.size[uAxis]! > c.size[vAxis]! ? uAxis : vAxis;
      const boardWideAxis = boardLongAxis === uAxis ? vAxis : uAxis;
      const boardWideCenter = c.center[boardWideAxis]!;

      for (const v of c.verts) {
        const u = pos.getComponent(v, uAxis);
        const w = pos.getComponent(v, vAxis);
        const dFront = u * frontAcross[0] + w * frontAcross[1];
        const dRear = u * rearAcross[0] + w * rearAcross[1];

        let along = 0;
        let across = 0;
        if (c.kind === CratePartKind.InnerBoard) {
          along = pos.getComponent(v, boardLongAxis);
          across = pos.getComponent(v, boardWideAxis) - boardWideCenter;
        } else if (c.kind === CratePartKind.FrontBrace) {
          along = u * frontDir[0] + w * frontDir[1];
          across = dFront;
        } else if (c.kind === CratePartKind.RearBrace) {
          along = u * rearDir[0] + w * rearDir[1];
          across = dRear;
        }

        const i4 = v * 4;
        grainAttr[i4] = along;
        grainAttr[i4 + 1] = across;
        grainAttr[i4 + 2] = seed;
        grainAttr[i4 + 3] = c.kind;

        faceAttr[i4] = u;
        faceAttr[i4 + 1] = w;
        faceAttr[i4 + 2] = dFront;
        faceAttr[i4 + 3] = dRear;
      }
    });

    geom.setAttribute('aCrateGrain', new THREE.BufferAttribute(grainAttr, 4));
    geom.setAttribute('aCrateFace', new THREE.BufferAttribute(faceAttr, 4));

    const prevMaterials = [mesh.material].flat();
    const woodMat = new CrateWoodMaterial({ side: THREE.DoubleSide, ...options });
    mesh.material = woodMat;
    for (const m of prevMaterials) m?.dispose();
  });

  return summary;
}
