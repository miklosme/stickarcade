// Build the reference cards that go to the image models: key frames of each
// sprite family, enlarged on a flat backdrop, with no text (labels leak into
// renders). Every card keeps the sprites at one common scale.
//   bun concept-art/tools/cards.ts
import { PNG } from 'pngjs';
import { blit, canvas, original, out, pages, save, sprite, type RGB } from './lib';

type Item = [name: string, frame: number, opts?: { tint?: RGB; flip?: boolean }];
const BG: RGB = [176, 186, 196];
const BLACK: RGB = [0, 0, 0];

// One frame cut to its opaque pixels, remembering where the sprite origin
// (the ground contact point) sits so rows can share a ground line.
function cut([name, frame, opts]: Item) {
  const s = sprite(name),
    f = s.frames[frame % s.frames.length]!,
    src = pages[f.page]!;
  let l = f.w,
    t = f.h,
    r = -1,
    b = -1;
  for (let y = 0; y < f.h; y++)
    for (let x = 0; x < f.w; x++)
      if (src.data[((f.y + y) * src.width + f.x + x) * 4 + 3]! > 8) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
  if (r < 0) throw new Error(`${name}[${frame}] is empty`);
  const w = r - l + 1,
    h = b - t + 1;
  const img = new PNG({ width: w, height: h });
  blit(img, { ...f, x: f.x + l, y: f.y + t, w, h }, 0, 0);
  if (opts?.tint)
    for (let i = 0; i < img.data.length; i += 4)
      for (let c = 0; c < 3; c++) img.data[i + c] = Math.round((img.data[i + c]! * opts.tint[c]!) / 255);
  // Feet-anchored sprites keep their height above the origin; centre-anchored
  // ones (power-ups, smoke) just sit on the row's ground line.
  const up = s.originY >= s.height - 1 ? Math.max(h, s.originY - t) : h;
  return { img, w, h, up, flip: !!opts?.flip };
}

async function card(file: string, rows: Item[][], scale = 3, gap = 26, aspect = 16 / 9, bg: RGB = BG) {
  const cut2 = rows.map((r) => r.map(cut));
  const rowW = cut2.map((r) => r.reduce((w, c) => w + c.w * scale + gap, gap));
  const rowH = cut2.map((r) => Math.max(...r.map((c) => c.up)) * scale + gap * 2);
  // Pad out to the aspect ratio the render will use, so the models, which
  // emit fixed aspect ratios, do not have to crop or squash the card.
  const w0 = Math.max(...rowW),
    h0 = rowH.reduce((a, b) => a + b, 0);
  const W = Math.max(w0, Math.ceil(h0 * aspect)),
    H = Math.max(h0, Math.ceil(W / aspect));
  const img = canvas(W, H, bg);
  let y = (H - h0) / 2;
  cut2.forEach((r, i) => {
    let x = gap + (W - rowW[i]!) / 2;
    const ground = y + rowH[i]! - gap;
    for (const c of r) {
      blit(img, { page: 0, x: 0, y: 0, w: c.w, h: c.h }, x, ground - c.h * scale, scale, c.flip, 1, c.img);
      x += c.w * scale + gap;
    }
    y += rowH[i]!;
  });
  await save(img, `${out}/inputs/${file}.png`);
  console.log(file, `${W}x${H}`);
}

const hero = (n: string, f: number): Item => [`s_stickman_${n}`, f, { tint: BLACK }];

// One single-pose reference per game object. Animation is the rig's job
// (src/rig), so the models only need to see what each object looks like.
const objects: Record<string, [Item[][], number]> = {
  stickman: [[[hero('stand', 0)]], 6],
  warrior: [[[['s_skeleton_stand', 0]]], 6],
  octopus: [[[['s_oct_stand', 0]]], 7],
  'octopus-tentacle': [[[['s_oct_attack', 12]]], 6],
  bean: [[[['s_bean_stand', 0]]], 12],
  sheep: [[[['s_sheep_run', 0]]], 9],
  crate: [[[['s_box1', 17]]], 7],
  planks: [
    [
      [
        ['s_plank', 0],
        ['s_plank', 1],
      ],
      [
        ['s_plank', 2],
        ['s_plank', 3],
      ],
    ],
    10,
  ],
  smoke: [
    [
      [
        ['s_smoke_bordered', 1],
        ['s_smoke_bordered', 2],
        ['s_smoke_bordered', 3],
      ],
    ],
    5,
  ],
  'powerup-hp': [[[['s_powerup_hp', 0]]], 10],
  'powerup-shield': [[[['s_powerup_shield', 0]]], 9],
  'powerup-bonus': [[[['s_powerup_bonus', 0]]], 12],
  'powerup-wheel': [[[['s_powerup_wheel', 0]]], 8],
  barn: [[[['s_barn', 0]]], 4],
  sun: [[[['s_sun', 0]]], 4],
  swing: [[[['s_swing', 0]]], 4],
  mud: [[[['s_bean_mud', 9]]], 8],
};
// The sword-swing arc is a pale translucent streak, so it gets a dark backdrop.
for (const [name, [rows, scale]] of Object.entries(objects))
  await card(`obj-${name}`, rows, scale, 80, 1, name === 'swing' ? [52, 58, 70] : BG);

// The windmill is two sprites in the game (tower + rotating wheel); assemble
// it the way drawWorld does so the reference shows the finished building.
{
  const S = 4,
    mill = sprite('s_windmill'),
    wheel = sprite('s_windmill_wheel');
  const H = 400 * S,
    W = H,
    ground = H - 30 * S,
    mx = W / 2;
  const img = canvas(W, H, BG);
  blit(img, mill.frames[0]!, mx - mill.originX * S, ground - mill.originY * S, S);
  blit(
    img,
    wheel.frames[0]!,
    mx - (wheel.width - wheel.originX) * S,
    ground - 170 * S - wheel.originY * S,
    S,
    true,
  );
  await save(img, `${out}/inputs/obj-windmill.png`);
  console.log('obj-windmill', `${W}x${H}`);
}

// Line-up: every character standing on one ground line at true relative
// size, so renders keep the cast's proportions to each other.
await card(
  'card-lineup',
  [
    [
      ['s_bean_stand', 0],
      ['s_sheep_run', 0],
      hero('stand', 0),
      ['s_skeleton_stand', 0],
      ['s_oct_stand', 0],
      ['s_box1', 17],
    ],
  ],
  4,
  60,
);

// Background layers (the greenery): a background is one wide strip, not a sprite. Cut the strip to
// its opaque pixels (or to the columns x0..x1), enlarge it and pad it to the render's aspect ratio,
// with its ground line near the bottom as in the game.
async function bgCard(file: string, name: string, scale: number, aspect: number, x0?: number, x1?: number) {
  const r = original.backgrounds[name] as { page: number; x: number; y: number; w: number; h: number },
    src = pages[r.page]!;
  let l = r.w,
    t = r.h,
    rt = -1,
    b = -1;
  for (let y = 0; y < r.h; y++)
    for (let x = x0 ?? 0; x < (x1 ?? r.w); x++)
      if (src.data[((r.y + y) * src.width + r.x + x) * 4 + 3]! > 8) {
        if (x < l) l = x;
        if (x > rt) rt = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
  const w = Math.round((rt - l + 1) * scale),
    h = Math.round((b - t + 1) * scale),
    gap = 40;
  const W = Math.max(w + 2 * gap, Math.ceil((h + 2 * gap) * aspect)),
    H = Math.max(h + 2 * gap, Math.ceil(W / aspect));
  const img = canvas(W, H, BG);
  blit(img, { page: r.page, x: r.x + l, y: r.y + t, w: rt - l + 1, h: b - t + 1 }, (W - w) / 2, H - gap - h, scale);
  await save(img, `${out}/inputs/${file}.png`);
  console.log(file, `${W}x${H}`);
}
await bgCard('obj-cypresses', 'bg_thujas', 2, 21 / 9);
await bgCard('obj-hedges', 'bg_bigbushes', 3, 21 / 9, 300, 925);
await bgCard('obj-trees', 'bg_trees', 1.5, 21 / 9);
