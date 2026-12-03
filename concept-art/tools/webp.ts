// The renders are checked in as WebP: the model's PNGs are about 1 MB each
// and stay local (gitignored), the WebP copy beside each is about 20 times
// smaller. gen.ts writes the copy after every render; run this file to
// (re)write the copies for everything already rendered.
//   bun concept-art/tools/webp.ts
// Uses `cwebp` (brew install webp), or ImageMagick (`magick`) when it is not installed.
import { Glob } from 'bun';
import { resolve } from 'node:path';

const renders = resolve(import.meta.dir, '../renders');

export async function webp(png: string) {
  const target = png.replace(/\.png$/, '.webp');
  // ImageMagick writes the copy on a machine without cwebp.
  const cmd = Bun.which('cwebp')
    ? ['cwebp', '-quiet', '-q', '90', png, '-o', target]
    : ['magick', png, '-quality', '90', target];
  const p = Bun.spawn(cmd, { stdout: 'ignore', stderr: 'pipe' });
  if ((await p.exited) !== 0)
    throw new Error(`${cmd[0]} failed for ${png}: ${await new Response(p.stderr).text()}`);
  return target;
}

// A render is a PNG that gen.ts wrote (it has a .prompt.txt beside it) or a
// silhouette overlay. Contact sheets and comparison folders are not copied.
if (import.meta.main) {
  let n = 0;
  for await (const rel of new Glob('{02-cast,03-objects,04-scenes,05-sheets}/*.png').scan(renders)) {
    const png = `${renders}/${rel}`;
    const isRender = await Bun.file(png.replace(/\.png$/, '.prompt.txt')).exists();
    if (!isRender && !rel.includes('/_overlay')) continue;
    await webp(png);
    n++;
  }
  console.log(`${n} renders copied to WebP`);
}
