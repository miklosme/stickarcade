// Vite plugin that compresses GLBs on the fly with meshopt (EXT_meshopt_compression) when imported
// with `?meshopt` (used by src/game/cast-load.ts). Source GLBs under blender/models/ stay raw for
// the viewer, inline widgets, tests and perf:models.
//
// Invariants preserved for every model:
//   - Every node's name, parent, and local TRS (translation, rotation, scale) stays unchanged. Mesh
//     nodes are the rig bones, and the renderer also looks up sockets, eye marks (scale 0.001),
//     `crate`, `dome`, `tentacle` and `inkSphere` by name.
//   - Positions stay untouched FLOAT32 in object-space game pixels (0.00000 px error). Quantizing
//     positions would inject node transforms or wrapper nodes, breaking rigs, direct object-space
//     reads in cast-crate.ts / octopus.ts / cast.ts, and near-coplanar bevel depth on crate-body.
//   - Material names, mesh/primitive order, skins (joints, inverse bind matrices) and embedded
//     textures stay intact. No scene-restructuring transforms (flatten, join, dedup across names,
//     node prune).
// Quantized, as the only lossy step: normals and tangents to 8 bits, UVs to 12 bits (UVs outside
// 0..1 are left alone by gltf-transform), vertex colours and skin weights to 8 bits.
import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const VIRTUAL_PREFIX = '\0meshopt-glb:';
const DEV_ROUTE = '/__meshopt-glb/';

let ioPromise: Promise<NodeIO> | null = null;

function getIo(): Promise<NodeIO> {
  if (!ioPromise) {
    ioPromise = Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]).then(() =>
      new NodeIO()
        .setLogger(new Logger(Logger.Verbosity.ERROR))
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({
          'meshopt.encoder': MeshoptEncoder,
          'meshopt.decoder': MeshoptDecoder,
        }),
    );
  }
  return ioPromise;
}

/** Compress one raw GLB into an EXT_meshopt_compression GLB while preserving scene graph & TRS. */
export async function compressGlb(raw: Uint8Array): Promise<Uint8Array> {
  const io = await getIo();
  const doc = await io.readBinary(raw);

  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size', cleanup: false }),
    // Keep POSITION as exact float32 so no node transforms are added; quantize non-position streams.
    quantize({
      pattern: /^(NORMAL|TANGENT|TEXCOORD|COLOR|WEIGHTS)(_\d+)?$/,
      quantizeNormal: 8,
      quantizeTexcoord: 12,
      quantizeColor: 8,
      quantizeWeight: 8,
      cleanup: false,
    }),
    // Only discard orphaned accessors left behind by reorder/quantize; keep all nodes & materials.
    prune({ propertyTypes: [PropertyType.ACCESSOR], keepAttributes: true, keepIndices: true }),
  );

  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  return io.writeBinary(doc);
}

interface CacheEntry {
  key: string;
  data: Promise<Uint8Array>;
}

/** Vite plugin serving/emitting meshopt-compressed GLBs for `.glb?meshopt` imports. */
export function meshoptGlbPlugin(): Plugin {
  let root = process.cwd();
  let isBuild = false;
  let base = '/';
  const cache = new Map<string, CacheEntry>();

  const loadCompressed = async (absPath: string): Promise<Uint8Array> => {
    const info = await stat(absPath);
    const key = `${info.mtimeMs}:${info.size}`;
    const hit = cache.get(absPath);
    if (hit && hit.key === key) return hit.data;
    const data = readFile(absPath).then((buf) =>
      compressGlb(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)),
    );
    cache.set(absPath, { key, data });
    // a failed read (a request racing a Blender export) must not stay cached
    data.catch(() => {
      if (cache.get(absPath)?.data === data) cache.delete(absPath);
    });
    return data;
  };

  return {
    name: 'stickarcade-meshopt-glb',
    enforce: 'pre',

    configResolved(config) {
      root = config.root;
      isBuild = config.command === 'build';
      base = config.base;
    },

    resolveId(source, importer) {
      const qIdx = source.indexOf('?');
      if (qIdx < 0) return null;
      const query = source.slice(qIdx + 1);
      if (query !== 'meshopt') return null;
      const clean = source.slice(0, qIdx);
      if (!clean.endsWith('.glb')) return null;

      const absPath = clean.startsWith('/')
        ? resolve(root, clean.slice(1))
        : importer
          ? resolve(dirname(importer.split('?')[0]!), clean)
          : resolve(root, clean);
      return VIRTUAL_PREFIX + absPath;
    },

    async load(id) {
      if (!id.startsWith(VIRTUAL_PREFIX)) return null;
      const absPath = id.slice(VIRTUAL_PREFIX.length);

      if (isBuild) {
        const compressed = await loadCompressed(absPath);
        const refId = this.emitFile({
          type: 'asset',
          name: basename(absPath),
          source: compressed,
        });
        return `export default import.meta.ROLLUP_FILE_URL_${refId};`;
      }

      const rel = relative(root, absPath).split(sep).join('/');
      const prefix = !base || base === './' ? '/' : base.endsWith('/') ? base : `${base}/`;
      return `export default ${JSON.stringify(`${prefix}__meshopt-glb/${rel}`)};`;
    },

    configureServer(server) {
      server.middlewares.use(DEV_ROUTE, async (req, res, next) => {
        if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        let urlPath: string;
        try {
          urlPath = decodeURIComponent(req.url.split('?')[0]!.replace(/^\/+/, ''));
        } catch {
          return next();
        }
        if (!urlPath.endsWith('.glb')) return next();
        const absPath = resolve(root, urlPath);
        const rootWithSep = root.endsWith(sep) ? root : root + sep;
        if (!absPath.startsWith(rootWithSep)) return next();

        try {
          const bytes = await loadCompressed(absPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'model/gltf-binary');
          res.setHeader('Content-Length', String(bytes.byteLength));
          res.setHeader('Cache-Control', 'no-cache');
          if (req.method === 'HEAD') res.end();
          else res.end(Buffer.from(bytes));
        } catch (err) {
          next(err);
        }
      });
    },
  };
}
