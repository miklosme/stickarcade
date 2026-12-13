import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildWorker } from './pwa';

test('offline build includes lazy game files and changes when an unversioned asset changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stickarcade-'));
  try {
    for (const file of ['index.html', 'assets/cast-123.glb', 'music/song/bass.m4a', 's/1/index.html']) {
      await Bun.write(join(dir, file), 'original');
    }
    const worker = Bun.file(join(dir, 'sw.js'));
    await buildWorker(dir);
    const first = await worker.text();
    expect(first).toContain('assets/cast-123.glb');
    expect(first).toContain(
      'index.html":"sha256-' + new Bun.CryptoHasher('sha256').update('original').digest('base64'),
    );
    expect(first).toContain('music/song/bass.m4a');
    expect(first).not.toContain('s/1/index.html');
    await buildWorker(dir);
    expect(await worker.text()).toBe(first);
    await Bun.write(join(dir, 'music/song/bass.m4a'), 'updated');
    await buildWorker(dir);
    expect(await worker.text()).not.toBe(first);
  } finally {
    await rm(dir, { recursive: true });
  }
});
