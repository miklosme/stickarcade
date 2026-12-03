// Loads a model's GLB files and composes them: gear goes on the base's sockets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ModelEntry, PartFile } from './catalog';

export const SOCKET_PREFIX = 'socket_';

export interface MeshInfo {
  object: THREE.Mesh;
  name: string;
  triangles: number;
  vertices: number;
  materials: THREE.Material[];
}

export interface Part extends PartFile {
  object: THREE.Object3D;
  /** The socket node this part hangs on. Undefined for the base and for parts without a socket. */
  socket?: string;
  isBase: boolean;
  triangles: number;
  meshes: MeshInfo[];
}

export interface Assembly {
  id: string;
  root: THREE.Group;
  parts: Part[];
  /** Socket nodes of the base, by name. */
  sockets: THREE.Object3D[];
}

const trianglesOf = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3;

function meshesOf(root: THREE.Object3D): MeshInfo[] {
  const meshes: MeshInfo[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // A mesh with several materials arrives as a group of primitives named <mesh>_1, <mesh>_2, ...
    meshes.push({
      object: mesh,
      name: mesh.name || '(unnamed)',
      triangles: trianglesOf(mesh.geometry),
      vertices: mesh.geometry.attributes.position?.count ?? 0,
      materials: Array.isArray(mesh.material) ? mesh.material : [mesh.material],
    });
  });
  return meshes;
}

export async function loadAssembly(entry: ModelEntry): Promise<Assembly> {
  const loader = new GLTFLoader();
  const scenes = await Promise.all(entry.parts.map((p) => loader.loadAsync(p.url).then((g) => g.scene)));
  const root = new THREE.Group();
  root.name = entry.id;
  const base = scenes[0]!;
  const sockets: THREE.Object3D[] = [];
  base.traverse((o) => {
    if (o.name.startsWith(SOCKET_PREFIX)) sockets.push(o);
  });
  const parts = entry.parts.map((file, i): Part => {
    const object = scenes[i]!;
    object.name = file.name;
    // Read the part's own meshes before it is attached, so the base does not count its gear.
    const meshes = meshesOf(object);
    const socket = i === 0 ? undefined : sockets.find((s) => s.name === SOCKET_PREFIX + file.name);
    return {
      ...file,
      object,
      socket: socket?.name,
      isBase: i === 0,
      triangles: meshes.reduce((sum, m) => sum + m.triangles, 0),
      meshes,
    };
  });
  parts.forEach((part, i) => {
    const socket = part.socket && sockets.find((s) => s.name === part.socket);
    (i > 0 && socket ? socket : root).add(part.object);
  });
  root.updateWorldMatrix(true, true);
  return { id: entry.id, root, parts, sockets };
}

/** Bounds of the visible meshes, in model space. */
export function visibleBox(assembly: Assembly): THREE.Box3 {
  const box = new THREE.Box3();
  assembly.root.updateWorldMatrix(true, true);
  const one = new THREE.Box3();
  for (const part of assembly.parts)
    for (const m of part.meshes) {
      let shown = true;
      for (let o: THREE.Object3D | null = m.object; o && shown; o = o.parent) shown = o.visible;
      if (!shown) continue;
      m.object.geometry.computeBoundingBox();
      box.union(one.copy(m.object.geometry.boundingBox!).applyMatrix4(m.object.matrixWorld));
    }
  if (box.isEmpty()) box.set(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 100, 50));
  return box;
}

export function disposeAssembly(assembly: Assembly) {
  for (const part of assembly.parts)
    for (const m of part.meshes) {
      m.object.geometry.dispose();
      for (const material of m.materials) material.dispose();
    }
}
