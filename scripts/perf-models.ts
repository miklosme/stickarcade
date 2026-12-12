// Audit the Cast's 3D models against a budget: what each GLB costs to download, to keep in memory
// and to draw. Static: it reads the GLB files and runs nothing in a browser.
//
//   bun run perf:models [--json FILE]
//
// For each model folder in blender/models/ (the folders the game bundles, see src/game/cast-load.ts)
// it reads every part's GLB (header, JSON chunk and binary chunk) and reports:
//   bytes, gzip    the source GLB and its gzip size
//   shippedGzip    gzip after the same meshopt transform Vite applies for the game
//   tris, verts    summed over the mesh nodes of the scene, as drawn (a mesh used by two nodes counts twice)
//   draws          primitives of the scene's mesh nodes: one draw call each, per instance on screen
//   nodes          scene nodes the animation moves (the rigs move rigid parts; only the octopus's tentacle is skinned)
//   materials      materials, and the images embedded in the GLB (with their pixel size)
//   size           the model's height in game px (one model unit is one game px), its height on a
//                  2x-DPR screen, and the triangles per screen pixel of its bounding box there
// Budgets are in BUDGET below and PERFORMANCE.md explains them.
import { gzipSync } from 'bun';
import { compressGlb } from '../vite-meshopt-glb';
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';

const root = new URL('..', import.meta.url).pathname;

/** Per model, on a mid-range phone in a browser; PERFORMANCE.md has the reasoning. */
export const BUDGET = {
  character: { tris: 10_000, draws: 20, gzipKB: 250 },
  prop: { tris: 3_000, draws: 6, gzipKB: 100 },
};
const PROPS = new Set(['powerup-hp', 'powerup-shield', 'powerup-bonus', 'powerup-wheel', 'crate']);
/** Meshes the game hides at load (cast-load.ts): the bean's ink spheres. */
const HIDDEN = /^ink(Sphere|\d+)$/;
const DPR = 2;

interface Gltf {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: {
    name?: string;
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }[];
  meshes: {
    name?: string;
    primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[];
  }[];
  accessors: { count: number; componentType: number; type: string; min?: number[]; max?: number[] }[];
  materials?: { name?: string }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
  extensionsUsed?: string[];
}

function readGlb(bytes: Uint8Array) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB');
  const jsonLength = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Gltf;
  const binStart = 20 + jsonLength + 8;
  return { json, bin: bytes.subarray(binStart) };
}

/** Width and height of a PNG or JPEG image. */
function imageSize(data: Uint8Array): [number, number] | null {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data[0] === 0x89 && data[1] === 0x50) return [dv.getUint32(16), dv.getUint32(20)];
  if (data[0] === 0xff && data[1] === 0xd8) {
    let i = 2;
    while (i < data.length) {
      const marker = data[i + 1]!;
      const length = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) return [dv.getUint16(i + 7), dv.getUint16(i + 5)];
      i += 2 + length;
    }
  }
  return null;
}

export interface PartReport {
  file: string;
  bytes: number;
  gzip: number;
  tris: number;
  verts: number;
  draws: number;
  nodes: number;
  materials: number;
  images: { width: number; height: number; bytes: number; mime: string }[];
  extensions: string[];
  bounds: Box3;
}

export function auditPart(file: string, bytes: Uint8Array): PartReport {
  const { json, bin } = readGlb(bytes);
  let tris = 0,
    verts = 0,
    draws = 0,
    nodes = 0;
  const bounds = new Box3();
  const visit = (index: number, parent: Matrix4) => {
    const node = json.nodes[index]!;
    nodes++;
    const local = new Matrix4();
    if (node.matrix) local.fromArray(node.matrix);
    else
      local.compose(
        new Vector3(...((node.translation ?? [0, 0, 0]) as [number, number, number])),
        new Quaternion(...((node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number])),
        new Vector3(...((node.scale ?? [1, 1, 1]) as [number, number, number])),
      );
    const world = parent.clone().multiply(local);
    if (node.mesh !== undefined && !HIDDEN.test(node.name ?? '')) {
      for (const p of json.meshes[node.mesh]!.primitives) {
        const position = json.accessors[p.attributes.POSITION!]!;
        const count = p.indices !== undefined ? json.accessors[p.indices]!.count : position.count;
        if ((p.mode ?? 4) === 4) tris += count / 3;
        verts += position.count;
        draws++;
        if (position.min && position.max) {
          const box = new Box3(
            new Vector3(...(position.min as [number, number, number])),
            new Vector3(...(position.max as [number, number, number])),
          );
          bounds.union(box.applyMatrix4(world));
        }
      }
    }
    for (const child of node.children ?? []) visit(child, world);
  };
  for (const n of json.scenes[json.scene ?? 0]!.nodes) visit(n, new Matrix4());
  const images = (json.images ?? []).map((img) => {
    const view = img.bufferView !== undefined ? json.bufferViews[img.bufferView]! : null;
    const data = view ? bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength) : null;
    const size = data ? imageSize(data) : null;
    return {
      width: size?.[0] ?? 0,
      height: size?.[1] ?? 0,
      bytes: view?.byteLength ?? 0,
      mime: img.mimeType ?? img.uri ?? '?',
    };
  });
  return {
    file,
    bytes: bytes.byteLength,
    gzip: gzipSync(bytes as Uint8Array<ArrayBuffer>).byteLength,
    tris,
    verts,
    draws,
    nodes,
    materials: json.materials?.length ?? 0,
    images,
    extensions: json.extensionsUsed ?? [],
    bounds,
  };
}

export interface ModelReport {
  model: string;
  kind: 'character' | 'prop';
  parts: (PartReport & { shippedGzip: number })[];
  shippedGzip: number;
  bytes: number;
  gzip: number;
  tris: number;
  verts: number;
  draws: number;
  nodes: number;
  /** Height of the model in game px (its parts' bounds, at rest; gear on sockets not placed). */
  heightPx: number;
  /** Triangles per screen pixel of the bounding box at 2x DPR (the front faces are about half). */
  trisPerPx: number;
  /** Texture memory once uploaded (RGBA8 with mipmaps), in bytes. */
  textureBytes: number;
  over: string[];
}

export async function auditModels(): Promise<ModelReport[]> {
  const glob = new Bun.Glob('blender/models/*/*.glb');
  const byModel = new Map<string, ModelReport['parts']>();
  for await (const path of glob.scan({ cwd: root })) {
    const model = path.split('/')[2]!;
    const bytes = await Bun.file(`${root}/${path}`).bytes();
    const shippedGzip = gzipSync((await compressGlb(bytes)) as Uint8Array<ArrayBuffer>).byteLength;
    const part = { ...auditPart(path, bytes), shippedGzip };
    byModel.set(model, [...(byModel.get(model) ?? []), part]);
  }
  const reports: ModelReport[] = [];
  for (const [model, parts] of [...byModel].sort(([a], [b]) => a.localeCompare(b))) {
    const kind = PROPS.has(model) ? 'prop' : 'character';
    const sum = (k: 'bytes' | 'gzip' | 'shippedGzip' | 'tris' | 'verts' | 'draws' | 'nodes') =>
      parts.reduce((s, p) => s + p[k], 0);
    const body = parts.find((p) => p.file.endsWith('-body.glb')) ?? parts[0]!;
    const size = body.bounds.getSize(new Vector3());
    const heightPx = size.y;
    const screenArea = size.x * size.y * DPR * DPR;
    const textureBytes = parts
      .flatMap((p) => p.images)
      .reduce((s, i) => s + Math.round(i.width * i.height * 4 * (4 / 3)), 0);
    const r: ModelReport = {
      model,
      kind,
      parts,
      bytes: sum('bytes'),
      gzip: sum('gzip'),
      shippedGzip: sum('shippedGzip'),
      tris: sum('tris'),
      verts: sum('verts'),
      draws: sum('draws'),
      nodes: sum('nodes'),
      heightPx,
      trisPerPx: screenArea > 0 ? sum('tris') / screenArea : 0,
      textureBytes,
      over: [],
    };
    const b = BUDGET[kind];
    if (r.tris > b.tris) r.over.push(`tris ${r.tris} > ${b.tris}`);
    if (r.draws > b.draws) r.over.push(`draws ${r.draws} > ${b.draws}`);
    if (r.gzip / 1024 > b.gzipKB) r.over.push(`gzip ${(r.gzip / 1024).toFixed(0)} KB > ${b.gzipKB} KB`);
    reports.push(r);
  }
  return reports;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const jsonAt = args.indexOf('--json');
  const reports = await auditModels();
  const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
  const rows = reports.map((r) => ({
    model: r.model,
    kind: r.kind,
    tris: r.tris,
    verts: r.verts,
    draws: r.draws,
    nodes: r.nodes,
    file: kb(r.bytes),
    'source gzip': kb(r.gzip),
    'shipped gzip': kb(r.shippedGzip),
    'texture MB': (r.textureBytes / 1048576).toFixed(2),
    'height px': Math.round(r.heightPx),
    'tris/px@2x': r.trisPerPx.toFixed(2),
    textures: r.parts
      .flatMap((p) => p.images)
      .map((i) => `${i.width}x${i.height}`)
      .join(' '),
    'over budget': r.over.join('; ') || '-',
  }));
  console.table(rows);
  const total = (k: 'bytes' | 'gzip' | 'shippedGzip' | 'tris') => reports.reduce((s, r) => s + r[k], 0);
  console.log(
    `all models: ${total('tris')} tris, ${kb(total('bytes'))} (${kb(total('gzip'))} source gzip, ${kb(total('shippedGzip'))} shipped gzip); ` +
      `extensions used: ${[...new Set(reports.flatMap((r) => r.parts.flatMap((p) => p.extensions)))].join(', ') || 'none'}`,
  );
  console.log(`budgets: ${JSON.stringify(BUDGET)}`);
  if (jsonAt >= 0) {
    await Bun.write(
      args[jsonAt + 1]!,
      JSON.stringify(
        reports.map(({ parts, ...r }) => ({ ...r, parts: parts.map(({ bounds, ...p }) => p) })),
        null,
        2,
      ),
    );
  }
}
