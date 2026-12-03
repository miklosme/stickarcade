// Draw the pose guides for the stickman's character sheet, as tpose.ts does for
// the warrior and the bean: the figure as a plain diagram, in one row at one
// scale. The image models keep a pose only when they are given a drawing of it.
//   bun concept-art/tools/tpose-stickman.ts
//     -> inputs/tpose-stickman.png   T-pose: front, three-quarter, side, back
//     -> inputs/stance-stickman.png  the rig's stand frame: game view, three-quarter, front
//
// Limb lengths come from the reviewed rig pose of the stand frame, the stroke
// width and the head ring from the stand sprite's pixel rows.
// blender/models/stickman is built from the same lengths, stroke width and
// ring; its face ball is 16 px, behind a rounded rim.
import type { PNG } from 'pngjs';
import { canvas, out, root, save, type RGB } from './lib';

type P = [number, number];
/** A point of the figure: sideways (+ = his left, the far side), up from the ground, forward. */
type V = [side: number, up: number, fwd: number];

const J = (await Bun.file(`${root}/src/rig/data/stickman.json`).json()).animations
  .s_stickman_stand[0] as Record<string, P>;
const len = (a: string, b: string) => Math.hypot(J[b]![0] - J[a]![0], J[b]![1] - J[a]![1]);

// Sprite pixels.
const ROD = 2; // the strokes are 4 px wide
const ARM = len('chest', 'nearElbow') + len('nearElbow', 'nearHand'); // the far arm is foreshortened
const SPINE = len('chest', 'spine') + len('spine', 'pelvis');
const LEG = len('pelvis', 'nearKnee') + len('nearKnee', 'nearFoot');
const NECK = len('chest', 'neck') + len('neck', 'head'); // chest to the centre of the head
const FOOT_OUT = 7; // the stand frame's feet are 7 px either side of the origin
const FOOT_TIP = 1; // the strokes run 3 px past the foot joints, to the ground
// The head is the sprite's ring, 39 px wide and 37 tall with a 4 px stroke,
// read as a pale ball in a black shell that is open at the front.
const HEAD = {
  r: 18.75, // outside of the shell
  open: 14.75, // radius of the opening: the ring is 4 px wide from the front
  ball: 17,
  eyeSide: (35 * Math.PI) / 180, // each eye, from straight ahead
  eyeDrop: (-9 * Math.PI) / 180,
  lidHalf: (17 * Math.PI) / 180, // the lid line is about 9 px long
  lidThick: (3.4 * Math.PI) / 180, // and 2 px thick
  pupil: (8 * Math.PI) / 180,
};
const CUT = Math.sqrt(HEAD.r ** 2 - HEAD.open ** 2); // the shell ends this far ahead of the centre

const BG: RGB = [176, 186, 196];
const BLACK: RGB = [20, 20, 22];
const FACE: RGB = [234, 230, 220];

interface Figure {
  rods: [V, V][];
  head: V;
  /** How far the head is turned from straight ahead toward his right, the game camera's side. */
  headTurn: number;
  /** How far the eyes are turned back toward straight ahead inside the shell. */
  look: number;
  height: number;
  /** Half the width the figure needs, seen from the front and from the side. */
  halfFront: number;
  halfSide: number;
}

function tpose(): Figure {
  const leg = LEG + FOOT_TIP;
  const hip = ROD + Math.sqrt(leg * leg - FOOT_OUT * FOOT_OUT);
  const chest: V = [0, hip + SPINE, 0];
  const head: V = [0, chest[1] + NECK, 0];
  const pelvis: V = [0, hip, 0];
  return {
    rods: [
      [chest, pelvis],
      [chest, head],
      [chest, [ARM, chest[1], 0]],
      [chest, [-ARM, chest[1], 0]],
      [pelvis, [FOOT_OUT, ROD, 0]],
      [pelvis, [-FOOT_OUT, ROD, 0]],
    ],
    head,
    headTurn: 0,
    look: 0,
    height: head[1] + HEAD.r,
    halfFront: ARM + ROD,
    halfSide: HEAD.r,
  };
}

// The stand frame, as the game shows it. The rig gives each joint's place in
// the picture; how far it sits toward or away from the camera is taken from
// the approved turnaround's front view (the bent arm's elbow level with the
// edge of the head, the feet apart).
function stance(): Figure {
  const at = (id: string, side: number): V => [side, 200 - J[id]![1], J[id]![0] - 100];
  const chest = at('chest', 0),
    pelvis = at('pelvis', 0),
    head = at('head', 0);
  const tip = (knee: V, foot: V): V => {
    const d = Math.hypot(foot[0] - knee[0], foot[1] - knee[1], foot[2] - knee[2]);
    return foot.map((v, i) => v + ((v - knee[i]!) / d) * FOOT_TIP) as V;
  };
  const nearKnee = at('nearKnee', -3),
    farKnee = at('farKnee', 3);
  const nearElbow = at('nearElbow', -20),
    farElbow = at('farElbow', 12);
  return {
    rods: [
      [chest, at('spine', 0)],
      [at('spine', 0), pelvis],
      [chest, head],
      [chest, nearElbow],
      [nearElbow, at('nearHand', -4)],
      [chest, farElbow],
      [farElbow, at('farHand', 15)],
      [pelvis, nearKnee],
      [nearKnee, tip(nearKnee, at('nearFoot', -6))],
      [pelvis, farKnee],
      [farKnee, tip(farKnee, at('farFoot', 6))],
    ],
    head,
    headTurn: (82 * Math.PI) / 180,
    look: (8 * Math.PI) / 180,
    height: head[1] + HEAD.r,
    halfFront: 24,
    halfSide: 30,
  };
}

function disc(img: PNG, a: P, b: P, r: number, c: RGB) {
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
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
      const cover = Math.max(0, Math.min(1, r - d + 0.5));
      if (!cover) continue;
      const i = (y * img.width + x) * 4;
      for (let k = 0; k < 3; k++)
        img.data[i + k] = Math.round(img.data[i + k]! * (1 - cover) + c[k]! * cover);
    }
}

/** What a point inside the head's bounding ball is: shell, face, eye, or nothing. */
function headAt(side: number, up: number, fwd: number, look: number): RGB | undefined {
  const d = Math.hypot(side, up, fwd);
  if (d <= HEAD.ball) {
    const az = Math.atan2(side, fwd) + look, // the eyes are turned inside the shell
      el = Math.asin(up / Math.max(d, 1e-6));
    for (const s of [-1, 1]) {
      const da = az - s * HEAD.eyeSide,
        de = el - HEAD.eyeDrop;
      if (Math.abs(da) <= HEAD.lidHalf && Math.abs(de) <= HEAD.lidThick) return BLACK;
      if (de < 0 && Math.hypot(da, de + HEAD.lidThick) <= HEAD.pupil) return BLACK;
    }
    return FACE;
  }
  if (d > HEAD.r || fwd > CUT) return undefined;
  // The opening is a round hole of the ring's inner radius, down to the ball.
  if (fwd > 0 && Math.hypot(side, up) < HEAD.open) return undefined;
  return BLACK;
}

/** One view of the figure, turned `yaw` from facing the camera toward facing right. */
function view(img: PNG, fig: Figure, yaw: number, cx: number, ground: number, s: number) {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const px = ([side, up, fwd]: V): P => [cx + (side * cos + fwd * sin) * s, ground - up * s];
  for (const [a, b] of fig.rods) disc(img, px(a), px(b), ROD * s, BLACK);
  // The head, marched along each pixel's line of sight from the camera inward.
  const turn = yaw - fig.headTurn,
    hc = Math.cos(turn),
    hs = Math.sin(turn);
  const [hx, hy] = px(fig.head);
  const R = HEAD.r * s;
  for (let y = Math.floor(hy - R); y <= hy + R; y++)
    for (let x = Math.floor(hx - R); x <= hx + R; x++) {
      const a = (x - hx) / s,
        b = (hy - y) / s;
      const reach = HEAD.r * HEAD.r - a * a - b * b;
      if (reach < 0) continue;
      for (let d = Math.sqrt(reach); d >= -HEAD.r; d -= 0.08) {
        const c = headAt(a * hc - d * hs, b, a * hs + d * hc, fig.look);
        if (!c) continue;
        const i = (y * img.width + x) * 4;
        for (let k = 0; k < 3; k++) img.data[i + k] = c[k]!;
        break;
      }
    }
}

async function sheet(file: string, fig: Figure, yaws: number[], W = 2352, H = 1008) {
  const reach = yaws.map(
    (y) => Math.max(Math.abs(Math.cos(y)) * fig.halfFront, Math.abs(Math.sin(y)) * fig.halfSide, HEAD.r) + 2,
  );
  const wide = reach.reduce((a, b) => a + 2 * b, 0);
  const s = Math.min((H * 0.8) / fig.height, (W - 70 * (yaws.length + 1)) / wide);
  const gap = (W - wide * s) / (yaws.length + 1);
  const img = canvas(W, H, BG);
  let x = gap;
  yaws.forEach((yaw, i) => {
    view(img, fig, yaw, x + reach[i]! * s, H * 0.92, s);
    x += 2 * reach[i]! * s + gap;
  });
  await save(img, `${out}/inputs/${file}.png`);
  console.log(`${file} ${W}x${H}, ${s.toFixed(2)} px per sprite px, figure ${fig.height.toFixed(1)} tall`);
}

const deg = (d: number) => (d * Math.PI) / 180;
console.log(
  `arm ${ARM.toFixed(1)}, spine ${SPINE.toFixed(1)}, leg ${LEG.toFixed(1)}, chest to head ${NECK.toFixed(1)}`,
);
await sheet('tpose-stickman', tpose(), [0, 45, 90, 180].map(deg));
await sheet('stance-stickman', stance(), [90, 45, 0].map(deg));
