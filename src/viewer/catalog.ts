// Every GLB under blender/, grouped by folder. A folder is one model; its files
// are the model's parts.
//
// A part's name is its file name without the folder's name in front:
// models/skeleton/skeleton-sword.glb is the part `sword`. The part named `body`
// (or the only part) is the base. Each other part hangs on the base's node
// `socket_<part name>`; without that node it is placed at the model's origin.

export interface PartFile {
  name: string;
  /** Path from the repo root. */
  file: string;
  url: string;
}

export interface ModelEntry {
  /** Folder under blender/, e.g. `models/skeleton`. */
  id: string;
  label: string;
  group: string;
  /** The base first, then the rest by name. */
  parts: PartFile[];
}

const urls = import.meta.glob<string>('/blender/**/*.glb', { query: '?url', import: 'default', eager: true });

function collect(): ModelEntry[] {
  const folders = new Map<string, PartFile[]>();
  for (const [path, url] of Object.entries(urls)) {
    const file = path.replace(/^\//, '');
    const id = file.replace(/^blender\//, '').replace(/\/[^/]+$/, '');
    const leaf = id.split('/').pop()!;
    const stem = file
      .split('/')
      .pop()!
      .replace(/\.glb$/, '');
    const name = stem.startsWith(`${leaf}-`) ? stem.slice(leaf.length + 1) : stem;
    folders.set(id, [...(folders.get(id) ?? []), { name, file, url }]);
  }
  const isBase = (p: PartFile) => p.name === 'body';
  return [...folders.entries()]
    .map(([id, parts]) => ({
      id,
      label: id.split('/').pop()!,
      group: id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '',
      parts: parts.sort((a, b) => Number(isBase(b)) - Number(isBase(a)) || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const catalog = collect();

// A GLB was exported again, added or removed: reload. The page keeps its model,
// toggles and camera across the reload.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());
