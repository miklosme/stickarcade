import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

// Run after Vite writes both its hashed chunks and the unchanged filenames in public/.
export async function buildWorker(dir: string) {
  const files = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((file) => file.isFile())
    .map((file) => relative(dir, join(file.parentPath, file.name)).split(sep).join('/'))
    .filter((file) => /^(assets\/|music\/|icon-|index\.html$|manifest\.webmanifest$)/.test(file))
    .sort();
  const integrity: Record<string, string> = {};
  for (const file of files) {
    const digest = createHash('sha256')
      .update(await readFile(join(dir, file)))
      .digest('base64');
    integrity[file] = 'sha256-' + digest;
  }
  const manifest = JSON.stringify(integrity);
  const worker = await readFile(new URL('./worker.js', import.meta.url), 'utf8');
  const version = createHash('sha256').update(manifest).update(worker).digest('hex');
  await writeFile(join(dir, 'sw.js'), `const version = '${version}';\nconst files = ${manifest};\n${worker}`);
}
