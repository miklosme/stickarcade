import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyCrateSurface, CrateWoodMaterial } from './cast-crate';

async function loadCrate() {
  const buffer = await Bun.file('blender/models/crate/crate-body.glb').arrayBuffer();
  return (await new GLTFLoader().parseAsync(buffer, '')).scene;
}

test('applyCrateSurface classifies all 43 pieces of crate-body.glb and attaches shader attributes', async () => {
  const root = await loadCrate();
  const summary = applyCrateSurface(root);

  expect(summary).toEqual({
    core: 1,
    frame: 12,
    innerBoard: 18,
    rearBrace: 6,
    frontBrace: 6,
  });

  const mesh = root.getObjectByName('crate') as THREE.Mesh;
  expect(mesh.isMesh).toBe(true);
  expect(mesh.material).toBeInstanceOf(CrateWoodMaterial);

  const grain = mesh.geometry.getAttribute('aCrateGrain');
  const face = mesh.geometry.getAttribute('aCrateFace');
  expect(grain).toBeDefined();
  expect(face).toBeDefined();
  expect(grain.count).toBe(mesh.geometry.getAttribute('position').count);
  expect(face.count).toBe(mesh.geometry.getAttribute('position').count);
  for (let i = 0; i < grain.array.length; i++) expect(Number.isFinite(grain.array[i])).toBe(true);
  for (let i = 0; i < face.array.length; i++) expect(Number.isFinite(face.array[i])).toBe(true);
});

test('CrateWoodMaterial.clone() preserves custom shader hooks, palette, and grainSeed for instance pooling', () => {
  const mat = new CrateWoodMaterial({ palette: { frame: 0x123456 }, grainSeed: 7.5 });
  const cloned = mat.clone();
  expect(cloned).toBeInstanceOf(CrateWoodMaterial);
  expect(cloned.customProgramCacheKey()).toBe(mat.customProgramCacheKey());
  expect(typeof cloned.onBeforeCompile).toBe('function');
  expect(cloned.palette.frame).toBe(0x123456);
  expect(cloned.grainSeed).toBe(7.5);
  mat.dispose();
  cloned.dispose();
});
