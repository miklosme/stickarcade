// Evaluate an expression in the composition page after rendering a frame:  bun debug.ts <frame> '<js>'
import { join, normalize, resolve } from 'node:path';
import { withPage } from '../widgets/cdp';
const work = resolve(import.meta.dir, '..'),
  repo = resolve(work, '../..');
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname);
    const file = path.startsWith('/repo/') ? join(repo, normalize(path.slice(6))) : join(work, normalize(path));
    const f = Bun.file(file);
    return (await f.exists()) ? new Response(f) : new Response('missing', { status: 404 });
  },
});
await withPage({ width: 1920, height: 1080 }, async ({ send, run }) => {
  await send('Page.navigate', { url: `http://127.0.0.1:${server.port}/comp/index.html` });
  await Bun.sleep(1500);
  console.log(await run(`(async () => { try { await window.render(${process.argv[2]}); return String(${process.argv[3]}); } catch (e) { return 'ERR ' + e.stack; } })()`));
});
server.stop(true);
