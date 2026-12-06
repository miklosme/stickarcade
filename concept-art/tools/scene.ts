// Stage gameplay moments with the real engine state and draw them through
// the game's own drawWorld/drawGround, into a software canvas instead of the
// Three.js batch. The result is the "current look" plate for scene renders.
//   bun concept-art/tools/scene.ts
import { blit, canvas, original, out, pages, save, sprite, type Region } from './lib';
import { Game, type Actor, type Kind } from '../../src/game/engine';
import { drawGround, drawWorld, type Batch } from '../../src/game/render';
import { GROUND, HEIGHT } from '../../src/game/assets';
import { PNG } from 'pngjs';

const S = 2; // output pixels per game pixel

// Duck-typed stand-in for render.ts's Batch: same quad maths, drawn on a PNG.
class Soft {
  img: PNG;
  constructor(public width: number) {
    this.img = canvas(width * S, HEIGHT * S, [0, 0, 0]);
  }
  begin() {}
  end() {}
  quad(
    r: Region | null,
    x: number,
    y: number,
    w: number,
    h: number,
    ox = 0,
    oy = 0,
    sx = 1,
    sy = 1,
    angle = 0,
    color = 0xffffff,
    alpha = 1,
  ) {
    if (!r || alpha <= 0 || !sx || !sy) return;
    const c = Math.cos((angle * Math.PI) / 180),
      s = Math.sin((angle * Math.PI) / 180);
    const tint = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
    const src = pages[r.page]!,
      d = this.img;
    const reach = Math.hypot(w * sx, h * sy) + Math.hypot(ox * sx, oy * sy);
    const x0 = Math.max(0, Math.floor((x - reach) * S)),
      x1 = Math.min(d.width - 1, Math.ceil((x + reach) * S));
    const y0 = Math.max(0, Math.floor((y - reach) * S)),
      y1 = Math.min(d.height - 1, Math.ceil((y + reach) * S));
    for (let Y = y0; Y <= y1; Y++)
      for (let X = x0; X <= x1; X++) {
        const dx = (X + 0.5) / S - x,
          dy = (Y + 0.5) / S - y;
        const u = (dx * c - dy * s) / sx + ox,
          v = (dx * s + dy * c) / sy + oy;
        if (u < 0 || v < 0 || u >= w || v >= h) continue;
        const si = ((r.y + Math.floor((v * r.h) / h)) * src.width + r.x + Math.floor((u * r.w) / w)) * 4;
        const a = (src.data[si + 3]! / 255) * Math.min(1, alpha);
        if (a <= 0) continue;
        const di = (Y * d.width + X) * 4;
        for (let k = 0; k < 3; k++)
          d.data[di + k] = Math.round(((src.data[si + k]! * tint[k]!) / 255) * a + d.data[di + k]! * (1 - a));
      }
  }
  sprite(
    name: string,
    frame: number,
    x: number,
    y: number,
    sx = 1,
    sy = 1,
    angle = 0,
    color = 0xffffff,
    alpha = 1,
  ) {
    const s = sprite(name);
    const r = s.frames[Math.floor(Math.max(0, frame)) % s.frames.length]!;
    this.quad(r, x, y, s.width, s.height, s.originX, s.originY, sx, sy, angle, color, alpha);
  }
  background(name: string, x: number, y = 0) {
    const r = original.backgrounds[name];
    this.quad(r, x, y, r.w, r.h);
  }
  rect() {}
  text() {
    return 0;
  }
}

type Place = Partial<Actor> & { kind: Kind; sprite: string; x: number };
async function scene(file: string, actors: Place[], player?: Partial<Actor>) {
  const g = new Game();
  g.started = true;
  g.mode = 'playing';
  Object.assign(g.player, { visible: !!player, ...player });
  for (const a of actors) Object.assign(g.create(a.kind, a.x, a.y ?? GROUND, a.sprite), a);
  const b = new Soft(g.width);
  drawWorld(b as unknown as Batch, g, true, false); // the Original's stage, not the painted one
  drawGround(b as unknown as Batch, g, false);
  // Mud splats are the one actor the game draws on top of the ground strip.
  for (const e of g.actors) if (e.kind === 'mud') b.sprite(e.sprite, e.frame, e.x - g.viewX, e.y, e.sx, e.sy);
  await save(b.img, `${out}/inputs/${file}.png`);
  console.log(file, `${b.img.width}x${b.img.height}`, 'viewX', g.viewX);
  return b.img;
}

const enemy = { depth: -50 },
  box = { kind: 'box' as const, depth: 200 };

// The empty stage: sky, sun, windmill, barn, the parallax greenery and ground.
const stage = await scene('scene-environment', []);

// A close crop of the grass and soil, the reference for the ground-section render.
{
  const crop = canvas(711, 400);
  PNG.bitblt(stage, crop, 300, 560, 711, 400, 0, 0);
  await save(crop, `${out}/inputs/ref-ground.png`);
}

// A busy fight: one of everything, in poses taken from the original frames.
await scene(
  'scene-action',
  [
    { ...box, sprite: 's_box1', frame: 17, x: 640 },
    { ...box, sprite: 's_box2', frame: 3, x: 1060, y: 150 },
    { kind: 'bean', ...enemy, sprite: 's_bean_run', frame: 3, x: 735, sx: 1 },
    { kind: 'oct', ...enemy, sprite: 's_oct_attack', frame: 15, x: 860, sx: 1 },
    { kind: 'warrior', ...enemy, sprite: 's_skeleton_attack', frame: 4, x: 1175, sx: -1 },
    { kind: 'sheep', ...enemy, sprite: 's_sheep_jump', frame: 1, x: 1300, y: GROUND - 120, sx: -1 },
    { kind: 'oct', ...enemy, sprite: 's_oct_create', frame: 30, x: 1370, sx: -1 },
    { kind: 'hp', depth: 150, sprite: 's_powerup_hp', x: 880, y: GROUND - 150 },
  ],
  { sprite: 's_stickman_punch', frame: 5, sx: 1, x: 1000 },
);

// A crate bursting open: planks and smoke in the air, the saw wheel rolling
// out, a shield pickup floating, the hero mid-kick, a bean's mud splat.
const burst: Place[] = [];
const rnd = (() => {
  let s = 7;
  return (n: number) => ((s = (s * 16807) % 2147483647), s % n);
})();
for (let i = 0; i < 6; i++)
  burst.push({
    kind: 'smoke',
    depth: 145,
    sprite: i % 2 ? 's_smoke' : 's_smoke_bordered',
    frame: 2 + (i % 3),
    x: 1090 + rnd(110),
    y: GROUND - 30 - rnd(90),
    angle: rnd(360),
  });
for (let i = 0; i < 11; i++)
  burst.push({
    kind: 'plank',
    depth: rnd(400) - 200,
    sprite: 's_plank',
    frame: rnd(4),
    x: 1060 + rnd(190),
    y: GROUND - 20 - rnd(170),
    angle: rnd(360),
  });
await scene(
  'scene-crate-burst',
  [
    ...burst,
    { kind: 'wheel', depth: 150, sprite: 's_powerup_wheel', x: 1245, y: GROUND - 45, angle: 20 },
    { kind: 'shield', depth: 150, sprite: 's_powerup_shield', x: 850, y: GROUND - 80 },
    { kind: 'bonus', depth: 150, sprite: 's_powerup_bonus', x: 740, y: GROUND - 80 },
    { ...box, sprite: 's_box_roll1', frame: 3, x: 1400, sx: -1 },
    { kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 10, x: 930 },
    { kind: 'dead', depth: 0, sprite: 's_bean_die', frame: 4, x: 930, sx: -1 },
    { kind: 'dead', depth: 0, sprite: 's_sheep_dead', frame: 0, x: 640, sx: 1 },
  ],
  { sprite: 's_stickman_kick', frame: 4, sx: 1, x: 1010 },
);
