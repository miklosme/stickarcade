// A stand-in for a model that has not been made yet: a block the size of the
// sprite's collision box.
import * as THREE from 'three';
import { named, spriteSpace } from './kit';
import type { ModelSource } from './types';

export function placeholder(sprite: string): ModelSource {
  return {
    status: 'placeholder',
    notes: ['Not modelled yet. The block is the sprite’s collision box.'],
    build() {
      const { sprite: s, at } = spriteSpace(sprite);
      const a = at(s.bbox.left, s.bbox.bottom + 1),
        b = at(s.bbox.right + 1, s.bbox.top);
      const w = b.x - a.x,
        h = b.y - a.y;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, Math.min(w, h)),
        new THREE.MeshStandardMaterial({ name: 'placeholder', color: 0x8d94a0, roughness: 0.8 }),
      );
      mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
      const root = named('placeholder', new THREE.Group());
      root.add(named('collisionBox', mesh));
      return root;
    },
  };
}
