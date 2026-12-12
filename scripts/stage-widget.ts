// Build the stage widget: the painted Stage as the game lays it out, with a slider for the camera,
// so the parallax can be seen. One self-contained HTML file for T3 Code's html_preview/html_render.
//
//   bun run stage:widget [out.html]          # default .cache/stage/stage.html
//
// The page (src/viewer/stage-widget.html) draws the lit Stage using WebGL and the painting on canvas.
// Their placement is not copied: the game's own src/game/stage.ts is bundled into the page. The page
// can lay the Concept frame over the Stage at the frame's camera position.
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { HEIGHT, VIEW_WIDTH, WORLD_WIDTH } from '../src/game/assets';
import { Game } from '../src/game/engine';
import { stage, stageNames, STAGE_NORMAL, WHEEL_FLAT } from '../src/game/stage';

const root = resolve(import.meta.dir, '..');
const out = resolve(process.argv[2] ?? `${root}/.cache/stage/stage.html`);
await mkdir(dirname(out), { recursive: true });

const entry = `${root}/.cache/stage/widget-entry.ts`;
await mkdir(dirname(entry), { recursive: true });
await Bun.write(
  entry,
  `import {stageLight} from '${root}/src/viewer/stage-light'; import {afternoonLight,daylightAt,returnArc,returnLight} from '${root}/src/game/daylight'; import { SHADOW, stage, stageBack, stageGround } from '${root}/src/game/stage';\n(window as any).STAGE = {stageLight, afternoonLight, daylightAt, returnArc, returnLight, SHADOW, stage, stageBack, stageGround };\n`,
);
const built = await Bun.build({ entrypoints: [entry], format: 'iife', minify: true });
if (!built.success) throw new Error(built.logs.join('\n'));
const placement = await built.outputs[0]!.text();

const url = async (path: string, type: string) =>
  `data:${type};base64,${Buffer.from(await Bun.file(path).arrayBuffer()).toString('base64')}`;
const g = new Game(); // a fresh Game: the camera and the wheel angle the Concept frame was made from
const data = {
  width: VIEW_WIDTH,
  height: HEIGHT,
  frameView: g.viewX,
  windmill: g.windmill,
  images: Object.fromEntries(
    await Promise.all(
      stageNames.map(async (n) => [n, await url(`${root}/public/${stage.layers[n]!.file}`, 'image/webp')]),
    ),
  ),
  normals: await url(root + '/public/' + STAGE_NORMAL, 'image/webp'),
  flat: await url(root + '/public/' + WHEEL_FLAT, 'image/webp'),
  concept: await url(`${root}/concept-art/renders/04-scenes/scene-environment.webp`, 'image/webp'),
};
const html = (await Bun.file(`${root}/src/viewer/stage-widget.html`).text())
  .replace('__ASPECT__', `${VIEW_WIDTH} / ${HEIGHT}`)
  .replace('__MAX_VIEW__', String(WORLD_WIDTH - VIEW_WIDTH))
  .replace('__FRAME_VIEW__', String(g.viewX))
  .replace('__PLACEMENT__', () => placement)
  .replace('__DATA__', () => JSON.stringify(data));
await Bun.write(out, html);
console.log(out, `${Math.round(html.length / 1024)} KB`);
