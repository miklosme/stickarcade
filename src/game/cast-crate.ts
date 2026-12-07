// Procedural painted wood surface for the 3D crate model (blender/models/crate/crate-body.glb).
//
// The crate GLB is one mesh of 43 disconnected bevelled pieces (12 frame beams, 1 inner core, and
// on each of the 6 faces: 3 upright inner boards, 1 rear diagonal brace, 1 front diagonal brace)
// with vertex colours and no UVs. At model-prepare time we classify each connected component in
// object space, write per-piece grain and face-layout attributes onto the geometry, and replace
// the flat `wood` material with `CrateWoodMaterial`, a MeshStandardMaterial subclass whose shader
// adds broad hand-painted wood grain, 45° frame corner miters, plank seams, and object-space
// contact crevices. Everything lives in object space so the surface turns and rolls with the crate.
import * as THREE from 'three';

/**
 * Wood base colours (sRGB hex), kept in one place so they can be retuned together if the Cast
 * lighting rig changes. Tuned under the current CastRenderer rig toward `crate.webp`,
 * `material-board.webp`, and `scene-action.webp`.
 */
export const CRATE_WOOD_PALETTE = {
  /** Outer frame beams (mid body). */
  frame: 0xdd9255,
  /** Front diagonal brace (warm sunlit honey-caramel). */
  frontBrace: 0xe49a5d,
  /** Rear diagonal brace (bright warm wood, distinct from the recessed inner boards). */
  rearBrace: 0xd1874d,
  /** Recessed inner vertical planks (deep shaded warm wood behind the frame and X-brace). */
  innerBoard: 0x9e592a,
  /** Broad lighter painted grain bands and bevel catchlights. */
  grainLight: 0xf1b374,
  /** Broad darker painted grain bands and tapering brushstrokes. */
  grainDark: 0x935229,
  /** Deep warm umber for plank seams, corner miters, and contact crevices (never grey/black). */
  crevice: 0x180702,
  /** Inner core box seen through the gaps between recessed planks. */
  core: 0x140602,
} as const;

const CRATE_OPEN_HALF = 32.0; // H - FW = 43 - 11
const FRONT_BRACE_HALF_W = 6.25; // crate.py: w = 12.5
const REAR_BRACE_HALF_W = 5.5; // crate.py: w = 11.0
const FRAME_HALF_W = 5.5; // crate.py: FW = 11.0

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
  for (const c of comps) {
    for (let k = 0; k < 3; k++) {
      c.size[k] = c.max[k]! - c.min[k]!;
      c.center[k] = (c.max[k]! + c.min[k]!) * 0.5;
    }
    const sorted = [...c.size].sort((a, b) => a - b);
    const minDim = sorted[0]!;
    const midDim = sorted[1]!;
    const maxDim = sorted[2]!;

    if (minDim > 60) {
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
      } else if (Math.abs(c.center[faceAxis]!) > 40.5) {
        c.kind = CratePartKind.FrontBrace;
      } else {
        c.kind = CratePartKind.RearBrace;
      }
    }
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
    // 20 px wide inner board: 2-3 broad wavy vertical grain bands + soft tapering brush streaks,
    // scaled relative to the recessed base tone so cavities stay deeply shaded behind the frame.
    float gWave = sin(warpedAcross * 0.48 + seed * 2.1 + w1 * 1.5);
    float darkBand = smoothstep(-0.15, 0.72, -gWave);
    float lightBand = smoothstep(0.18, 0.82, gWave);
    float streak = smoothstep(0.55, 0.84, crateNoise(vec2(along * 0.030 + seed * 5.3, warpedAcross * 0.42 + seed)));
    vec3 innerDark = baseCol * vec3(0.56, 0.48, 0.40);
    vec3 innerLight = mix(baseCol, uWoodGrainLight, 0.36);
    col = mix(col, innerDark, darkBand * 0.45 + streak * 0.28);
    col = mix(col, innerLight, lightBand * 0.24);
  } else {
    // 11..12.5 px frame beam or diagonal brace: organic asymmetric light-dark-light painted grain
    // meandering gently along the board, with tapering darker grain streaks.
    float off = (fract(sin(seed * 37.13) * 43758.5453) - 0.5) * 0.42;
    float uNorm = warpedAcross / max(halfW, 1.0);
    float uMeander = uNorm + off + w1 * 0.52;
    float mainBand = exp(-pow(uMeander * 2.15, 2.0));
    // Secondary flowing grain line offset from the main band so it reads as wood, not a groove.
    float grainWave = smoothstep(0.25, 0.88, sin(warpedAcross * 0.72 + seed * 2.7 + w1 * 2.4));
    float sideLight = smoothstep(0.26, 0.74, abs(uMeander)) * (1.0 - smoothstep(0.82, 1.04, abs(across) / max(halfW, 1.0)));
    // Sparse tapering brushstroke accents along the board.
    float stroke = smoothstep(0.56, 0.85, crateNoise(vec2(along * 0.032 + seed * 7.1, warpedAcross * 0.52 - seed * 1.9)));
    float lightStreak = smoothstep(0.60, 0.87, crateNoise(vec2(along * 0.036 - seed * 4.3, warpedAcross * 0.46 + seed * 2.7)));
    col = mix(col, uWoodGrainDark, mainBand * 0.34 + grainWave * 0.18 + stroke * 0.24);
    col = mix(col, uWoodGrainLight, sideLight * 0.28 + lightStreak * 0.20);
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
    float seed = vCrateGrain.z;

    vec3 woodCol = uWoodFrame;
    float ao = 1.0;

    if (partType < 0.5) {
      // Core: deep warm shadow behind plank gaps.
      woodCol = uWoodCore;
    } else if (partType < 1.5) {
      // Inner recessed vertical planks: painted grain + plank seams + frame & X-brace crevices.
      float halfW = 10.2;
      woodCol = paintWoodBoard(uWoodInnerBoard, along, across, halfW, seed, true);

      // Plank edge bevel highlight just inside the edge, then dark seam right at the gap.
      float edgeDist = halfW - abs(across);
      float edgeRim = smoothstep(0.9, 2.1, edgeDist) * (1.0 - smoothstep(2.1, 3.8, edgeDist));
      woodCol = mix(woodCol, uWoodGrainLight, edgeRim * 0.10);
      float seamDark = 1.0 - smoothstep(0.4, 2.2, edgeDist);
      ao *= mix(1.0, 0.06, seamDark);

      // Analytical contact AO / shadow under outer frame and both diagonal braces.
      vec2 fuv = vCrateFace.xy;
      float dFrame = ${CRATE_OPEN_HALF.toFixed(1)} - max(abs(fuv.x), abs(fuv.y));
      float frameAO = 1.0 - smoothstep(0.0, 6.8, dFrame);
      float dFront = abs(vCrateFace.z) - ${FRONT_BRACE_HALF_W.toFixed(2)};
      float frontAO = 1.0 - smoothstep(-0.3, 5.2, dFront);
      float dRear = abs(vCrateFace.w) - ${REAR_BRACE_HALF_W.toFixed(2)};
      float rearAO = 1.0 - smoothstep(-0.3, 4.8, dRear);
      float contact = max(frameAO, max(frontAO, rearAO));
      ao *= mix(1.0, 0.06, contact * contact * 0.50 + contact * 0.50);
    } else if (partType < 2.5) {
      // Rear diagonal brace: bright warm wood, clearly separated from inner boards, with crisp
      // contact shadow where the front brace crosses over it and where it tucks under the frame.
      woodCol = paintWoodBoard(uWoodRearBrace, along, across, ${REAR_BRACE_HALF_W.toFixed(2)}, seed, false);

      float edgeDist = ${REAR_BRACE_HALF_W.toFixed(2)} - abs(across);
      float edgeDark = 1.0 - smoothstep(0.0, 1.2, edgeDist);
      ao *= mix(1.0, 0.46, edgeDark);

      vec2 fuv = vCrateFace.xy;
      float dFrame = ${CRATE_OPEN_HALF.toFixed(1)} - max(abs(fuv.x), abs(fuv.y));
      float frameAO = 1.0 - smoothstep(0.0, 5.2, dFrame);
      float dFront = abs(vCrateFace.z) - ${FRONT_BRACE_HALF_W.toFixed(2)};
      float frontCrossAO = 1.0 - smoothstep(-0.4, 4.8, dFront);
      float contact = max(frameAO * 0.85, frontCrossAO);
      ao *= mix(1.0, 0.14, contact);
    } else if (partType < 3.5) {
      // Front diagonal brace: bright honey-caramel wood with clear light-dark-light grain bands
      // and crisp bevelled edges so it pops cleanly over the rear brace and inner boards.
      woodCol = paintWoodBoard(uWoodFrontBrace, along, across, ${FRONT_BRACE_HALF_W.toFixed(2)}, seed, false);

      float edgeDist = ${FRONT_BRACE_HALF_W.toFixed(2)} - abs(across);
      float edgeDark = 1.0 - smoothstep(0.0, 1.15, edgeDist);
      ao *= mix(1.0, 0.58, edgeDark);

      vec2 fuv = vCrateFace.xy;
      float dFrame = ${CRATE_OPEN_HALF.toFixed(1)} - max(abs(fuv.x), abs(fuv.y));
      float frameAO = 1.0 - smoothstep(0.0, 3.6, dFrame);
      ao *= mix(1.0, 0.48, frameAO);
    } else {
      // Outer frame: 12 beams meeting at crisp 45° corner miters on all 6 faces.
      // Determine dominant face in object space so overlapping corner beams agree seamlessly.
      vec3 ap = abs(vCrateLocalPos);
      vec2 fuv;
      float faceDepth;
      float faceId;
      if (ap.z >= ap.x && ap.z >= ap.y) {
        fuv = vCrateLocalPos.xy;
        faceDepth = ap.z;
        faceId = vCrateLocalPos.z >= 0.0 ? 1.0 : 2.0;
      } else if (ap.x >= ap.y && ap.x >= ap.z) {
        fuv = vCrateLocalPos.zy;
        faceDepth = ap.x;
        faceId = vCrateLocalPos.x >= 0.0 ? 3.0 : 4.0;
      } else {
        fuv = vCrateLocalPos.xz;
        faceDepth = ap.y;
        faceId = vCrateLocalPos.y >= 0.0 ? 5.0 : 6.0;
      }

      // Split across the 45° corner miter diagonal |u| == |v| so horizontal and vertical beams
      // switch grain direction cleanly right at the miter groove.
      bool horizBeam = abs(fuv.y) >= abs(fuv.x);
      float bAlong = horizBeam ? fuv.x : fuv.y;
      float bAcross = horizBeam
        ? (abs(fuv.y) - 37.5) * sign(fuv.y)
        : (abs(fuv.x) - 37.5) * sign(fuv.x);
      float bSeed = faceId * 7.3 + (horizBeam ? 1.7 : 4.9) + (horizBeam ? sign(fuv.y) : sign(fuv.x)) * 2.1;

      woodCol = paintWoodBoard(uWoodFrame, bAlong, bAcross, ${FRAME_HALF_W.toFixed(2)}, bSeed, false);

      // 45° corner miter seam + warm bevel lip beside it on the outer frame face.
      float inCorner = smoothstep(31.2, 32.3, min(abs(fuv.x), abs(fuv.y))) * smoothstep(38.0, 40.5, faceDepth);
      float dMiter = abs(abs(fuv.x) - abs(fuv.y)) * 0.70710678;
      float miterGroove = (1.0 - smoothstep(0.35, 1.35, dMiter)) * inCorner;
      float miterLip = smoothstep(1.1, 2.0, dMiter) * (1.0 - smoothstep(2.0, 3.4, dMiter)) * inCorner;
      woodCol = mix(woodCol, uWoodGrainLight, miterLip * 0.30);
      ao *= mix(1.0, 0.12, miterGroove);

      // Inner frame rim darkening where the frame steps down into the recessed opening.
      float innerRim = 1.0 - smoothstep(31.8, 33.4, max(abs(fuv.x), abs(fuv.y)));
      ao *= mix(1.0, 0.42, innerRim);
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
 */
export class CrateWoodMaterial extends THREE.MeshStandardMaterial {
  constructor(parameters?: THREE.MeshStandardMaterialParameters) {
    super({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      vertexColors: false,
      ...parameters,
    });
    this.name = 'wood';
    this.customProgramCacheKey = () => 'stickarcade-crate-wood-v1';
    this.onBeforeCompile = (shader) => {
      shader.uniforms.uWoodFrame = { value: new THREE.Color(CRATE_WOOD_PALETTE.frame) };
      shader.uniforms.uWoodFrontBrace = { value: new THREE.Color(CRATE_WOOD_PALETTE.frontBrace) };
      shader.uniforms.uWoodRearBrace = { value: new THREE.Color(CRATE_WOOD_PALETTE.rearBrace) };
      shader.uniforms.uWoodInnerBoard = { value: new THREE.Color(CRATE_WOOD_PALETTE.innerBoard) };
      shader.uniforms.uWoodGrainLight = { value: new THREE.Color(CRATE_WOOD_PALETTE.grainLight) };
      shader.uniforms.uWoodGrainDark = { value: new THREE.Color(CRATE_WOOD_PALETTE.grainDark) };
      shader.uniforms.uWoodCrevice = { value: new THREE.Color(CRATE_WOOD_PALETTE.crevice) };
      shader.uniforms.uWoodCore = { value: new THREE.Color(CRATE_WOOD_PALETTE.core) };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${vertexDeclarations()}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBody()}`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${fragmentDeclarations()}`)
        .replace('#include <color_fragment>', fragmentColorHook());
    };
  }
}

/**
 * Classifies the crate mesh's connected components, attaches object-space grain & face-layout
 * attributes to its BufferGeometry, and installs `CrateWoodMaterial`.
 */
export function applyCrateSurface(template: THREE.Object3D): CrateComponentSummary {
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

      if (c.kind === CratePartKind.Core || c.kind === CratePartKind.Frame) {
        for (const v of c.verts) {
          const i4 = v * 4;
          grainAttr[i4 + 2] = seed;
          grainAttr[i4 + 3] = c.kind;
        }
        return;
      }

      const [uAxis, vAxis] = faceAxes(c.faceAxis);
      const frontDir = faceFrontDir.get(c.faceKey) ?? [Math.SQRT1_2, Math.SQRT1_2];
      const rearDir = faceRearDir.get(c.faceKey) ?? [Math.SQRT1_2, -Math.SQRT1_2];
      // Across vectors perpendicular to each brace direction.
      const frontAcross: [number, number] = [-frontDir[1], frontDir[0]];
      const rearAcross: [number, number] = [-rearDir[1], rearDir[0]];

      // For inner boards, identify which in-plane axis is the long (~66) grain axis vs wide (~20.4) axis.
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
    const woodMat = new CrateWoodMaterial({ side: THREE.DoubleSide });
    mesh.material = woodMat;
    for (const m of prevMaterials) m?.dispose();
  });

  return summary;
}
