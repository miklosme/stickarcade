// Draw the pose guide for a character sheet: the character as a plain diagram
// in a T-pose, seen from the front, three-quarter, side and back, in one row at
// one scale. The image models keep the game pose of their reference renders
// when they are only told to straighten the figure; a diagram of the pose
// holds it. Limb lengths come from the reviewed rig pose of the stand frame.
//   bun concept-art/tools/tpose.ts          -> inputs/tpose-warrior.png, inputs/apose-warrior.png
//   bun concept-art/tools/tpose.ts bean     -> inputs/tpose-bean.png, inputs/bite-bean.png
import type { PNG } from 'pngjs';
import { canvas, out, root, save, type RGB } from './lib';

type P = [number, number];
const who = process.argv[2] ?? 'warrior';
const stand = async (id: string, sprite: string) =>
  (await Bun.file(`${root}/src/rig/data/${id}.json`).json()).animations[sprite][0] as Record<string, P>;
const J = await stand('warrior', 's_skeleton_stand');
const lengthIn =
  (joints: Record<string, P>) =>
  (...names: string[]) =>
    names.slice(1).reduce((sum, n, i) => {
      const a = joints[names[i]!]!,
        b = joints[n]!;
      return sum + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }, 0);
const len = lengthIn(J);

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

// The bean: a filled body with thin limbs. Its outline is the stand sprite's,
// row by row: [height above the ground, back edge, front edge], in sprite px
// from the sprite origin (x = 50), with the rows the limbs cross filled in.
// The cross-section is round, so the front view is as wide as the side view.
// The stand sprite draws the bean turned toward the camera, an arm and a leg
// on each side of the body, so its limbs are measured from where they leave
// the outline. blender/models/bean is built from the same numbers.
const BEAN_OUTLINE: [up: number, back: number, front: number][] = [
  [7, 1, 3],
  [7.5, -3, 7],
  [8.5, -6.5, 9.5],
  [9.5, -8.3, 10.5],
  [10.5, -9, 11],
  [12.5, -10, 11.3],
  [13.5, -11, 11.5],
  [15.5, -11.3, 12],
  [17.5, -12, 12],
  [20, -12, 11],
  [23.5, -12.2, 10],
  [26.5, -13, 10],
  [29, -12.3, 10],
  [31, -12, 11],
  [33.5, -12, 11],
  [36.5, -11, 11],
  [37.5, -10, 11],
  [38.5, -9, 11],
  [39.5, -8.2, 10.8],
  [40.5, -7.6, 10],
  [41.5, -6.6, 9],
  [42.5, -5, 7.3],
  [43.5, -3.2, 6],
  [44.5, -2, 5],
  [45.5, -1, 3],
  [46, 0.5, 1.5],
];
const BEAN = {
  rod: 1.5, // the sprite's limb strokes are 3 px wide
  shoulderUp: 32,
  hipUp: 8.5,
  hipOut: 8,
  eyeUp: 34,
  eyeOut: 4.7,
  eyeR: 1.3,
  handR: 2.3,
  foot: 4.5,
};

/** Back and front edge of the bean's body at a height, or nothing outside it. */
function beanEdges(up: number): [number, number] | undefined {
  const o = BEAN_OUTLINE;
  if (up < o[0]![0] || up > o.at(-1)![0]) return undefined;
  const i = Math.max(
    1,
    o.findIndex((r) => r[0] >= up),
  );
  const [u0, b0, f0] = o[i - 1]!,
    [u1, b1, f1] = o[i]!;
  const t = (up - u0) / (u1 - u0 || 1);
  return [b0 + (b1 - b0) * t, f0 + (f1 - f0) * t];
}

async function beanSheet(file: string, yaws: number[], W = 2352, H = 1008) {
  const B = await stand('bean', 's_bean_stand');
  const l = lengthIn(B);
  const ARM = l('nearShoulder', 'nearElbow', 'nearHand');
  const half = (up: number) => {
    const e = beanEdges(up)!;
    return (e[1] - e[0]) / 2;
  };
  const shoulder = half(BEAN.shoulderUp);
  const height = BEAN_OUTLINE.at(-1)![0];
  const reach = yaws.map((y) => Math.max(Math.abs(Math.cos(y)) * (shoulder + ARM + BEAN.handR), 13) + 1);
  const wide = reach.reduce((a, b) => a + 2 * b, 0);
  const s = Math.min((H * 0.72) / height, (W - 90 * (yaws.length + 1)) / wide);
  const gap = (W - wide * s) / (yaws.length + 1);
  const img = canvas(W, H, BG);
  const ground = H * 0.88;
  const BODY: RGB = [52, 52, 58];
  const EYE: RGB = [205, 208, 214];
  let x = gap;
  yaws.forEach((yaw, i) => {
    const cx = x + reach[i]! * s;
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    const px = ([side, up, fwd]: V): P => [cx + (side * cos + fwd * sin) * s, ground - up * s];
    const depth = ([side, , fwd]: V) => fwd * cos - side * sin;
    const limbs = [-1, 1].flatMap((side) => {
      const sh: V = [side * shoulder, BEAN.shoulderUp, 0],
        hand: V = [side * (shoulder + ARM), BEAN.shoulderUp, 0];
      const hip: V = [side * BEAN.hipOut, BEAN.hipUp, 0.5],
        ankle: V = [side * BEAN.hipOut, BEAN.rod, 0.5],
        toe: V = [side * BEAN.hipOut, BEAN.rod, 0.5 + BEAN.foot];
      return [
        { toward: depth(sh), rods: [[sh, hand]] as [V, V][], hand },
        {
          toward: depth(hip),
          rods: [
            [hip, ankle],
            [ankle, toe],
          ] as [V, V][],
          hand: undefined,
        },
      ];
    });
    const drawLimb = (limb: (typeof limbs)[number]) => {
      for (const [a, b] of limb.rods) disc(img, px(a), px(b), BEAN.rod * s, BLACK);
      if (limb.hand) disc(img, px(limb.hand), px(limb.hand), BEAN.handR * s, BLACK);
    };
    limbs.filter((limb) => limb.toward < -0.01).forEach(drawLimb);
    // The body, one pixel row at a time: its axis shifts with the view, its
    // half-width does not (round cross-section).
    for (let y = Math.floor(ground - height * s); y <= ground; y++) {
      const e = beanEdges((ground - y) / s);
      if (!e) continue;
      const mid = cx + ((e[0] + e[1]) / 2) * sin * s,
        w = ((e[1] - e[0]) / 2) * s;
      for (let xx = Math.floor(mid - w); xx <= Math.ceil(mid + w); xx++) {
        const cover = Math.max(0, Math.min(1, w - Math.abs(xx - mid) + 0.5));
        const k = (y * img.width + xx) * 4;
        for (let c = 0; c < 3; c++)
          img.data[k + c] = Math.round(img.data[k + c]! * (1 - cover) + BODY[c]! * cover);
      }
    }
    limbs.filter((limb) => limb.toward >= -0.01).forEach(drawLimb);
    // The eyes sit on the front of the body.
    for (const side of [-1, 1]) {
      const e = beanEdges(BEAN.eyeUp)!;
      const r = (e[1] - e[0]) / 2,
        c = (e[0] + e[1]) / 2;
      const a = Math.asin(BEAN.eyeOut / r);
      const dir: V = [Math.sin(side * a), 0, Math.cos(a)];
      const toward = depth(dir);
      if (toward < 0.15) continue;
      const p = px([dir[0] * r, BEAN.eyeUp, c + dir[2] * r]);
      disc(img, p, p, BEAN.eyeR * s, EYE, Math.max(0.3, toward));
    }
    x += 2 * reach[i]! * s + gap;
  });
  await save(img, `${out}/inputs/${file}.png`);
  console.log(`${file} ${W}x${H}, ${s.toFixed(2)} px per sprite px, arm ${ARM.toFixed(1)}`);
}

// The bean's bite, as a pose guide: the pose of s_bean_bite frame 5 on the
// T-pose figure. The rig has the upper lip 37 degrees above the horizontal and
// the lower lip 19 below it, so the whole bean leans 18 degrees forward over
// its feet and the top half opens 55 degrees about the mouth corner. Drawn as
// depth-tested dots, because the open mouth must hide and show the right parts
// in every view.
const BITE = { mouthUp: 25.5, lean: deg(18), open: deg(55), lip: 0.86, hollowLower: 8.5, hollowUpper: 11.5 };

async function beanBiteSheet(file: string, yaws: number[], W = 2352, H = 1008) {
  const B = await stand('bean', 's_bean_stand');
  const ARM = lengthIn(B)('nearShoulder', 'nearElbow', 'nearHand');
  const height = BEAN_OUTLINE.at(-1)![0];
  const edges = (up: number) => beanEdges(Math.min(height, Math.max(BEAN_OUTLINE[0]![0], up)))!;
  const shoulder = (edges(BEAN.shoulderUp)[1] - edges(BEAN.shoulderUp)[0]) / 2;
  const reach = yaws.map(
    (y) =>
      Math.max(Math.abs(Math.cos(y)) * (shoulder + ARM + BEAN.handR), 13 + 12 * Math.abs(Math.sin(y))) + 1,
  );
  const wide = reach.reduce((a, b) => a + 2 * b, 0);
  const s = Math.min((H * 0.72) / height, (W - 90 * (yaws.length + 1)) / wide);
  const gap = (W - wide * s) / (yaws.length + 1);
  const img = canvas(W, H, BG);
  const zbuf = new Float32Array(W * H).fill(-Infinity);
  const ground = H * 0.88;
  /** Turn a point in the fore-and-aft plane about a pivot; a positive angle leans it forward. */
  const turn = ([side, up, fwd]: V, pivotUp: number, a: number): V => {
    const u = up - pivotUp;
    return [side, pivotUp - fwd * Math.sin(a) + u * Math.cos(a), fwd * Math.cos(a) + u * Math.sin(a)];
  };
  const lean = (p: V) => turn(p, BEAN.rod, BITE.lean);
  const upper = (p: V) => lean(turn(p, BITE.mouthUp, -BITE.open));
  const BODY: RGB = [52, 52, 58],
    MOUTH: RGB = [200, 48, 54],
    TONGUE: RGB = [240, 140, 156],
    EYE: RGB = [205, 208, 214];
  let x = gap;
  yaws.forEach((yaw, i) => {
    const cx = x + reach[i]! * s;
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    /** A depth-tested ball: the nearest surface wins each pixel. */
    const ball = (p: V, r: number, c: RGB) => {
      const px = cx + (p[0] * cos + p[2] * sin) * s,
        py = ground - p[1] * s,
        depth = p[2] * cos - p[0] * sin,
        R = r * s;
      for (let yy = Math.floor(py - R); yy <= py + R; yy++)
        for (let xx = Math.floor(px - R); xx <= px + R; xx++) {
          const d2 = (xx - px) ** 2 + (yy - py) ** 2;
          if (d2 > R * R || xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const z = depth + Math.sqrt(R * R - d2) / s;
          if (z <= zbuf[yy * W + xx]!) continue;
          zbuf[yy * W + xx] = z;
          const k = (yy * W + xx) * 4;
          for (let ch = 0; ch < 3; ch++) img.data[k + ch] = c[ch]!;
        }
    };
    const rod = (a: V, b: V, r: number, c: RGB) => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * s);
      for (let k = 0; k <= n; k++) {
        const t = n ? k / n : 0;
        ball([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], r, c);
      }
    };
    // The two shells and their hollows, as rings of dots.
    const ring = (up: number, scale: number, lift: number, move: (p: V) => V, c: RGB) => {
      const e = edges(up),
        mid = (e[0] + e[1]) / 2,
        r = ((e[1] - e[0]) / 2) * scale;
      const n = Math.max(8, Math.ceil(2 * Math.PI * r * s * 0.8));
      for (let k = 0; k < n; k++) {
        const a = (2 * Math.PI * k) / n;
        ball(move([r * Math.sin(a), up + lift, mid + r * Math.cos(a)]), 0.16, c);
      }
    };
    const step = 0.7 / s;
    for (let up = BEAN_OUTLINE[0]![0]; up <= height; up += step) {
      const isUpper = up > BITE.mouthUp;
      ring(up, 1, 0, isUpper ? upper : lean, BODY);
      if (up < BEAN_OUTLINE[0]![0] + 0.6 || up > height - 0.6)
        for (let f = 0; f < 1; f += 0.04) ring(up, f, 0, isUpper ? upper : lean, BODY);
    }
    for (const [sign, D, move] of [
      [-1, BITE.hollowLower, lean],
      [1, BITE.hollowUpper, upper],
    ] as const)
      for (let rho = 1; rho > 0; rho -= step / 11) {
        const d = rho >= BITE.lip ? 0 : D * Math.sqrt(1 - (rho / BITE.lip) ** 2);
        const shade = 1 - 0.45 * (d / D);
        ring(
          BITE.mouthUp,
          rho,
          sign * d,
          move,
          rho >= BITE.lip ? BODY : (MOUTH.map((v) => Math.round(v * shade)) as unknown as RGB),
        );
      }
    // The tongue lies in the lower hollow.
    for (let a = 0; a < Math.PI * 2; a += 0.02)
      for (let b = 0; b <= Math.PI / 2; b += 0.03)
        ball(
          lean([
            4.7 * Math.sin(a) * Math.cos(b),
            BITE.mouthUp - 6.9 + 2.5 * Math.sin(b),
            2.6 + 6.2 * Math.cos(a) * Math.cos(b),
          ]),
          0.16,
          TONGUE,
        );
    for (const side of [-1, 1]) {
      const e = edges(BEAN.eyeUp),
        r = (e[1] - e[0]) / 2,
        a = Math.asin(BEAN.eyeOut / r);
      ball(
        upper([side * BEAN.eyeOut, BEAN.eyeUp, (e[0] + e[1]) / 2 + r * Math.cos(a) - 0.4]),
        BEAN.eyeR,
        EYE,
      );
      const sh: V = [side * (shoulder - 0.6), BEAN.shoulderUp, 0],
        hand: V = [side * (shoulder + ARM), BEAN.shoulderUp, 0];
      rod(upper(sh), upper(hand), BEAN.rod, BLACK);
      ball(upper(hand), BEAN.handR, BLACK);
      const hip: V = [side * BEAN.hipOut, BEAN.hipUp, 0.5],
        ankle: V = [side * BEAN.hipOut, BEAN.rod, 0.5];
      rod(lean(hip), ankle, BEAN.rod, BLACK);
      rod(ankle, [ankle[0], ankle[1], ankle[2] + BEAN.foot], BEAN.rod, BLACK);
    }
    x += 2 * reach[i]! * s + gap;
  });
  await save(img, `${out}/inputs/${file}.png`);
  console.log(`${file} ${W}x${H}, ${s.toFixed(2)} px per sprite px`);
}

if (who === 'bean') {
  await beanSheet('tpose-bean', [0, 45, 90, 180].map(deg));
  await beanBiteSheet('bite-bean', [0, 45, 90, 180].map(deg));
} else {
  await sheet('tpose-warrior', 0, [0, 45, 90, 180].map(deg));
  await sheet('apose-warrior', deg(62), [0, 90, 180].map(deg));
}
