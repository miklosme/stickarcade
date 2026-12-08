import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  applyCrateSurface,
  CRATE_VARIANTS,
  crateVariantForActor,
  crateVariantIndex,
  CrateWoodMaterial,
  plankSpriteForVariant,
  PlankVariantTracker,
} from './cast-crate';
import { Game } from './engine';
import artManifest from './art.json';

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
  expect(cloned.woodUniforms).not.toBe(mat.woodUniforms);
  expect(cloned.woodUniforms.uWoodFrame.value.getHex()).toBe(mat.woodUniforms.uWoodFrame.value.getHex());
  mat.dispose();
  cloned.dispose();
});

test('crateVariantForActor is deterministic and spreads evenly across consecutive ids', () => {
  expect(CRATE_VARIANTS.length).toBeGreaterThanOrEqual(4);
  expect(CRATE_VARIANTS.length).toBeLessThanOrEqual(6);

  // Non-positive ids fall back cleanly to the default honey variant.
  expect(crateVariantIndex(0)).toBe(0);
  expect(crateVariantIndex(-5)).toBe(0);
  expect(crateVariantForActor(0).grainSeed).toBe(0);

  const counts = new Array<number>(CRATE_VARIANTS.length).fill(0);
  let adjacentDiff = 0;
  let prev = -1;
  const total = 500;
  for (let id = 1; id <= total; id++) {
    const first = crateVariantForActor(id);
    counts[first.index]!++;
    if (prev >= 0 && first.index !== prev) adjacentDiff++;
    prev = first.index;
  }

  for (const count of counts) {
    expect(count).toBeGreaterThanOrEqual(total / CRATE_VARIANTS.length - 10);
    expect(count).toBeLessThanOrEqual(total / CRATE_VARIANTS.length + 10);
  }
  expect(adjacentDiff / (total - 1)).toBeGreaterThan(0.85);
});

test('CrateWoodMaterial.setVariantForActor updates uniforms in-place without changing program cache key', () => {
  const mat = new CrateWoodMaterial();
  const baseKey = mat.customProgramCacheKey();
  const uniformRef = mat.woodUniforms.uWoodFrame;
  const wearRef = mat.woodUniforms.uWoodWear;

  const seenFrames = new Set<number>();
  for (let id = 1; id <= CRATE_VARIANTS.length; id++) {
    const variant = mat.setVariantForActor(id);
    expect(mat.customProgramCacheKey()).toBe(baseKey);
    expect(mat.woodUniforms.uWoodFrame).toBe(uniformRef);
    expect(mat.woodUniforms.uWoodWear).toBe(wearRef);
    expect(mat.variantId).toBe(variant.id);
    expect(mat.palette.frame).toBe(variant.palette.frame);
    expect(mat.woodUniforms.uWoodWear.value.x).toBe(variant.wear.boardDrift);
    seenFrames.add(mat.woodUniforms.uWoodFrame.value.getHex());
  }
  expect(seenFrames.size).toBe(CRATE_VARIANTS.length);
  mat.dispose();
});

test('art.json provides 4 frames for every crate variant plank sprite', () => {
  const sprites = (artManifest as { sprites: Record<string, unknown[]> }).sprites;
  for (const variant of CRATE_VARIANTS) {
    const name = plankSpriteForVariant(variant.id);
    expect(sprites[name]).toBeDefined();
    expect(sprites[name]!.length).toBe(4);
  }
});

test('PlankVariantTracker matches broken crate variants for single and simultaneous breaks', () => {
  const tracker = new PlankVariantTracker();
  const g = new Game();
  g.start();
  g.tutorial = null;

  // Find one actor id per variant.
  const idForVariant = new Map<string, number>();
  for (let id = 1; idForVariant.size < CRATE_VARIANTS.length; id++) {
    const v = crateVariantForActor(id).variant.id;
    if (!idForVariant.has(v)) idForVariant.set(v, id);
  }

  // Single break for each variant.
  for (const variant of CRATE_VARIANTS) {
    g.reset();
    tracker.observe(g);
    const box = g.create('box', 900, 380, 's_box1');
    box.id = idForVariant.get(variant.id)!;
    g.nextId = Math.max(g.nextId, box.id + 1);
    tracker.observe(g);

    g.breakBox(box);
    g.actors = g.actors.filter((e) => e.alive);
    tracker.observe(g);

    const planks = g.actors.filter((e) => e.kind === 'plank');
    expect(planks.length).toBe(13);
    for (const p of planks) {
      expect(tracker.variantFor(p.id)).toBe(variant.id);
      expect(tracker.spriteFor(p)).toBe(plankSpriteForVariant(variant.id));
    }
  }

  // Two different-variant crates breaking in the same tick at distinct x positions.
  g.reset();
  tracker.observe(g);
  const cedarId = idForVariant.get('cedar')!;
  const birchId = idForVariant.get('birch')!;
  g.nextId = Math.max(cedarId, birchId) + 10;
  const leftBox = g.create('box', 650, 380, 's_box1');
  leftBox.id = cedarId;
  const rightBox = g.create('box', 1250, 380, 's_box1');
  rightBox.id = birchId;
  tracker.observe(g);

  g.breakBox(leftBox);
  g.breakBox(rightBox);
  g.actors = g.actors.filter((e) => e.alive);
  tracker.observe(g);

  const leftPlanks = g.actors.filter((e) => e.kind === 'plank' && e.x < 950);
  const rightPlanks = g.actors.filter((e) => e.kind === 'plank' && e.x >= 950);
  expect(leftPlanks.length).toBe(13);
  expect(rightPlanks.length).toBe(13);
  for (const p of leftPlanks) expect(tracker.spriteFor(p)).toBe('s_plank_cedar');
  for (const p of rightPlanks) expect(tracker.spriteFor(p)).toBe('s_plank_birch');

  // Untracked staged planks fall back to default s_plank.
  g.reset();
  const staged = g.create('plank', 1000, 300, 's_plank');
  tracker.observe(g);
  expect(tracker.variantFor(staged.id)).toBeUndefined();
  expect(tracker.spriteFor(staged)).toBe('s_plank');
});
