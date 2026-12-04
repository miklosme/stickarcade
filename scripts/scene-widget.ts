// Build the scene widget: the game's empty stage (the frame of
// concept-art/renders/04-scenes/scene-environment) with the Blender props in place of their sprites,
// seen through the game's camera. One self-contained HTML file for T3 Code's html_preview/html_render.
//
//   bun scripts/scene-widget.ts [out.html]          # default .cache/viewer/scene-environment.html
//
// The layout is not copied: the game's own drawWorld/drawGround run on a fresh Game (the state the
// concept frame was made from, concept-art/tools/scene.ts) into a batch that records every call.
// Each recorded sprite or background becomes a flat plane; s_windmill, s_windmill_wheel, s_barn and
// bg_ground are swapped for blender/models/{windmill,barn,ground}, and the greenery layers bg_thujas,
// bg_bigbushes, bg_trees and bg_smallbushes for blender/models/{cypresses,hedges,trees,bushes}. The
// page can switch back to the 2D frame and to the concept render. The trees, hedges and cypresses
// can also be shown as their concept renders, cut out and laid on the layers' plants
// (scripts/greenery-cutout.ts).
import { PNG } from 'pngjs';
import { resolve } from 'node:path';
import { Game } from '../src/game/engine';
import { drawGround, drawWorld, type Batch } from '../src/game/render';
import { GROUND, HEIGHT } from '../src/game/assets';
import { conceptLayers } from './greenery-cutout';

const root = resolve(import.meta.dir, '..');
const out = resolve(process.argv[2] ?? `${root}/.cache/viewer/scene-environment.html`);
const original = await Bun.file(`${root}/src/game/original.json`).json();
const pages = await Promise.all(
  (original.pages as string[]).map(async (p) =>
    PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())),
  ),
);
type Region = { page: number; x: number; y: number; w: number; h: number };

// One recorded draw call: a quad with its origin at (x, y) in screen pixels (y down).
type Call = { name: string; x: number; y: number; ox: number; oy: number; sx: number; sy: number; angle: number };
const calls: Call[] = [];
const regions = new Map<string, Region>();
const rec = {
  begin() {},
  end() {},
  rect() {},
  text() {
    return 0;
  },
  sprite(name: string, frame: number, x: number, y: number, sx = 1, sy = 1, angle = 0) {
    const s = original.sprites[name];
    regions.set(name, s.frames[Math.max(0, Math.floor(frame)) % s.frames.length]);
    calls.push({ name, x, y, ox: s.originX, oy: s.originY, sx, sy, angle });
  },
  background(name: string, x: number, y = 0) {
    regions.set(name, original.backgrounds[name]);
    calls.push({ name, x, y, ox: 0, oy: 0, sx: 1, sy: 1, angle: 0 });
  },
};
const g = new Game();
g.started = true;
g.mode = 'playing';
g.player.visible = false;
drawWorld(rec as unknown as Batch, g, true);
drawGround(rec as unknown as Batch, g);

function png(r: Region) {
  const src = pages[r.page]!;
  const img = new PNG({ width: r.w, height: r.h });
  for (let y = 0; y < r.h; y++)
    src.data.copy(img.data, y * r.w * 4, ((r.y + y) * src.width + r.x) * 4, ((r.y + y) * src.width + r.x + r.w) * 4);
  return 'data:image/png;base64,' + PNG.sync.write(img).toString('base64');
}
const images = Object.fromEntries([...regions].map(([n, r]) => [n, { url: png(r), w: r.w, h: r.h }]));
const glb = async (p: string) => Buffer.from(await Bun.file(`${root}/blender/models/${p}`).arrayBuffer()).toString('base64');
const models = {
  windmill: await glb('windmill/windmill-body.glb'),
  wheel: await glb('windmill/windmill-wheel.glb'),
  barn: await glb('barn/barn-body.glb'),
  ground: await glb('ground/ground-body.glb'),
  // the greenery, one model per background layer
  bg_thujas: await glb('cypresses/cypresses-body.glb'),
  bg_bigbushes: await glb('hedges/hedges-body.glb'),
  bg_trees: await glb('trees/trees-body.glb'),
  bg_smallbushes: await glb('bushes/bushes-body.glb'),
};
const concept =
  'data:image/webp;base64,' +
  Buffer.from(await Bun.file(`${root}/concept-art/renders/04-scenes/scene-environment.webp`).arrayBuffer()).toString(
    'base64',
  );
// The greenery layers cut from their concept renders (concept-art/renders/03-objects), as stand-ins.
const plants = await conceptLayers(original, pages);
const data = { width: g.width, height: HEIGHT, ground: GROUND, windmill: g.windmill, calls, images, plants, models, concept };

const html = (await Bun.file(`${root}/src/viewer/scene-widget.html`).text())
  .replace('__ASPECT__', `${g.width} / ${HEIGHT}`)
  .replace('__SCENE__', () => JSON.stringify(data));
await Bun.write(out, html);
console.log(out, `${Math.round(html.length / 1024)} KB`, `${calls.length} draw calls`, `viewX ${g.viewX}`);
