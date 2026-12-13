import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { CastRenderer } from './cast';

test('Cast warm-up draws the Bean ink once offscreen and restores the scratch target', () => {
  const cast = new CastRenderer();
  const world = new THREE.WebGLRenderTarget(960, 540);
  const scratch = world.clone();
  // Skip PMREM generation, which needs a WebGL context.
  Object.assign(cast, { envTarget: world.clone(), castTarget: scratch });
  let bound: THREE.WebGLRenderTarget | null = null;
  let draws = 0;
  const gl = {
    setRenderTarget(target: THREE.WebGLRenderTarget) {
      bound = target;
    },
    compileAsync: async () => {},
    clear() {},
    setClearColor() {},
    render(scene: THREE.Scene) {
      expect(bound).toBe(scratch);
      expect(scratch.scissorTest).toBe(true);
      expect(scratch.scissor.toArray()).toEqual([480, 270, 2, 2]);
      scene.traverseVisible((node) => {
        if (node instanceof THREE.Mesh && node.material.customProgramCacheKey().includes('bean-ink')) draws++;
      });
    },
  } as unknown as THREE.WebGLRenderer;
  const library = { models: new Map(), bySprite: new Map(), dispose() {} };
  for (const step of cast.warmupSteps(gl, library, world)) step();
  expect(draws).toBe(1);
  expect(scratch.scissorTest).toBe(false);
  expect(scratch.scissor.toArray()).toEqual([0, 0, 960, 540]);
  cast.dispose();
  world.dispose();
});
