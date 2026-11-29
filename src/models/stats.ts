// Facts about a built model, for the preview's info panel and the shot script.
import * as THREE from 'three';

export interface PartInfo {
  object: THREE.Object3D;
  name: string;
  depth: number;
  triangles: number;
  meshes: number;
  /** The material, when the part is a single mesh. */
  material?: THREE.Material;
}

export interface ModelStats {
  triangles: number;
  vertices: number;
  meshes: number;
  materials: THREE.Material[];
  /** Model-space bounds: x = along the facing, y = up, z = depth toward the camera. */
  box: THREE.Box3;
  size: THREE.Vector3;
  parts: PartInfo[];
  unnamed: number;
}

const trianglesOf = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3;
const materialsOf = (m: THREE.Mesh) =>
  Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];

export function modelStats(root: THREE.Object3D): ModelStats {
  const materials = new Set<THREE.Material>();
  let vertices = 0,
    unnamed = 0;
  const parts: PartInfo[] = [];
  const walk = (o: THREE.Object3D, depth: number): { triangles: number; meshes: number } => {
    const mesh = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh) : null;
    let triangles = 0,
      meshes = 0;
    const info: PartInfo | null =
      depth >= 0 ? { object: o, name: o.name, depth, triangles: 0, meshes: 0 } : null;
    if (info) parts.push(info);
    if (mesh) {
      triangles += trianglesOf(mesh.geometry);
      meshes++;
      vertices += mesh.geometry.attributes.position?.count ?? 0;
      for (const m of materialsOf(mesh)) materials.add(m);
      if (!o.name) unnamed++;
      if (info) info.material = materialsOf(mesh)[0];
    }
    for (const child of o.children) {
      const sub = walk(child, depth + 1);
      triangles += sub.triangles;
      meshes += sub.meshes;
    }
    if (info) {
      info.triangles = triangles;
      info.meshes = meshes;
    }
    return { triangles, meshes };
  };
  // The root itself is the model; its descendants are the parts.
  const total = walk(root, -1);
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(root, true);
  if (root.parent) box.applyMatrix4(root.parent.matrixWorld.clone().invert());
  return {
    triangles: total.triangles,
    vertices,
    meshes: total.meshes,
    materials: [...materials],
    box,
    size: box.getSize(new THREE.Vector3()),
    parts,
    unnamed,
  };
}

export function describeMaterial(m: THREE.Material) {
  const s = m as THREE.MeshPhysicalMaterial;
  const bits = [m.type.replace(/^Mesh|Material$/g, '')];
  if (typeof s.roughness === 'number') bits.push(`rough ${s.roughness.toFixed(2)}`);
  if (s.metalness) bits.push(`metal ${s.metalness.toFixed(2)}`);
  if (s.clearcoat) bits.push(`clearcoat ${s.clearcoat.toFixed(1)}`);
  if (m.transparent) bits.push(`alpha ${m.opacity.toFixed(2)}`);
  return {
    name: m.name || '(unnamed)',
    color: s.color ? `#${s.color.getHexString(THREE.SRGBColorSpace)}` : '#888888',
    detail: bits.join(' · '),
  };
}
