// Capture the repo's real inline animation preview (bun run anim:widget <model>) being used: it
// opens on the model at rest, a cursor turns it, then plays the run, puts the 2D sprite
// beside the 3D model and plays the attack.
//
//   bun brag-output/work/widgets/anim.ts [model=skeleton]
//
// Writes widgets/anim-<model>/f_0000.png ... (1456 px wide, the 728 px page at 2x), cursor.json
// ([{x, y, down}] in CSS px, one per frame) and meta.json. The page runs on a virtual clock, one
// thirtieth of a second per frame, so the animation plays at the game's speed. It gets a dark theme
// through the CSS variables the T3 Code host gives it, and a shorter stage (400 px for 560 px) so
// the whole preview fits the thread in the video.
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { THEME, withPage } from './cdp';

const root = resolve(import.meta.dir, '../../..');
const model = process.argv[2] ?? 'skeleton';
const out = `${import.meta.dir}/anim-${model}`;
const FRAMES = 185,
  WIDTH = 728,
  STEP = 1000 / 30;
await mkdir(out, { recursive: true });

await withPage({ width: WIDTH, height: 700, virtualClock: true }, async ({ send, run, frame, shot, resize }) => {
  await send('Page.navigate', { url: `file://${root}/.cache/viewer/${model}-anim.html` });
  const step = () => run(`__step(${STEP})`);
  for (let i = 0; ; i++) {
    if (i > 300) throw new Error('the model did not load');
    await Bun.sleep(100);
    await step();
    if (await run(`!!document.getElementById('wv-stat')?.textContent && document.querySelectorAll('#wv-anims button').length > 0`)) break;
  }
  await run(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(THEME + ' .wv-stage { height: 400px !important; }')}; document.head.append(s); window.dispatchEvent(new Event('resize')); })()`);
  await step();
  await frame();
  const height = Math.ceil(await run(`document.querySelector('.wv').getBoundingClientRect().bottom + 14`));
  await resize(height);
  await run(`window.dispatchEvent(new Event('resize'))`);
  const centre = (sel: string) =>
    run(`(() => { const b = [...document.querySelectorAll('.wv button')].find((b) => ${sel}); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`) as Promise<[number, number]>;
  const text = (t: string) => `b.textContent.trim() === ${JSON.stringify(t)}`;
  // before the capture: the model at rest, seen from three-quarters
  await run(`[...document.querySelectorAll('.wv button')].find((b) => ${text('Stand')}).click(); document.querySelector('[data-view="tq"]').click(); document.querySelector('[data-show="model"]').click()`);
  for (let i = 0; i < 20; i++) await step();
  await frame();
  const attack = await centre(text('Attack')),
    both = await centre(text('Side by side')),
    runB = await centre(text('Run'));
  const stage = (await run(`(() => { const r = document.querySelector('.wv-stage').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`)) as number[];
  const sx = (k: number) => stage[0]! + stage[2]! * k,
    sy = (k: number) => stage[1]! + stage[3]! * k;

  // the cursor's path: [frame, x, y, button down]; positions between keys are eased
  const keys: [number, number, number, boolean][] = [
    [0, sx(0.92), sy(0.95), false],
    [12, sx(0.66), sy(0.5), false],
    [13, sx(0.66), sy(0.5), true],
    [48, sx(0.4), sy(0.46), true], // turn the model
    [49, sx(0.4), sy(0.46), false],
    [62, runB[0], runB[1], false],
    [64, runB[0], runB[1], true], // click: Run
    [66, runB[0], runB[1], false],
    [94, runB[0] + 8, runB[1] + 3, false],
    [106, both[0], both[1], false],
    [108, both[0], both[1], true], // click: Side by side
    [110, both[0], both[1], false],
    [136, both[0] - 6, both[1] + 2, false],
    [146, attack[0], attack[1], false],
    [148, attack[0], attack[1], true], // click: Attack
    [150, attack[0], attack[1], false],
    [184, attack[0] + 40, attack[1] + 30, false],
  ];
  const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
  const at = (f: number) => {
    let i = keys.findIndex((k) => k[0] > f);
    if (i < 0) i = keys.length;
    const a = keys[Math.max(0, i - 1)]!,
      b = keys[Math.min(keys.length - 1, i)]!;
    const k = b[0] === a[0] ? 0 : ease((f - a[0]) / (b[0] - a[0]));
    return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, down: a[3] };
  };
  const track: { x: number; y: number; down: boolean }[] = [];
  let down = false;
  for (let f = 0; f < FRAMES; f++) {
    const c = at(f);
    const mouse = (type: string) =>
      send('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : down ? 1 : 0, clickCount: 1 });
    if (c.down && !down) {
      down = true;
      await mouse('mousePressed');
    } else if (!c.down && down) {
      await mouse('mouseReleased');
      down = false;
    } else await mouse('mouseMoved');
    await step();
    await frame();
    await shot(`${out}/f_${String(f).padStart(4, '0')}.png`);
    track.push({ x: +c.x.toFixed(1), y: +c.y.toFixed(1), down: c.down });
  }
  await Bun.write(`${out}/cursor.json`, JSON.stringify(track));
  await Bun.write(`${out}/meta.json`, JSON.stringify({ width: WIDTH * 2, height: height * 2, frames: FRAMES }));
  console.log(`${out}  ${FRAMES} frames, ${WIDTH * 2}x${height * 2}`);
});
