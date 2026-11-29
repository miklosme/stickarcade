// Shared building blocks for the models: the sprite → model coordinate
// mapping, the reviewed rig joints, the material palette and a few geometry
// helpers. Conventions are in MODELS.md.
import * as THREE from 'three';
import { assets } from '../game/assets';
import { characters } from '../rig/characters';

/**
 * Sprite pixels → model space. Sprite px (x, y) has +Y down from the frame's
 * top-left; the model has +Y up from the sprite origin. `z` is depth toward
 * the game camera.
 */
export function spriteSpace(name: string) {
  const s = assets.sprites[name];
  if (!s) throw new Error(`unknown sprite ${name}`);
  return {
    sprite: s,
    at: (x: number, y: number, z = 0) => new THREE.Vector3(x - s.originX, s.originY - y, z),
    /** The frame rectangle in model space. */
    left: -s.originX,
    right: s.width - s.originX,
    top: s.originY,
    bottom: s.originY - s.height,
  };
}

/** The reviewed rig joints of one frame, in model space at z = 0. Depth is the modeller's call. */
export function rigPose(characterId: string, sprite: string, frame = 0): Record<string, THREE.Vector3> {
  const pose = characters.find((c) => c.id === characterId)?.rig.animations[sprite]?.[frame];
  if (!pose) throw new Error(`no rig pose for ${characterId} ${sprite} frame ${frame}`);
  const { at } = spriteSpace(sprite);
  return Object.fromEntries(Object.entries(pose).map(([id, [x, y]]) => [id, at(x, y)]));
}

// The palette of the concept art (see the STYLE paragraph in any
// concept-art/renders/**/*.prompt.txt). Each call returns a new material.
const std = (p: THREE.MeshStandardMaterialParameters) => () => new THREE.MeshStandardMaterial(p);
const phys = (p: THREE.MeshPhysicalMaterialParameters) => () => new THREE.MeshPhysicalMaterial(p);
export const mat = {
  /** Satin charcoal-black rubber: the stick figures and the bean. */
  rubber: phys({ name: 'rubber', color: 0x1c1d22, roughness: 0.42, sheen: 0.6, sheenRoughness: 0.5 }),
  /** Matte ivory bone: the warrior's skull. */
  bone: std({ name: 'bone', color: 0xf1e7cf, roughness: 0.78 }),
  /** The hero's pale face disc. */
  face: std({ name: 'face', color: 0xe8e3da, roughness: 0.7 }),
  /** Semi-gloss cool steel with a bright bevel. */
  steel: std({ name: 'steel', color: 0xb4bdc8, roughness: 0.3, metalness: 0.55, envMapIntensity: 1.5 }),
  steelDark: std({ name: 'steelDark', color: 0x5d646e, roughness: 0.45, metalness: 0.65 }),
  /** Glossy, opaque jelly blue: the octopus. */
  jelly: phys({
    name: 'jelly',
    color: 0x1f62e0,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    sheen: 0.4,
    sheenColor: 0x9fd0ff,
  }),
  eyeWhite: std({ name: 'eyeWhite', color: 0xf6f4ee, roughness: 0.45 }),
  pupil: std({ name: 'pupil', color: 0x0c0c0e, roughness: 0.25 }),
} as const;

/** Set an object's name (the preview lists parts by name) and return it. */
export function named<T extends THREE.Object3D>(name: string, object: T): T {
  object.name = name;
  return object;
}

/** A named group of parts. */
export function part(name: string, ...children: THREE.Object3D[]): THREE.Group {
  const g = named(name, new THREE.Group());
  if (children.length) g.add(...children);
  return g;
}

/** A straight round rod from a to b with hemispherical ends: one stick-limb segment. */
export function rod(
  name: string,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  radialSegments = 16,
): THREE.Mesh {
  const length = a.distanceTo(b);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, radialSegments), material);
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return named(name, mesh);
}

/**
 * A round tube swept through points along a smooth curve, with rounded ends:
 * a bent limb in one piece. `radius` is a number, or a function of t (0 at the
 * first point, 1 at the last) for a taper.
 */
export function tube(
  name: string,
  points: THREE.Vector3[],
  radius: number | ((t: number) => number),
  material: THREE.Material,
  { segments = 32, radialSegments = 16, capRings = 5 } = {},
): THREE.Mesh {
  // Centripetal: no loops or overshoot at a sharp bend such as an elbow.
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const r = typeof radius === 'number' ? () => radius : radius;
  const frames = curve.computeFrenetFrames(segments, false);
  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = [];
  const ring = radialSegments + 1;
  const p = new THREE.Vector3(),
    n = new THREE.Vector3();
  // Rings along the curve, then a hemisphere of `capRings` rings at each end.
  // Use fewer for an end that is buried in another part.
  const cap = Math.max(1, capRings);
  const rows: { t: number; along: number; scale: number }[] = [];
  for (let j = cap; j >= 1; j--) {
    const a = (j / cap) * (Math.PI / 2);
    rows.push({ t: 0, along: -Math.sin(a), scale: Math.cos(a) });
  }
  for (let i = 0; i <= segments; i++) rows.push({ t: i / segments, along: 0, scale: 1 });
  for (let j = 1; j <= cap; j++) {
    const a = (j / cap) * (Math.PI / 2);
    rows.push({ t: 1, along: Math.sin(a), scale: Math.cos(a) });
  }
  for (const row of rows) {
    const i = Math.round(row.t * segments);
    const N = frames.normals[i]!,
      B = frames.binormals[i]!,
      T = frames.tangents[i]!;
    curve.getPointAt(row.t, p);
    const rad = r(row.t);
    for (let k = 0; k <= radialSegments; k++) {
      const a = (k / radialSegments) * Math.PI * 2;
      n.copy(N)
        .multiplyScalar(Math.cos(a) * row.scale)
        .addScaledVector(B, Math.sin(a) * row.scale)
        .addScaledVector(T, row.along);
      pos.push(p.x + n.x * rad, p.y + n.y * rad, p.z + n.z * rad);
      n.normalize();
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let j = 0; j < rows.length - 1; j++)
    for (let k = 0; k < radialSegments; k++) {
      const a = j * ring + k,
        b = a + ring;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setIndex(idx);
  return named(name, new THREE.Mesh(geometry, material));
}

/** A sphere, optionally squashed per axis. Lower `segments` for small parts such as eyes and fists. */
export function ball(
  name: string,
  center: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  scale: [number, number, number] = [1, 1, 1],
  segments = 40,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, segments, Math.max(6, Math.round(segments * 0.7))),
    material,
  );
  mesh.position.copy(center);
  mesh.scale.set(...scale);
  return named(name, mesh);
}
