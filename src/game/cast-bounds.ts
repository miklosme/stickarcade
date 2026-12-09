// Conservative screen-space scissor rectangles for per-actor Cast passes (RENDERING.md).
//
// Each 3D actor is rendered alone into an MSAA half-float target, resolved, optionally given an
// aura, and composited onto `worldTarget`. Limiting those passes to a conservative rectangle around
// the actor avoids clearing, resolving, and compositing empty full-screen pixels while keeping the
// rendered picture bit-for-bit identical.
//
// All scissor rectangles are in integer WebGL render-target pixels with origin at the bottom left:
// (x, y, w, h) covers pixels [x, x + w) x [y, y + h), clamped to [0, targetWidth] x [0, targetHeight].
import * as THREE from 'three';
import { AURA } from './cast-aura';

export interface ScissorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Downsample factor of the aura's blur targets (must match `DOWN` in `cast-aura.ts`). */
export const AURA_DOWN = 4;

/**
 * Extra model-space margin (game px) for the Stickman's animated face parts (`cast-face.ts`),
 * which rotate and scale after the cached keyframe bounds are measured.
 */
export const FACE_SLACK = 4;

/**
 * Extra render-target pixel margin around projected actor bounds for MSAA subpixel coverage and
 * rounding before snapping outward to integers.
 */
export const RASTER_MARGIN_PX = 2;

const TEMP_BOX = new THREE.Box3();
const TEMP_WORLD_BOX = new THREE.Box3();
const TEMP_MAT = new THREE.Matrix4();
const TEMP_SHIFT = new THREE.Vector3();

/** Clamps integer bounds [x0, x1) x [y0, y1) to [0, maxW] x [0, maxH]. */
export function clampRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  maxW: number,
  maxH: number,
  out: ScissorRect = { x: 0, y: 0, w: 0, h: 0 },
): ScissorRect {
  const cx0 = Math.max(0, Math.min(maxW, x0));
  const cy0 = Math.max(0, Math.min(maxH, y0));
  const cx1 = Math.max(cx0, Math.min(maxW, x1));
  const cy1 = Math.max(cy0, Math.min(maxH, y1));
  out.x = cx0;
  out.y = cy0;
  out.w = cx1 - cx0;
  out.h = cy1 - cy0;
  return out;
}

export function isEmptyRect(r: ScissorRect): boolean {
  return r.w <= 0 || r.h <= 0;
}

/** Expands a non-empty rect by integer margins (left, right, bottom, top) and clamps to [0, maxW] x [0, maxH]. */
export function expandRect(
  r: ScissorRect,
  left: number,
  right: number,
  bottom: number,
  top: number,
  maxW: number,
  maxH: number,
  out: ScissorRect = { x: 0, y: 0, w: 0, h: 0 },
): ScissorRect {
  if (isEmptyRect(r)) {
    out.x = 0;
    out.y = 0;
    out.w = 0;
    out.h = 0;
    return out;
  }
  return clampRect(r.x - left, r.y - bottom, r.x + r.w + right, r.y + r.h + top, maxW, maxH, out);
}

/** Union of two rects, clamped to [0, maxW] x [0, maxH]. */
export function unionRect(
  a: ScissorRect,
  b: ScissorRect,
  maxW: number,
  maxH: number,
  out: ScissorRect = { x: 0, y: 0, w: 0, h: 0 },
): ScissorRect {
  if (isEmptyRect(a)) return clampRect(b.x, b.y, b.x + b.w, b.y + b.h, maxW, maxH, out);
  if (isEmptyRect(b)) return clampRect(a.x, a.y, a.x + a.w, a.y + a.h, maxW, maxH, out);
  return clampRect(
    Math.min(a.x, b.x),
    Math.min(a.y, b.y),
    Math.max(a.x + a.w, b.x + b.w),
    Math.max(a.y + a.h, b.y + b.h),
    maxW,
    maxH,
    out,
  );
}

/**
 * Computes the tight 3D bounding box of all visible meshes under `root` in model space, skipping
 * any objects in `skip` (such as contour shells whose view-space extrusion is added in world XY).
 *
 * Caller must ensure `root`'s parent has an identity world matrix and `root.updateMatrixWorld(true)`
 * has been called. For a `SkinnedMesh` (the octopus's tentacle), computes its posed bounding box
 * once; callers cache the result per keyframe so no per-vertex work happens on subsequent frames.
 */
export function measureModelBounds(
  root: THREE.Object3D,
  skip?: ReadonlySet<THREE.Object3D>,
  out = new THREE.Box3(),
): THREE.Box3 {
  out.makeEmpty();
  const visit = (node: THREE.Object3D) => {
    if (!node.visible || skip?.has(node)) return;
    // Hidden rigged parts (e.g. retracted octopus tentacle, inferred eyes, inactive face marks) are
    // collapsed to scale (0, 0, 0). Skip their subtree so a singular matrix never yields NaN in
    // SkinnedMesh.computeBoundingBox() and collapsed origins never pad the bounds.
    if (node.scale.x === 0 && node.scale.y === 0 && node.scale.z === 0) return;
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const skinned = node as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) {
        if (Math.abs(skinned.matrixWorld.determinant()) > 1e-12) {
          skinned.computeBoundingBox();
          const sb = skinned.boundingBox;
          if (sb && !sb.isEmpty() && Number.isFinite(sb.min.x) && Number.isFinite(sb.max.x)) {
            TEMP_BOX.copy(sb).applyMatrix4(skinned.matrixWorld);
            out.union(TEMP_BOX);
          }
        }
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const gb = mesh.geometry.boundingBox;
        if (gb && !gb.isEmpty()) {
          TEMP_BOX.copy(gb).applyMatrix4(mesh.matrixWorld);
          out.union(TEMP_BOX);
        }
      }
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  return out;
}

/**
 * Rotates a 3D bounding box around `pivot` by `rotation` (used when a falling crate adds a 3D
 * tumble on top of its cached keyframe box).
 */
export function rotateBoxAround(
  box: THREE.Box3,
  pivot: THREE.Vector3,
  rotation: THREE.Quaternion,
  out = new THREE.Box3(),
): THREE.Box3 {
  TEMP_SHIFT.copy(pivot).negate();
  out.copy(box).translate(TEMP_SHIFT);
  TEMP_MAT.makeRotationFromQuaternion(rotation);
  out.applyMatrix4(TEMP_MAT);
  out.translate(pivot);
  return out;
}

/**
 * Projects a model-space 3D `Box3` through `wrapperMatrixWorld` into the Cast orthographic camera
 * (`x` in `[0, logicalWidth]`, `y` in `[-logicalHeight, 0]`) and converts it to a clamped integer
 * WebGL scissor rect (bottom-left origin) in render-target pixels.
 *
 * `worldMargin` expands the world XY bounds in game px (e.g. `CONTOUR_PX`).
 * `pixelMargin` expands the render-target pixel bounds before clamping (e.g. `RASTER_MARGIN_PX`).
 */
export function projectBoundsToScissor(
  localBox: THREE.Box3,
  wrapperMatrixWorld: THREE.Matrix4,
  logicalWidth: number,
  logicalHeight: number,
  targetWidth: number,
  targetHeight: number,
  worldMargin = 0,
  pixelMargin = RASTER_MARGIN_PX,
  out: ScissorRect = { x: 0, y: 0, w: 0, h: 0 },
): ScissorRect {
  if (
    localBox.isEmpty() ||
    logicalWidth <= 0 ||
    logicalHeight <= 0 ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    out.x = 0;
    out.y = 0;
    out.w = 0;
    out.h = 0;
    return out;
  }
  TEMP_WORLD_BOX.copy(localBox).applyMatrix4(wrapperMatrixWorld);
  const wx0 = TEMP_WORLD_BOX.min.x - worldMargin;
  const wx1 = TEMP_WORLD_BOX.max.x + worldMargin;
  const wy0 = TEMP_WORLD_BOX.min.y - worldMargin;
  const wy1 = TEMP_WORLD_BOX.max.y + worldMargin;

  const scaleX = targetWidth / logicalWidth;
  const scaleY = targetHeight / logicalHeight;
  const px0 = wx0 * scaleX;
  const px1 = wx1 * scaleX;
  const py0 = (wy0 + logicalHeight) * scaleY;
  const py1 = (wy1 + logicalHeight) * scaleY;

  return clampRect(
    Math.floor(px0) - pixelMargin,
    Math.floor(py0) - pixelMargin,
    Math.ceil(px1) + pixelMargin,
    Math.ceil(py1) + pixelMargin,
    targetWidth,
    targetHeight,
    out,
  );
}

/**
 * Per-pass scissor rectangles for `CastAura` (all in integer target pixels, bottom-left origin).
 * Every pass clears the full read domain of the pass(es) that sample it, so stale pixels from
 * previous frames or earlier actors can never leak into a blur tap or the aura composite.
 */
export interface AuraScissorPlan {
  /** Small target size (`round(cast / AURA_DOWN)`). */
  smallW: number;
  smallH: number;
  /** Cleared/drawn/resolved rect in `castTarget` (covers `bodyRect` + 1 px + all `gather` taps). */
  castClear: ScissorRect;
  /** `gather` write rect in `mask` (all small texels whose 4 taps touch `bodyRect`). */
  gather: ScissorRect;
  /** `mask` clear rect (covers all taps of the narrow horizontal blur). */
  maskClear: ScissorRect;
  /** Narrow horizontal blur write rect in `temp`. */
  narrowH: ScissorRect;
  /** `temp` clear rect before narrow horizontal blur (covers all taps of narrow vertical blur). */
  tempClearN: ScissorRect;
  /** Narrow vertical blur write rect in `narrow`. */
  narrow: ScissorRect;
  /** `narrow` clear rect (covers all taps of wide horizontal blur and final aura pass). */
  narrowClear: ScissorRect;
  /** Wide horizontal blur write rect in `temp`. */
  wideH: ScissorRect;
  /** `temp` clear rect before wide horizontal blur (covers all taps of wide vertical blur). */
  tempClearW: ScissorRect;
  /** Wide vertical blur write rect in `wide`. */
  wide: ScissorRect;
  /** `wide` clear rect (covers all taps of final aura pass including bonus flame offset). */
  wideClear: ScissorRect;
  /** Final aura composite scissor rect on `worldTarget`. */
  world: ScissorRect;
  /** Normalized UV bounds `(minU, minV, maxU, maxV)` of `bodyRect` inside `castTarget`. */
  bodyUv: [number, number, number, number];
}

/**
 * Computes exact, conservative scissor rectangles for every pass of `CastAura`, plus the slightly
 * expanded `castClear` rect needed so `gather` never taps outside the cleared region of `castTarget`.
 */
export function planAuraRects(
  bodyRect: ScissorRect,
  castW: number,
  castH: number,
  logicalWidth: number,
  logicalHeight: number,
  immortalStrength: number,
  bonusStrength: number,
): AuraScissorPlan {
  const immortal = Math.max(0, Math.min(1, immortalStrength));
  const bonus = Math.max(0, Math.min(1, bonusStrength));
  const smallW = Math.max(4, Math.round(castW / AURA_DOWN));
  const smallH = Math.max(4, Math.round(castH / AURA_DOWN));

  // Small texels whose 4 gather taps (at ±1 cast texel with bilinear filtering) can touch `bodyRect`.
  const gather = clampRect(
    Math.floor(((bodyRect.x - 2) / castW) * smallW),
    Math.floor(((bodyRect.y - 2) / castH) * smallH),
    Math.ceil(((bodyRect.x + bodyRect.w + 2) / castW) * smallW),
    Math.ceil(((bodyRect.y + bodyRect.h + 2) / castH) * smallH),
    smallW,
    smallH,
  );

  // Every cast texel tapped by `gather` plus a 1 px guard around `bodyRect` for bilinear sampling.
  const bodyGuard = expandRect(bodyRect, 1, 1, 1, 1, castW, castH);
  const gatherCast = isEmptyRect(gather)
    ? { x: 0, y: 0, w: 0, h: 0 }
    : clampRect(
        Math.floor(((gather.x + 0.5) / smallW) * castW - 2),
        Math.floor(((gather.y + 0.5) / smallH) * castH - 2),
        Math.ceil(((gather.x + gather.w - 0.5) / smallW) * castW + 2),
        Math.ceil(((gather.y + gather.h - 0.5) / smallH) * castH + 2),
        castW,
        castH,
      );
  const castClear = unionRect(bodyGuard, gatherCast, castW, castH);

  // Blur sigmas and tap reach (must match `cast-aura.ts` `blurFragment` and `render`).
  const scale = smallW / logicalWidth;
  const sum = immortal + bonus;
  const k = sum > 0 ? immortal / sum : 0;
  const lookNarrow = AURA.bonus.narrow + (AURA.immortal.narrow - AURA.bonus.narrow) * k;
  const lookWide = AURA.bonus.wide + (AURA.immortal.wide - AURA.bonus.wide) * k;
  const sigmaN = Math.max(lookNarrow * scale, 0.5);
  const sigmaW = Math.max(Math.sqrt(lookWide ** 2 - lookNarrow ** 2) * scale, 0.5);
  const padN = Math.ceil(8 * Math.max(sigmaN / 3.5, 0.5)) + 2;
  const padW = Math.ceil(8 * Math.max(sigmaW / 3.5, 0.5)) + 2;

  // Bonus aura reads `wide` at `at + off` where off.x in [-2.5, +2.5]/game.x and off.y in [-rise, 0]/game.y.
  const padOffX = bonus > 0 ? Math.ceil(2.5 * (smallW / logicalWidth)) + 2 : 1;
  const padOffUp = bonus > 0 ? Math.ceil(AURA.bonus.rise * (smallH / logicalHeight)) + 2 : 1;
  const padOffDown = 1;

  const narrowH = expandRect(gather, padN, padN, 0, 0, smallW, smallH);
  const maskClear = expandRect(narrowH, padN, padN, 0, 0, smallW, smallH);
  const narrow = expandRect(gather, padN, padN, padN, padN, smallW, smallH);
  const tempClearN = expandRect(narrow, 0, 0, padN, padN, smallW, smallH);

  const wideH = expandRect(narrow, padW, padW, 0, 0, smallW, smallH);
  const wide = expandRect(narrow, padW, padW, padW, padW, smallW, smallH);
  const tempClearW = expandRect(wide, 0, 0, padW, padW, smallW, smallH);

  const auraSmall = expandRect(wide, padOffX, padOffX, padOffDown, padOffUp, smallW, smallH);
  const auraSampleSmall = expandRect(auraSmall, 1, 1, 1, 1, smallW, smallH);
  const narrowClear = unionRect(
    expandRect(wideH, padW, padW, 0, 0, smallW, smallH),
    auraSampleSmall,
    smallW,
    smallH,
  );
  // Final aura pass samples `wide` at `at` and (when bonus > 0) at `at + off` (which looks down by rise).
  const wideClear = expandRect(auraSampleSmall, padOffX, padOffX, padOffUp, padOffDown, smallW, smallH);

  const world = isEmptyRect(auraSmall)
    ? { x: 0, y: 0, w: 0, h: 0 }
    : clampRect(
        Math.floor((auraSmall.x / smallW) * castW) - 2,
        Math.floor((auraSmall.y / smallH) * castH) - 2,
        Math.ceil(((auraSmall.x + auraSmall.w) / smallW) * castW) + 2,
        Math.ceil(((auraSmall.y + auraSmall.h) / smallH) * castH) + 2,
        castW,
        castH,
      );

  const bodyUv: [number, number, number, number] = [
    bodyRect.x / castW,
    bodyRect.y / castH,
    (bodyRect.x + bodyRect.w) / castW,
    (bodyRect.y + bodyRect.h) / castH,
  ];

  return {
    smallW,
    smallH,
    castClear,
    gather,
    maskClear,
    narrowH,
    tempClearN,
    narrow,
    narrowClear,
    wideH,
    tempClearW,
    wide,
    wideClear,
    world,
    bodyUv,
  };
}
