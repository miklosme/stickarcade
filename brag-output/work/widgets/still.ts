// One picture of a widget page in the dark theme:  bun still.ts <page.html> <out.png> [extra css] [wait ms]
import { resolve } from 'node:path';
import { THEME, withPage } from './cdp';
const [html, out, css = '', wait = '2500'] = process.argv.slice(2);
await withPage({ width: 728, height: 900 }, async ({ send, run, frame, shot, resize }) => {
  await send('Page.navigate', { url: `file://${resolve(html!)}` });
  await Bun.sleep(Number(wait));
  await run(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(THEME + css)}; document.head.append(s); })()`);
  await frame();
  const h = Math.ceil(await run(`document.body.scrollHeight`));
  await resize(h);
  await Bun.sleep(400);
  await frame();
  await shot(resolve(out!));
  console.log(out, 728 * 2, h * 2);
});
