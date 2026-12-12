import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { glbLoader } from '../../scripts/glb-loader';
import { compressGlb } from '../../vite-meshopt-glb.ts';

test('both Octopus eyes still sample a dark pupil and a white surround after compression', async () => {
  const raw = await Bun.file('blender/models/octopus/octopus-body.glb').bytes();
  const bytes = await compressGlb(raw);
  const loader = glbLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(bytes.slice().buffer, '');
  for (const name of ['nearEye', 'farEye']) {
    const eye = scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const { width, height, data } = eye.material.map!.image as THREE.DataTexture['image'];
    const uv = eye.geometry.getAttribute('uv');
    const indices = eye.geometry.index!.array;
    // Sample triangle centres. Checking only the embedded PNG would miss a lost or flipped UV island.
    const samples: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]!,
        b = indices[i + 1]!,
        c = indices[i + 2]!;
      const x = Math.floor(((uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3) * width);
      const y = Math.floor(((uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3) * height);
      samples.push(data![4 * (y * width + x)]!);
    }
    expect(Math.min(...samples)).toBeLessThan(64);
    expect(Math.max(...samples)).toBeGreaterThan(192);
  }
});

interface NodeSnapshot {
  path: string;
  type: string;
  name: string;
  pos: [number, number, number];
  quat: [number, number, number, number];
  scale: [number, number, number];
  materials: string[];
  tris: number;
}

function snapshotScene(root: THREE.Object3D): NodeSnapshot[] {
  const out: NodeSnapshot[] = [];
  const walk = (o: THREE.Object3D, prefix: string) => {
    const path = `${prefix}/${o.name}`;
    const mesh = o as THREE.Mesh;
    let materials: string[] = [];
    let tris = 0;
    if (mesh.isMesh) {
      materials = [mesh.material].flat().map((m) => m.name);
      const g = mesh.geometry;
      tris = (g.index ? g.index.count : g.attributes.position!.count) / 3;
    }
    out.push({
      path,
      type: (o as THREE.SkinnedMesh).isSkinnedMesh
        ? 'SkinnedMesh'
        : mesh.isMesh
          ? 'Mesh'
          : (o as THREE.Bone).isBone
            ? 'Bone'
            : o.type,
      name: o.name,
      pos: [o.position.x, o.position.y, o.position.z],
      quat: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w],
      scale: [o.scale.x, o.scale.y, o.scale.z],
      materials,
      tris,
    });
    for (const child of o.children) walk(child, path);
  };
  walk(root, '');
  return out;
}

test('meshopt compression preserves scene graph, TRS, materials, skins and exact positions for every model', async () => {
  await MeshoptDecoder.ready;
  const loader = glbLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const files = [...new Bun.Glob('blender/models/*/*.glb').scanSync()].sort();
  expect(files.length).toBeGreaterThanOrEqual(14);

  await Promise.all(
    files.map(async (file) => {
      const raw = new Uint8Array(await Bun.file(file).arrayBuffer());
      const compressed = await compressGlb(raw);
      expect(compressed.byteLength).toBeLessThan(raw.byteLength);

      const [rawGltf, cmpGltf] = await Promise.all([
        loader.parseAsync(new Uint8Array(raw).buffer, ''),
        loader.parseAsync(new Uint8Array(compressed).buffer, ''),
      ]);

      const rawNodes = snapshotScene(rawGltf.scene);
      const cmpNodes = snapshotScene(cmpGltf.scene);
      expect(cmpNodes.length).toBe(rawNodes.length);

      for (let i = 0; i < rawNodes.length; i++) {
        const a = rawNodes[i]!;
        const b = cmpNodes[i]!;
        expect(b.path).toBe(a.path);
        expect(b.type).toBe(a.type);
        expect(b.name).toBe(a.name);
        expect(b.materials).toEqual(a.materials);
        expect(b.tris).toBe(a.tris);
        for (let k = 0; k < 3; k++) {
          expect(Math.abs(a.pos[k]! - b.pos[k]!)).toBeLessThan(1e-6);
          expect(Math.abs(a.scale[k]! - b.scale[k]!)).toBeLessThan(1e-6);
        }
        const dot =
          a.quat[0] * b.quat[0] + a.quat[1] * b.quat[1] + a.quat[2] * b.quat[2] + a.quat[3] * b.quat[3];
        const sign = dot < 0 ? -1 : 1;
        for (let k = 0; k < 4; k++) {
          expect(Math.abs(a.quat[k]! - sign * b.quat[k]!)).toBeLessThan(1e-6);
        }
      }

      // Check skinned meshes keep identical bones and inverse bind matrices, and positions stay exact.
      const rawMeshes: THREE.Mesh[] = [];
      const cmpMeshes: THREE.Mesh[] = [];
      rawGltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) rawMeshes.push(o as THREE.Mesh);
      });
      cmpGltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) cmpMeshes.push(o as THREE.Mesh);
      });
      expect(cmpMeshes.length).toBe(rawMeshes.length);

      for (let i = 0; i < rawMeshes.length; i++) {
        const a = rawMeshes[i]!;
        const b = cmpMeshes[i]!;
        if ((a as THREE.SkinnedMesh).isSkinnedMesh) {
          const sa = (a as THREE.SkinnedMesh).skeleton;
          const sb = (b as THREE.SkinnedMesh).skeleton;
          expect(sb.bones.map((bone) => bone.name)).toEqual(sa.bones.map((bone) => bone.name));
          expect(sb.boneInverses.length).toBe(sa.boneInverses.length);
          for (let j = 0; j < sa.boneInverses.length; j++) {
            for (let e = 0; e < 16; e++) {
              expect(
                Math.abs(sa.boneInverses[j]!.elements[e]! - sb.boneInverses[j]!.elements[e]!),
              ).toBeLessThan(1e-6);
            }
          }
        }
        const pa = a.geometry.attributes.position!;
        const pb = b.geometry.attributes.position!;
        expect(pb.count).toBe(pa.count);
        expect(pb.array).toBeInstanceOf(Float32Array);
        const set = new Set<string>();
        for (let v = 0; v < pa.count; v++) set.add(`${pa.getX(v)},${pa.getY(v)},${pa.getZ(v)}`);
        for (let v = 0; v < pb.count; v++) {
          expect(set.has(`${pb.getX(v)},${pb.getY(v)},${pb.getZ(v)}`)).toBe(true);
        }
      }
    }),
  );
});
