// Draw the pose guides for the sheep's character sheet: plain diagrams of the
// sheep standing square, of its head alone (jaw closed and open) and of its
// fleece alone, each as one row of views at one scale. The sheep is a
// quadruped, so its neutral pose is not a T-pose: it stands on four straight
// legs as in s_sheep_run frame 1, the frame the numbers below are measured
// from. The image models keep the pose of a diagram they are given to edit
// (see tpose.ts), so the sheet gets the sprite's proportions.
//   bun concept-art/tools/tpose-sheep.ts   -> inputs/pose-sheep.png, inputs/head-sheep.png,
//                                             inputs/fleece-sheep.png
// blender/models/sheep is built from the same tables (RIM, HEAD, NECK, MOUTH_FRONT and the legs'
// strokes). Where the model moved on from the guide, the comment at the number says so.
import { canvas, out, save, type RGB } from './lib';

/** A point of the sheep: forward, sideways (+ = the far side, away from the game camera), up from the ground. */
type V = [fwd: number, side: number, up: number];

// Sprite pixels of s_sheep_run frame 1, as forward = x - 75 (the sprite origin)
// and up = 148 - y (the hooves end 2 px above the origin row, y = 150).

// The fleece: the centre of its silhouette, and one ball per scallop of the
// outline (a circle fitted to the outer edge of the drawing between two
// creases), as [forward, up, radius] from the centre.
const FLEECE: V = [-13.4, 0, 41.45];
const RIM: [number, number, number][] = [
  [9.2, 16.2, 11.6],
  [-7.0, 18.0, 12.1],
  [-17.2, 7.1, 12.4],
  [-15.8, -10.1, 12.2],
  [-10.3, -17.7, 9.9],
  [1.5, -20.7, 7.1],
  [13.9, -14.0, 12.7],
  [17.0, 2.5, 13.3],
];
// The sprite does not show the fleece's depth. It is 47 px, four fifths of its
// height, as in the turnaround: a ring of six lobes and a cap of three on each
// side of the rim, around a core. The model spreads the side lobes a little wider (ring: 9 out,
// 13.5 from the axis, radius 10.5; cap: 15.5 out, 6.5 from the axis, radius 8).
const SIDE_RING = { out: 10, dist: 12.5, r: 11.5, n: 6 };
const SIDE_CAP = { out: 16, dist: 6, r: 7.5, n: 3 };
const CORE: V = [21, 17, 21];

// The head: a stack of level ellipses, [up, back edge, front edge, half width].
// The front edge is the sprite's; the back is hidden in the fleece. The width
// is three quarters of the height, as in the turnaround.
const HEAD: [number, number, number, number][] = [
  [25.0, 15.5, 20.5, 2.4],
  [25.5, 13.5, 23.0, 3.7],
  [26.5, 12.0, 24.0, 4.6],
  [28.0, 11.0, 24.6, 5.2],
  [29.0, 10.6, 25.0, 5.5],
  [33.0, 10.2, 25.0, 6.4],
  [34.5, 10.2, 24.0, 6.7],
  [36.5, 10.4, 23.4, 7.2],
  [38.5, 10.6, 23.0, 7.6],
  [40.0, 10.9, 22.0, 7.7],
  [41.5, 11.3, 21.0, 7.5],
  [42.5, 11.7, 20.2, 6.9],
  [43.5, 12.2, 18.6, 6.2],
  [44.5, 12.8, 17.3, 5.1],
  [45.5, 13.5, 16.2, 3.5],
  [46.0, 14.2, 15.4, 2.0],
];
// The jaw hinges at the rig's `neck`, at the back of the head; the mouth is the
// plane from there to the front of the muzzle, between `snout` and `jaw`.
const NECK: [number, number] = [15.5, 33.5];
const MOUTH_FRONT: [number, number] = [25, 29.5];
// s_sheep_jump frame 1 against frame 0: the skull turns up 25 degrees and the
// jaw drops 20.
const OPEN = { head: 25, jaw: -20 };
// The model's ears are 6.2 long.
const EAR = { fwd: 17.5, up: 40.5, len: 4.5, r: 1.5, droop: 20 };

// The legs: pivot, knee, hoof, [forward, up]. Each pair shares the rig's pivot
// (`hips`, `shoulders`); the near leg is the inner one. They stand 8 px to
// either side of the centre line here and 5.5 in the model, where each leg also
// hangs straight below a pivot of its own.
const LEG_OUT = 8;
const LEG_R = 1.75; // the strokes are 3 to 4 px wide
const LEGS: { side: -1 | 1; at: [number, number][] }[] = [
  { side: -1, at: [[-30.5, 27.5], [-26, 14.5], [-26, LEG_R]] },
  { side: 1, at: [[-30.5, 27.5], [-33.7, 14.5], [-33.7, LEG_R]] },
  { side: -1, at: [[5, 24.5], [3.4, 13.25], [3.4, LEG_R]] },
  { side: 1, at: [[5, 24.5], [11, 13.25], [11, LEG_R]] },
]; // prettier-ignore

const BG: RGB = [176, 186, 196];
const WOOL: RGB = [240, 234, 218];
const BLACK: RGB = [30, 30, 34];
const MOUTH: RGB = [200, 48, 54];
const TONGUE: RGB = [240, 140, 156];

const deg = (d: number) => (d * Math.PI) / 180;

/** A ball to draw. `lit` shades it by its own surface, so overlapping balls read as lobes. */
interface Ball {
  p: V;
  r: number;
  c: RGB;
  lit?: boolean;
}

function fleeceBalls(): Ball[] {
  const [cx, , cz] = FLEECE;
  const balls: Ball[] = RIM.map(([x, z, r]) => ({ p: [cx + x, 0, cz + z], r, c: WOOL, lit: true }));
  for (const side of [-1, 1]) {
    for (const ring of [SIDE_RING, SIDE_CAP])
      for (let k = 0; k < ring.n; k++) {
        // The two sides are turned against each other, so they are not mirror images.
        const a = deg((360 / ring.n) * k + (side < 0 ? 5 : 35));
        balls.push({
          p: [cx + ring.dist * Math.cos(a), side * ring.out, cz + ring.dist * Math.sin(a)],
          r: ring.r,
          c: WOOL,
          lit: true,
        });
      }
  }
  // The core, as a stack of balls from one side to the other.
  for (let y = -CORE[1] + 13; y <= CORE[1] - 13; y += 2)
    balls.push({ p: [cx, y, cz], r: 15, c: WOOL, lit: true });
  return balls;
}

function rod(a: V, b: V, r: number, c: RGB, step: number): Ball[] {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step);
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = n ? k / n : 0;
    return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] as V, r, c };
  });
}

// The guide draws each leg as one upright rod from the hoof into the fleece. The
// upper leg slants from its knee to the pivot inside the fleece, where the
// sprite hides it.
function legBalls(step: number): Ball[] {
  return LEGS.flatMap(({ side, at }) => {
    const [pivot, knee, hoof] = at;
    return rod(
      [knee![0], side * LEG_OUT, pivot![1]],
      [hoof![0], side * LEG_OUT, hoof![1]],
      LEG_R,
      BLACK,
      step,
    );
  });
}

/** Back edge, front edge and half width of the head at a height, straight between the rows of the table. */
function headRowRaw(up: number): [number, number, number] {
  const i = Math.max(
    1,
    HEAD.findIndex((r) => r[0] >= up),
  );
  const [u0, b0, f0, w0] = HEAD[i - 1]!,
    [u1, b1, f1, w1] = HEAD[i]!;
  const t = Math.max(0, Math.min(1, (up - u0) / (u1 - u0)));
  return [b0 + (b1 - b0) * t, f0 + (f1 - f0) * t, w0 + (w1 - w0) * t];
}
/** The same, averaged over 2.4 px of height: the table follows the sprite's pixel steps, the head is smooth. */
function headRow(up: number): [number, number, number] {
  const sum = [0, 0, 0];
  const taps = [-1.2, -0.6, 0, 0.6, 1.2];
  for (const d of taps) headRowRaw(up + d).forEach((v, k) => (sum[k]! += v / taps.length));
  return sum as [number, number, number];
}
const HEAD_BOTTOM = HEAD[0]![0],
  HEAD_TOP = HEAD.at(-1)![0];

/**
 * The head as dots on its surface, in two parts that turn about the neck: the
 * skull by `head` degrees (nose up) and the jaw by `jaw`. When they differ, the
 * two cut faces are drawn red and the tongue lies on the jaw.
 */
function headBalls(step: number, dot: number, head = 0, jaw = 0): Ball[] {
  const phi = Math.atan2(NECK[1] - MOUTH_FRONT[1], MOUTH_FRONT[0] - NECK[0]);
  const along: [number, number] = [Math.cos(phi), -Math.sin(phi)],
    normal: [number, number] = [Math.sin(phi), Math.cos(phi)];
  const turn = ([x, y, z]: V, a: number): V => {
    const dx = x - NECK[0],
      dz = z - NECK[1];
    return [NECK[0] + dx * Math.cos(a) - dz * Math.sin(a), y, NECK[1] + dx * Math.sin(a) + dz * Math.cos(a)];
  };
  const upper = (p: V) => turn(p, deg(head)),
    lower = (p: V) => turn(p, deg(jaw));
  const balls: Ball[] = [];
  const ring = (up: number, scale: number) => {
    const [b, f, w] = headRow(up);
    const rx = ((f - b) / 2) * scale,
      ry = w * scale;
    const n = Math.max(8, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / step));
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      const p: V = [(b + f) / 2 + rx * Math.cos(a), ry * Math.sin(a), up];
      const above = (p[0] - NECK[0]) * normal[0] + (p[2] - NECK[1]) * normal[1] > 0;
      balls.push({ p: above ? upper(p) : lower(p), r: dot, c: BLACK });
    }
  };
  for (let up = HEAD_BOTTOM; up <= HEAD_TOP; up += step) ring(up, 1);
  for (let f = 0; f < 1; f += 0.05) {
    ring(HEAD_BOTTOM, f);
    ring(HEAD_TOP, f);
  }
  // The ears stand out sideways from the top of the head and belong to the skull.
  for (const side of [-1, 1]) {
    const w = headRow(EAR.up)[2] - 1;
    const tip: V = [EAR.fwd, side * (w + EAR.len), EAR.up - EAR.len * Math.sin(deg(EAR.droop))];
    const ear = rod([EAR.fwd, side * w, EAR.up], tip, EAR.r, BLACK, step);
    ear.forEach((b, k) => balls.push({ ...b, p: upper(b.p), r: EAR.r * (1.15 - (0.5 * k) / ear.length) }));
  }
  if (head === jaw) return balls;
  // The cut faces: every point of the mouth plane that is inside the head.
  for (let s = -8; s <= 12; s += step)
    for (let y = -9; y <= 9; y += step) {
      const p: V = [NECK[0] + along[0] * s, y, NECK[1] + along[1] * s];
      if (p[2] < HEAD_BOTTOM || p[2] > HEAD_TOP) continue;
      const [b, f, w] = headRow(p[2]);
      const d = Math.hypot((p[0] - (b + f) / 2) / ((f - b) / 2), y / w);
      if (d > 1) continue;
      const c = d > 0.86 ? BLACK : MOUTH;
      balls.push({ p: upper(p), r: dot, c }, { p: lower(p), r: dot, c });
    }
  for (let a = 0; a < Math.PI * 2; a += 0.03)
    for (let b = 0; b <= Math.PI / 2; b += 0.05) {
      const s = 5.2 + 3.2 * Math.cos(a) * Math.cos(b),
        n = 1.1 * Math.sin(b);
      balls.push({
        p: lower([
          NECK[0] + along[0] * s + normal[0] * n,
          2.7 * Math.sin(a) * Math.cos(b),
          NECK[1] + along[1] * s + normal[1] * n,
        ]),
        r: dot,
        c: TONGUE,
      });
    }
  return balls;
}

/** A camera turned `yaw` degrees about the upright axis: 0 is the game view, 90 looks at the face. */
interface Cam {
  right: V;
  up: V;
  toward: V;
  /** Stand the view on the ground line, or centre it at this height above it. */
  ground: boolean;
}
const yawCam = (yaw: number): Cam => ({
  right: [Math.cos(deg(yaw)), Math.sin(deg(yaw)), 0],
  up: [0, 0, 1],
  toward: [Math.sin(deg(yaw)), -Math.cos(deg(yaw)), 0],
  ground: true,
});
const ABOVE: Cam = { right: [1, 0, 0], up: [0, 1, 0], toward: [0, 0, 1], ground: false };
const BELOW: Cam = { right: [1, 0, 0], up: [0, -1, 0], toward: [0, 0, -1], ground: false };
const dot3 = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** One row of views. `make` returns a view's balls for the scale it is drawn at. */
async function sheet(
  file: string,
  views: { cam: Cam; make: (dotStep: number, dotR: number) => Ball[] }[],
  grounded: boolean,
  W = 2352,
  H = 1008,
) {
  // Measure with a coarse build, then draw at the scale that fits the row.
  const boxes = views.map(({ cam, make }) => {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const b of make(0.5, 0.2)) {
      const x = dot3(b.p, cam.right),
        y = dot3(b.p, cam.up);
      x0 = Math.min(x0, x - b.r);
      x1 = Math.max(x1, x + b.r);
      y0 = Math.min(y0, y - b.r);
      y1 = Math.max(y1, y + b.r);
    }
    return { x0, x1, y0, y1 };
  });
  const wide = boxes.reduce((a, b) => a + b.x1 - b.x0, 0);
  const tall = Math.max(...boxes.map((b, i) => (grounded && views[i]!.cam.ground ? b.y1 : b.y1 - b.y0)));
  const s = Math.min((H * 0.7) / tall, (W - 90 * (views.length + 1)) / wide);
  const gap = (W - wide * s) / (views.length + 1);
  const img = canvas(W, H, BG);
  const zbuf = new Float32Array(W * H).fill(-Infinity);
  const groundY = H * 0.86,
    midY = grounded ? groundY - (tall * s) / 2 : H / 2;
  const light: V = [-0.42, 0.56, 0.71];
  let x = gap;
  views.forEach(({ cam, make }, i) => {
    const box = boxes[i]!;
    const stands = grounded && cam.ground;
    for (const b of make(0.7 / s, 1.4 / s)) {
      const px = x + (dot3(b.p, cam.right) - box.x0) * s,
        py = stands
          ? groundY - dot3(b.p, cam.up) * s
          : midY - (dot3(b.p, cam.up) - (box.y0 + box.y1) / 2) * s,
        depth = dot3(b.p, cam.toward),
        R = b.r * s;
      for (let yy = Math.max(0, Math.floor(py - R)); yy <= Math.min(H - 1, py + R); yy++)
        for (let xx = Math.max(0, Math.floor(px - R)); xx <= Math.min(W - 1, px + R); xx++) {
          const dx = xx - px,
            dy = yy - py,
            d2 = dx * dx + dy * dy;
          if (d2 > R * R) continue;
          const nz = Math.sqrt(R * R - d2);
          const z = depth + nz / s;
          if (z <= zbuf[yy * W + xx]!) continue;
          zbuf[yy * W + xx] = z;
          const shade = b.lit
            ? 0.66 + 0.34 * Math.max(0, (dx * light[0] - dy * light[1] + nz * light[2]) / R)
            : 1;
          const k = (yy * W + xx) * 4;
          for (let ch = 0; ch < 3; ch++) img.data[k + ch] = Math.round(b.c[ch]! * shade);
        }
    }
    x += (box.x1 - box.x0) * s + gap;
  });
  await save(img, `${out}/inputs/${file}.png`);
  console.log(`${file} ${W}x${H}, ${s.toFixed(2)} px per sprite px`);
}

const whole = (step: number, dot: number) => [...fleeceBalls(), ...legBalls(step), ...headBalls(step, dot)];
const head = (open: boolean) => (step: number, dot: number) =>
  headBalls(step, dot, open ? OPEN.head : 0, open ? OPEN.jaw : 0);

// The whole sheep: side (the game view), front, three-quarter, back, from above.
await sheet(
  'pose-sheep',
  [yawCam(0), yawCam(90), yawCam(45), yawCam(-90), ABOVE].map((cam) => ({ cam, make: whole })),
  true,
);
// The head alone: front, side, from below, then the jaw open from the side and three-quarter.
await sheet(
  'head-sheep',
  [
    { cam: yawCam(90), make: head(false) },
    { cam: yawCam(0), make: head(false) },
    { cam: BELOW, make: head(false) },
    { cam: yawCam(0), make: head(true) },
    { cam: yawCam(45), make: head(true) },
  ],
  false,
);
// The fleece alone: side, front, back, from above, from below.
await sheet(
  'fleece-sheep',
  [yawCam(0), yawCam(90), yawCam(-90), ABOVE, BELOW].map((cam) => ({ cam, make: fleeceBalls })),
  false,
);
