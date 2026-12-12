import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import { isEmptyRect, measureModelBounds, projectBoundsToScissor, rotateBoxAround } from './cast-bounds';

describe('cast-bounds', () => {
  test('projects world bounds to bottom-left render-target pixels with DPR and margins', () => {
    const local = new THREE.Box3(new THREE.Vector3(-20, 0, -10), new THREE.Vector3(30, 100, 10));
    const m = new THREE.Matrix4().makeTranslation(200, -350, 0);
    // Logical 675 x 380, render target 1350 x 760 (2x DPR).
    // World X: [180, 230] -> px [360, 460]; with worldMargin=1 -> [179, 231] -> [358, 462]; +2px -> [356, 464].
    // World Y: [-350, -250] -> +380 = [30, 130] -> py [60, 260]; with worldMargin=1 -> [58, 262]; +2px -> [56, 264].
    const r = projectBoundsToScissor(local, m, 675, 380, 1350, 760, 1, 2);
    expect(r).toEqual({ x: 356, y: 56, w: 108, h: 208 });
  });

  test('handles mirroring (sx = -1), scaling, and Z rotation', () => {
    // Asymmetric box reaching +80 on +X (e.g. sword at full reach).
    const local = new THREE.Box3(new THREE.Vector3(-10, 0, -5), new THREE.Vector3(80, 100, 5));
    const g = new THREE.Group();
    g.position.set(300, -300, 0);
    g.scale.set(-1, 1, 1);
    g.updateMatrixWorld(true);
    // Mirrored: X in [220, 310], Y in [-300, -200]. At 1x (675x380), Y+380 in [80, 180].
    const mirrored = projectBoundsToScissor(local, g.matrixWorld, 675, 380, 675, 380, 0, 0);
    expect(mirrored).toEqual({ x: 220, y: 80, w: 90, h: 100 });

    // Rotated 90 deg CCW around Z: (80, 0) -> (0, 80), (0, 100) -> (-100, 0).
    // Outward floor/ceil around cos(pi/2) ~= 6e-17 adds at most 1 conservative px.
    g.scale.set(1, 1, 1);
    g.rotation.set(0, 0, Math.PI / 2);
    g.updateMatrixWorld(true);
    const rotated = projectBoundsToScissor(local, g.matrixWorld, 675, 380, 675, 380, 0, 0);
    expect(rotated.x).toBeLessThanOrEqual(200);
    expect(rotated.x + rotated.w).toBeGreaterThanOrEqual(300);
    expect(rotated.y).toBeLessThanOrEqual(70);
    expect(rotated.y + rotated.h).toBeGreaterThanOrEqual(160);
    expect(rotated.w).toBeLessThanOrEqual(101);
    expect(rotated.h).toBeLessThanOrEqual(91);
  });

  test('clamps partially off-screen actors and returns empty rect when wholly off-screen', () => {
    const local = new THREE.Box3(new THREE.Vector3(-25, 0, 0), new THREE.Vector3(25, 50, 0));
    const edge = new THREE.Matrix4().makeTranslation(5, -370, 0);
    const r = projectBoundsToScissor(local, edge, 675, 380, 675, 380, 0, 2);
    expect(r).toEqual({ x: 0, y: 8, w: 32, h: 54 });

    const off = new THREE.Matrix4().makeTranslation(-100, -300, 0);
    expect(isEmptyRect(projectBoundsToScissor(local, off, 675, 380, 675, 380, 0, 2))).toBe(true);
  });

  test('measureModelBounds skips invisible, zero-scaled, and explicit skip nodes', () => {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(20, 40, 10));
    body.position.set(0, 20, 0);
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(500, 500, 10));
    hidden.visible = false;
    const collapsed = new THREE.Group();
    collapsed.scale.set(0, 0, 0);
    collapsed.position.set(200, 200, 0);
    collapsed.add(new THREE.Mesh(new THREE.BoxGeometry(100, 100, 10)));
    const contour = new THREE.Mesh(new THREE.BoxGeometry(200, 200, 10));
    root.add(body, hidden, collapsed, contour);
    root.updateMatrixWorld(true);

    const box = measureModelBounds(root, new Set([contour]));
    expect(box.min.x).toBeCloseTo(-10);
    expect(box.max.x).toBeCloseTo(10);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeCloseTo(40);
  });

  test('a turned part entirely off screen does not draw for the empty corner of its local box', () => {
    const part = new THREE.Mesh(new THREE.BufferGeometry());
    part.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, 0, 30, 30, 0, 0, 4, 0], 3),
    );
    part.rotation.z = Math.PI / 4;
    part.updateMatrixWorld(true);
    const bounds = measureModelBounds(part);
    const place = new THREE.Matrix4().makeTranslation(-5, -200, 0);
    expect(isEmptyRect(projectBoundsToScissor(bounds, place, 853, 480, 853, 480))).toBe(true);
    expect(bounds.max.y).toBeCloseTo(30 * Math.SQRT2);
  });

  test('rotateBoxAround encloses 3D tumble rotation about pivot', () => {
    const box = new THREE.Box3(new THREE.Vector3(-40, 0, -40), new THREE.Vector3(40, 80, 40));
    const pivot = new THREE.Vector3(0, 40, 0);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.2, 0, 'XYZ'));
    const rotated = rotateBoxAround(box, pivot, q);
    // Every rotated corner must stay inside the resulting AABB (within float epsilon).
    const padded = rotated.clone().expandByScalar(1e-6);
    for (const x of [-40, 40])
      for (const y of [0, 80])
        for (const z of [-40, 40]) {
          const p = new THREE.Vector3(x, y, z).sub(pivot).applyQuaternion(q).add(pivot);
          expect(padded.containsPoint(p)).toBe(true);
        }
  });
});
