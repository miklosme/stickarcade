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

export interface ScissorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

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
const TEMP_VERTEX = new THREE.Vector3();

// Measure once per cached pose. Rotating a part's local box would include empty
// corners that can trigger a whole actor pass after the mesh has left the screen.
export function unionRigidBounds(out: THREE.Box3, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const positions = geometry.getAttribute('position');
  if (!positions) return;
  for (let i = 0; i < positions.count; i++) {
    out.expandByPoint(TEMP_VERTEX.fromBufferAttribute(positions, i).applyMatrix4(matrix));
  }
}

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
        unionRigidBounds(out, mesh.geometry, mesh.matrixWorld);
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
