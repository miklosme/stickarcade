// Where each painted layer of the Stage sits on screen at one camera position, from the game's own
// layout code (src/game/stage.ts). The video shows the layers pulled apart in depth.
//
//   bun brag-output/work/comp/stage-layout.ts [viewX=574]   -> comp/stage-layout.json
import { GROUND } from '../../../src/game/assets';
import { stage, stageBack, stageGround } from '../../../src/game/stage';

const viewX = Number(process.argv[2] ?? 574);
const draws = [...stageBack(viewX, 853, 20), stageGround(viewX)];
const planes: Record<string, string> = { tower: 'windmill', wheel: 'windmill' };
const out = draws.map((d) => ({
  name: d.name,
  plane: planes[d.name] ?? d.name,
  file: stage.layers[d.name]!.file,
  // top-left corner and size, in game pixels (853 x 480 is the screen); the wheel turns about (px, py)
  left: d.x - d.ox,
  top: d.y - d.oy,
  w: d.w,
  h: d.h,
  px: d.ox,
  py: d.oy,
  angle: d.angle,
}));
await Bun.write(`${import.meta.dir}/stage-layout.json`, JSON.stringify({ viewX, ground: GROUND, layers: out }, null, 1));
console.log(out.map((o) => `${o.name} ${o.left},${o.top} ${o.w}x${o.h}`).join('\n'));
