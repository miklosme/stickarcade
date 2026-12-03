// Build the animation widget that an agent shows inline in a T3 Code thread: one self-contained
// HTML file that plays a model's rig animations, with the original sprite to compare against.
//
//   bun scripts/anim-widget.ts <model> [out.html]
//
// <model> is a folder under blender/models/ that has a pose solver (src/anim/index.ts), such as
// `stickman`. Default output: .cache/viewer/<model>-anim.html.
//
// The page is src/viewer/anim-widget.html with the data filled in: the body GLB, every animation
// solved and baked into a clip (src/anim/), and the sprite frames cut from the atlas. It loads
// three.js from the jsDelivr CDN. It is a snapshot: build and render it again after the rig data,
// the solver or the GLB changes.
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeAnimation, prepareModel } from '../src/anim/clip';
import { animated } from '../src/anim/index';
import { besideShift, restFrames, stageBox } from '../src/anim/stage';
import { assets } from '../src/game/assets';

const root = resolve(import.meta.dir, '..');
const id = (process.argv[2] ?? '').replace(/^(blender\/)?(models\/)?/, '');
const model = animated[`models/${id}`];
if (!model) {
  console.error(`usage: bun scripts/anim-widget.ts <model> [out.html]
models with a pose solver: ${Object.keys(animated).join(', ')}`);
  process.exit(1);
}
const out = resolve(process.argv[3] ?? `${root}/.cache/viewer/${id}-anim.html`);
const { character, spec } = model;

const glb = await Bun.file(`${root}/blender/models/${id}/${id}-body.glb`).arrayBuffer();
const scene = (await new GLTFLoader().parseAsync(glb.slice(0), '')).scene;
const rest = prepareModel(scene, spec);

// Every sprite frame, cut from its atlas page into one sheet.
const names = Object.keys(character.rig.animations);
const cells = names.flatMap((name) => assets.sprites[name]!.frames.map((region) => ({ name, region })));
const cellW = Math.max(...cells.map((c) => c.region.w)),
  cellH = Math.max(...cells.map((c) => c.region.h));
const columns = Math.ceil(Math.sqrt(cells.length));
const sheet = new PNG({ width: columns * cellW, height: Math.ceil(cells.length / columns) * cellH });
const pages = new Map<number, PNG>();
for (const [i, { region }] of cells.entries()) {
  if (!pages.has(region.page))
    pages.set(
      region.page,
      PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${assets.pages[region.page]}`).bytes())),
    );
  const x = (i % columns) * cellW,
    y = Math.floor(i / columns) * cellH;
  PNG.bitblt(pages.get(region.page)!, sheet, region.x, region.y, region.w, region.h, x, y);
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;
let cell = 0;
const animations = names.map((name) => {
  const baked = bakeAnimation(character, rest, name, 'flat');
  const sprite = assets.sprites[name]!;
  const timing = character.timing[name] ?? { speed: 0.5, mode: 'loop' as const };
  const clip = THREE.AnimationClip.toJSON(baked.clip) as { tracks: { times: number[]; values: number[] }[] };
  for (const track of clip.tracks) track.values = Array.from(track.values, round);
  const box = stageBox(baked, false);
  return {
    name,
    label: name.replace(/^s_[a-z]+_/, ''),
    count: baked.count,
    loops: baked.loops,
    speed: timing.speed,
    mode: timing.mode,
    rest: restFrames(timing),
    hits: (timing.events ?? []).filter((e) => e.kind === 'hit').map((e) => e.frame),
    clip,
    box: [...box.min.toArray(), ...box.max.toArray()].map(round),
    shift: round(besideShift(baked)),
    sprite: {
      originX: sprite.originX,
      originY: sprite.originY,
      // Top-left corner of each frame on the sheet.
      frames: sprite.frames.map((region) => {
        const i = cell++;
        return [(i % columns) * cellW, Math.floor(i / columns) * cellH, region.w, region.h];
      }),
    },
  };
});

const data = {
  glb: Buffer.from(glb).toString('base64'),
  // What prepareModel (src/anim/clip.ts) did to the model; the page does the same.
  parts: Object.keys(rest.parent),
  bones: rest.bones.map((b) => ({ part: b.spec.part, frame: b.frame.toArray().map(round) })),
  sheet: { png: PNG.sync.write(sheet).toString('base64'), width: sheet.width, height: sheet.height },
  animations,
};
const title = id[0]!.toUpperCase() + id.slice(1);
const html = (await Bun.file(`${root}/src/viewer/anim-widget.html`).text())
  .replace('__TITLE__', `${title} animation`)
  .replace('__DATA__', () => JSON.stringify(data));
await Bun.write(out, html);
console.log(
  `${out}  ${(html.length / 1024).toFixed(0)} KB  ${animations.map((a) => `${a.label} ${a.count}`).join(', ')}`,
);
