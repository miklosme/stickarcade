// Reference drawings the preview puts around a model: the original sprite, the
// rig skeleton, the collision mask and the grids. All of them sit in the z = 0
// plane (the plane the 2D game lives in) or on the ground.
import * as THREE from 'three';
import { assets, assetUrl } from '../game/assets';
import { skeletonOf } from '../rig/character';
import { characters } from '../rig/characters';
import { sideColor } from '../rig/skeletons';
import { spriteSpace } from './kit';
import type { ModelMeta } from './types';

let pagesPromise: Promise<HTMLImageElement[]> | undefined;
/** The atlas pages, loaded once. */
export function loadPages(): Promise<HTMLImageElement[]> {
  pagesPromise ??= Promise.all(
    assets.pages.map(
      (p) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`could not load ${p}`));
          img.src = assetUrl(p);
        }),
    ),
  );
  return pagesPromise;
}

const tintOf = (meta: ModelMeta) => new THREE.Color(meta.spriteTint ?? 0xffffff);

export type OverlayMode = 'off' | 'sprite' | 'silhouette';
export const SILHOUETTE_RED = 0xff2d3d;

/** The sprite frame as a card at z = 0, drawn over the model. */
export function spriteCard(meta: ModelMeta, pages: HTMLImageElement[]) {
  const sp = spriteSpace(meta.sprite),
    f = sp.sprite.frames[meta.frame]!;
  const image = pages[f.page]!;
  const map = new THREE.Texture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: map },
      rect: {
        value: new THREE.Vector4(
          f.x / image.width,
          1 - (f.y + f.h) / image.height,
          f.w / image.width,
          f.h / image.height,
        ),
      },
      tint: { value: tintOf(meta) },
      solid: { value: 0 },
      opacity: { value: 1 },
    },
    vertexShader: `uniform vec4 rect; varying vec2 at;
      void main(){ at = rect.xy + uv * rect.zw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tint; uniform float solid; uniform float opacity; varying vec2 at;
      void main(){ vec4 t = texture2D(map, at); gl_FragColor = vec4(mix(t.rgb * tint, tint, solid), t.a * opacity);
      #include <colorspace_fragment>
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.h), material);
  mesh.position.set((sp.left + sp.right) / 2, (sp.top + sp.bottom) / 2, 0);
  mesh.renderOrder = 10;
  mesh.name = 'spriteCard';
  return {
    mesh,
    set(mode: OverlayMode, opacity: number) {
      mesh.visible = mode !== 'off';
      material.uniforms.solid!.value = mode === 'silhouette' ? 1 : 0;
      (material.uniforms.tint!.value as THREE.Color).copy(
        mode === 'silhouette' ? new THREE.Color(SILHOUETTE_RED) : tintOf(meta),
      );
      material.uniforms.opacity!.value = opacity;
    },
    dispose() {
      map.dispose();
      material.dispose();
      mesh.geometry.dispose();
    },
  };
}

function lines(points: number[], color: THREE.ColorRepresentation, opacity = 1, onTop = false, loop = false) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.LineBasicMaterial({
    color,
    transparent: opacity < 1 || onTop,
    opacity,
    depthTest: !onTop,
    depthWrite: false,
  });
  const object = loop ? new THREE.LineLoop(geometry, material) : new THREE.LineSegments(geometry, material);
  if (onTop) object.renderOrder = 11;
  return object;
}

function rect(l: number, r: number, b: number, t: number, color: THREE.ColorRepresentation, opacity = 1) {
  return lines([l, b, 0, r, b, 0, r, t, 0, l, t, 0], color, opacity, true, true);
}

/** The outline of the sprite frame, at z = 0. */
export function frameRect(meta: ModelMeta) {
  const sp = spriteSpace(meta.sprite);
  return rect(sp.left, sp.right, sp.bottom, sp.top, 0x8a909c, 0.6);
}

/** The collision mask the game uses while this sprite shows, at z = 0. */
export function maskRect(meta: ModelMeta) {
  const mask = characters.find((c) => c.id === meta.id)?.timing[meta.sprite]?.mask;
  const { sprite: s } = spriteSpace(meta.sprite);
  // Fall back to the sprite's own stored box, which is what GameMaker collides with.
  const b = mask ?? {
    left: s.bbox.left - s.originX,
    right: s.bbox.right - s.originX,
    top: s.bbox.top - s.originY,
    bottom: s.bbox.bottom - s.originY,
  };
  // The box is in inclusive pixels with +Y down; a pixel covers [n, n + 1).
  return rect(b.left, b.right + 1, -(b.bottom + 1), -b.top, 0x5dff9c, 0.95);
}

/**
 * The reviewed rig pose of the sprite frame: red near, blue far, yellow centre.
 * Each joint is drawn at the depth the model gives it, or at z = 0.
 */
export function skeletonLines(meta: ModelMeta, depth: Record<string, number> = {}): THREE.Object3D | null {
  const character = characters.find((c) => c.id === meta.id);
  const pose = character?.rig.animations[meta.sprite]?.[meta.frame];
  const skeleton = character && skeletonOf(character, meta.sprite);
  if (!pose || !skeleton) return null;
  const { at } = spriteSpace(meta.sprite);
  const side = new Map(skeleton.joints.map((j) => [j.id, j.side]));
  const group = new THREE.Group();
  const bonePos: number[] = [],
    boneCol: number[] = [],
    jointPos: number[] = [],
    jointCol: number[] = [];
  const c = new THREE.Color();
  for (const [a, b] of skeleton.bones) {
    const pa = pose[a],
      pb = pose[b];
    if (!pa || !pb) continue;
    const va = at(pa[0], pa[1]),
      vb = at(pb[0], pb[1]);
    bonePos.push(va.x, va.y, depth[a] ?? 0, vb.x, vb.y, depth[b] ?? 0);
    // A bone takes the colour of its outer joint, like the rig review page.
    c.set(sideColor[side.get(b) ?? 'center']);
    boneCol.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  for (const [id, p] of Object.entries(pose)) {
    const v = at(p[0], p[1]);
    jointPos.push(v.x, v.y, depth[id] ?? 0);
    c.set(sideColor[side.get(id) ?? 'center']);
    jointCol.push(c.r, c.g, c.b);
  }
  const bones = new THREE.BufferGeometry();
  bones.setAttribute('position', new THREE.Float32BufferAttribute(bonePos, 3));
  bones.setAttribute('color', new THREE.Float32BufferAttribute(boneCol, 3));
  const boneLines = new THREE.LineSegments(
    bones,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  boneLines.renderOrder = 12;
  const joints = new THREE.BufferGeometry();
  joints.setAttribute('position', new THREE.Float32BufferAttribute(jointPos, 3));
  joints.setAttribute('color', new THREE.Float32BufferAttribute(jointCol, 3));
  const jointDots = new THREE.Points(
    joints,
    new THREE.PointsMaterial({
      size: 7,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  jointDots.renderOrder = 13;
  group.add(boneLines, jointDots);
  return group;
}

function gridLines(
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  point: (a: number, b: number) => [number, number, number],
) {
  const minor: number[] = [],
    major: number[] = [];
  const snap = (v: number, up: boolean) => (up ? Math.ceil(v / 10) : Math.floor(v / 10)) * 10;
  for (let a = snap(a0, true); a <= snap(a1, false); a += 10)
    (a % 50 === 0 ? major : minor).push(...point(a, b0), ...point(a, b1));
  for (let b = snap(b0, true); b <= snap(b1, false); b += 10)
    (b % 50 === 0 ? major : minor).push(...point(a0, b), ...point(a1, b));
  const group = new THREE.Group();
  group.add(lines(minor, 0x7d8694, 0.22), lines(major, 0x7d8694, 0.5));
  return group;
}

/** Ground grid: a line every 10 px, a stronger one every 50, and an arrow pointing the way the model faces. */
export function groundGrid(left: number, right: number, depth = 100) {
  const l = Math.floor(left / 50) * 50 - 50,
    r = Math.ceil(right / 50) * 50 + 50;
  const group = gridLines(l, r, -depth, depth, (x, z) => [x, 0.05, z]);
  const tip = right + 44,
    tail = right + 14;
  const arrow = lines(
    [tail, 0.1, 0, tip, 0.1, 0, tip, 0.1, 0, tip - 9, 0.1, 6, tip, 0.1, 0, tip - 9, 0.1, -6],
    0xffd23f,
    0.95,
  );
  group.add(arrow);
  return group;
}

/** Pixel grid over the sprite frame at z = 0, the same grid as scripts/rig-sheet.ts. */
export function pixelGrid(meta: ModelMeta) {
  const { sprite: s, at } = spriteSpace(meta.sprite);
  // Lines sit on sprite coordinates, so they read the same as in the rig tools.
  return gridLines(0, s.width, 0, s.height, (x, y) => at(x, y).toArray());
}

/** Free the GPU resources of anything built here. */
export function disposeTree(object: THREE.Object3D) {
  object.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const material = m.material as THREE.Material | THREE.Material[] | undefined;
    for (const one of Array.isArray(material) ? material : material ? [material] : []) one.dispose();
  });
}
