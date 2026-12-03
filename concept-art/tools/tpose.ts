// Draw the pose guide for a character sheet: the warrior as a plain stick
// diagram in a T-pose, seen from the front, three-quarter, side and back, in
// one row at one scale. The image models keep the hunch of the game pose when
// they are only told to straighten the figure; a diagram of the pose holds it.
// Limb lengths come from the reviewed rig pose of the stand frame.
//   bun concept-art/tools/tpose.ts     -> inputs/tpose-warrior.png, inputs/apose-warrior.png
import type { PNG } from 'pngjs';
import { canvas, out, root, save, type RGB } from './lib';

type P = [number, number];
const rig = await Bun.file(`${root}/src/rig/data/warrior.json`).json();
const J = rig.animations.s_skeleton_stand[0] as Record<string, P>;
const len = (...names: string[]) =>
  names.slice(1).reduce((sum, n, i) => {
    const a = J[names[i]!]!,
      b = J[n]!;
    return sum + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }, 0);

// Sprite pixels. The skull is the sprite's 39 px disc; its centre sits above
// and ahead of the chest, where the neck meets it.
const SKULL_R = 19.5;
const ROD = 2; // the sprite's strokes are 4 px wide
const ARM = len('chest', 'nearElbow', 'nearHand');
const SPINE = len('chest', 'spine', 'pelvis');
const LEG = len('pelvis', 'nearKnee', 'nearFoot');
const HEAD_UP = J.chest![1] - J.head![1];
const HEAD_FWD = J.head![0] - J.chest![0];
const FOOT_OUT = 7;
const EYE = { side: (29 * Math.PI) / 180, drop: (-7.5 * Math.PI) / 180, r: 4.1 };

const BG: RGB = [176, 186, 196];
const BLACK: RGB = [20, 20, 22];
const BONE: RGB = [240, 232, 208];
const SOCKET: RGB = [70, 50, 44];

/** A point of the figure: sideways (+ = his left), up from the ground, forward. */
type V = [side: number, up: number, fwd: number];

function figure(armDrop: number) {
  const hip = Math.sqrt(LEG * LEG - FOOT_OUT * FOOT_OUT);
  const chest: V = [0, hip + SPINE, 0];
  const hand = (s: number): V => [s * ARM * Math.cos(armDrop), chest[1] - ARM * Math.sin(armDrop), 0];
  return {
    rods: [
      [chest, [0, hip, 0]],
      [chest, hand(1)],
      [chest, hand(-1)],
      [
        [0, hip, 0],
        [FOOT_OUT, 0, 0],
      ],
      [
        [0, hip, 0],
        [-FOOT_OUT, 0, 0],
      ],
    ] as [V, V][],
    head: [0, chest[1] + HEAD_UP, HEAD_FWD] as V,
    height: chest[1] + HEAD_UP + SKULL_R,
  };
}

function disc(img: PNG, a: P, b: P, r: number, c: RGB, squashX = 1) {
  const x0 = Math.floor(Math.min(a[0], b[0]) - r - 1),
    x1 = Math.ceil(Math.max(a[0], b[0]) + r + 1);
  const y0 = Math.floor(Math.min(a[1], b[1]) - r - 1),
    y1 = Math.ceil(Math.max(a[1], b[1]) + r + 1);
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l2 = dx * dx + dy * dy;
  for (let y = Math.max(0, y0); y <= Math.min(img.height - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(img.width - 1, x1); x++) {
      const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
      const d = Math.hypot((x - a[0] - t * dx) / squashX, y - a[1] - t * dy);
      const cover = Math.max(0, Math.min(1, r - d + 0.5));
      if (!cover) continue;
      const i = (y * img.width + x) * 4;
      for (let k = 0; k < 3; k++)
        img.data[i + k] = Math.round(img.data[i + k]! * (1 - cover) + c[k]! * cover);
    }
}

/** One view of the figure, turned `yaw` from facing the camera toward facing right. */
function view(img: PNG, fig: ReturnType<typeof figure>, yaw: number, cx: number, ground: number, s: number) {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const px = ([side, up, fwd]: V): P => [cx + (side * cos + fwd * sin) * s, ground - up * s];
  const depth = ([side, , fwd]: V) => fwd * cos - side * sin;
  for (const [a, b] of fig.rods) disc(img, px(a), px(b), ROD * s, BLACK);
  const h = px(fig.head);
  disc(img, h, h, (SKULL_R + 0.6) * s, BLACK);
  disc(img, h, h, SKULL_R * s, BONE);
  for (const side of [-1, 1]) {
    const dir: V = [
      Math.cos(EYE.drop) * Math.sin(side * EYE.side),
      Math.sin(EYE.drop),
      Math.cos(EYE.drop) * Math.cos(side * EYE.side),
    ];
    const toward = depth(dir);
    if (toward < 0.15) continue;
    const e = px([
      fig.head[0] + dir[0] * SKULL_R,
      fig.head[1] + dir[1] * SKULL_R,
      fig.head[2] + dir[2] * SKULL_R,
    ]);
    disc(img, e, e, EYE.r * s, SOCKET, Math.max(0.3, toward));
  }
}

async function sheet(file: string, armDrop: number, yaws: number[], W = 2352, H = 1008) {
  const fig = figure(armDrop);
  // Half the width each view needs, in sprite px, then the scale that fits
  // the row with a gap of at least 70 px around every view.
  const reach = yaws.map(
    (y) => Math.max(Math.abs(Math.cos(y)) * ARM * Math.cos(armDrop), SKULL_R + HEAD_FWD) + ROD,
  );
  const wide = reach.reduce((a, b) => a + 2 * b, 0);
  const s = Math.min((H * 0.78) / fig.height, (W - 70 * (yaws.length + 1)) / wide);
  const half = reach.map((r) => r * s);
  const gap = (W - wide * s) / (yaws.length + 1);
  const img = canvas(W, H, BG);
  let x = gap;
  yaws.forEach((yaw, i) => {
    view(img, fig, yaw, x + half[i]!, H * 0.9, s);
    x += 2 * half[i]! + gap;
  });
  await save(img, `${out}/inputs/${file}.png`);
  console.log(`${file} ${W}x${H}, ${s.toFixed(2)} px per sprite px`);
}

const deg = (d: number) => (d * Math.PI) / 180;
await sheet('tpose-warrior', 0, [0, 45, 90, 180].map(deg));
await sheet('apose-warrior', deg(62), [0, 90, 180].map(deg));
