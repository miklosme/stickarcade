// Draw the pose guides for the octopus's character sheet. The octopus has no
// arms or legs, so there is no T-pose: its neutral pose is the dome of
// s_oct_stand, upright on the ground, and the tentacle alone, straight and
// upright. The image models keep a drawn guide better than a described one
// (docs/DEVLOG_SKELETON_MODEL.md), so each panel of the sheet gets a diagram:
//   bun concept-art/tools/tpose-octopus.ts
//     -> inputs/pose-octopus-body.png      the dome from the front, three-quarter, side and back
//     -> inputs/pose-octopus-eyes.png      the dome from above, and one eye enlarged
//     -> inputs/pose-octopus-tentacle.png  the tentacle alone, at the scale of the body guide
//     -> inputs/pose-octopus-attack.png    the hit frame of the attack from three sides
//   bun concept-art/tools/tpose-octopus.ts --dump <file.json>
//     also writes the measured outlines, for the Blender build of blender/models/octopus
//
// Every number is measured: the dome's outline row by row from the sprite
// pixels, the eyes and the tentacle's chain from the rig (src/rig/data/octopus.json),
// the tentacle's thickness from s_oct_attack frame 9, where it stands straight.
import type { PNG } from 'pngjs';
import { canvas, out, pages, root, save, sprite, type RGB } from './lib';

/** Model space, as in Blender: +X is the facing, -Y points at the game camera, +Z is up. Sprite px from the sprite origin. */
type V = [x: number, y: number, z: number];
type P = [number, number];
const deg = (d: number) => (d * Math.PI) / 180;
const rig = await Bun.file(`${root}/src/rig/data/octopus.json`).json();

// --- the dome's outline, from the pixels -----------------------------------

interface Row {
  up: number; // height of the row's middle above the ground
  back: number; // edges in px from the sprite origin, +X forward
  front: number;
}

/**
 * Back and front edge of the body in every pixel row, lowest row first. The
 * body is the leftmost run of opaque pixels; `bump` names the rows where the far
 * eye pokes past the front rim, whose front edge is bridged.
 */
function outline(name: string, frame: number, bump?: [number, number]): Row[] {
  const s = sprite(name),
    r = s.frames[frame]!,
    pg = pages[r.page]!;
  const opaque = (x: number, y: number) => pg.data[((r.y + y) * pg.width + r.x + x) * 4 + 3]! > 127;
  const raw: Row[] = [];
  for (let y = r.h - 1; y >= 0; y--) {
    let x0 = 0;
    while (x0 < r.w && !opaque(x0, y)) x0++;
    if (x0 === r.w) continue;
    let x1 = x0;
    while (x1 < r.w && opaque(x1, y)) x1++;
    if (x0 > s.originX) continue; // a row that holds only the tentacle
    raw.push({ up: s.originY - y - 0.5, back: x0 - s.originX, front: x1 - s.originX });
  }
  if (bump) {
    const up = (y: number) => s.originY - y - 0.5;
    const below = raw.find((q) => q.up === up(bump[1] + 1))!,
      above = raw.find((q) => q.up === up(bump[0] - 1))!;
    for (const q of raw)
      if (q.up > below.up && q.up < above.up)
        q.front = below.front + ((above.front - below.front) * (q.up - below.up)) / (above.up - below.up);
  }
  return raw;
}

/**
 * The dome as a stack of circles: centre and radius at a height, or nothing
 * above the crown. The sprite's edges step a pixel at a time, so the outline is
 * first smoothed as one curve, from the ground up the back, over the crown and
 * down the front (a Gaussian along the curve, mirrored at the ground).
 */
const SMOOTH = +(process.env.OCT_SMOOTH ?? 6); // px of the curve's length
function profileOf(rows: Row[]) {
  const last = rows.at(-1)!;
  const pts: P[] = [
    [rows[0]!.back, 0],
    ...rows.map((q): P => [q.back, q.up]),
    [(last.back + last.front) / 2, last.up + 0.5],
    ...rows.map((q): P => [q.front, q.up]).reverse(),
    [rows[0]!.front, 0],
  ];
  // Resample every half pixel of the curve's length.
  const even: P[] = [pts[0]!];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!,
      b = pts[i]!,
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 0.5 - carry; d <= l; d += 0.5)
      even.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]);
    carry = (carry + l) % 0.5;
  }
  const n = even.length,
    sigma = SMOOTH / 0.5; // in samples
  const get = (i: number): P =>
    i < 0
      ? [even[-i]![0], -even[-i]![1]]
      : i >= n
        ? [even[2 * n - 2 - i]![0], -even[2 * n - 2 - i]![1]]
        : even[i]!;
  const smooth = even.map((_, i): P => {
    let x = 0,
      y = 0,
      w = 0;
    for (let k = -Math.ceil(3 * sigma); k <= 3 * sigma; k++) {
      const g = Math.exp((-k * k) / (2 * sigma * sigma)),
        q = get(i + k);
      x += q[0] * g;
      y += q[1] * g;
      w += g;
    }
    return [x / w, Math.max(0, y / w)];
  });
  // Smoothing rounds the crown off and lowers it; stretch the curve back to the sprite's height.
  const reach = Math.max(...smooth.map((q) => q[1]));
  for (const q of smooth) q[1] *= (last.up + 0.5) / reach;
  const apex = smooth.reduce((best, q, i) => (q[1] > smooth[best]![1] ? i : best), 0);
  const top = smooth[apex]![1];
  /** x of one side of the curve at a height; the side's points run upward. */
  const side = (line: P[]) => (up: number) => {
    let i = 1;
    while (i < line.length - 1 && line[i]![1] < up) i++;
    const a = line[i - 1]!,
      b = line[i]!;
    const t = b[1] === a[1] ? 0 : Math.max(0, Math.min(1, (up - a[1]) / (b[1] - a[1])));
    return a[0] + (b[0] - a[0]) * t;
  };
  const back = side(smooth.slice(0, apex + 1)),
    front = side(smooth.slice(apex).reverse());
  const at = (up: number): { c: number; r: number } | undefined => {
    if (up > top) return undefined;
    const b = back(up),
      f = front(up);
    return { c: (b + f) / 2, r: Math.max(0, (f - b) / 2) };
  };
  /** How far the sprite's edge is from the smoothed outline in each row, in px, measured across the outline. */
  const off = rows.flatMap((q) =>
    [q.back, q.front].map((x) => Math.min(...smooth.map((m) => Math.hypot(m[0] - x, m[1] - q.up)))),
  );
  return { top, at, worst: Math.max(...off), mean: off.reduce((x, y) => x + y, 0) / off.length };
}
type Profile = ReturnType<typeof profileOf>;

// s_oct_stand: the far eye's ring crosses the front rim on rows 74 to 81.
const STAND = outline('s_oct_stand', 0, [74, 81]);
const stand = profileOf(STAND);
const J = rig.animations.s_oct_stand[0] as Record<string, P>;
const O = sprite('s_oct_stand');

// --- the eyes ---------------------------------------------------------------

// Each eye is a white ball with its centre on the dome's surface, 10 px across
// like the sprite's black ring. The approved render gives it a black pupil dot.
const EYE = { r: 5, pupil: 1.3 };
const EYE_UP = O.originY - (J.nearEye![1] + J.farEye![1]) / 2;
const AXIS = stand.at(EYE_UP)!;
// Where the rig has the two eyes, as angles around the dome's axis, measured
// from the game camera toward the facing. The far eye lies on the visible half.
const azimuth = (x: number) => Math.asin(Math.max(-1, Math.min(1, (x - O.originX - AXIS.c) / AXIS.r)));
const NEAR_AZ = azimuth(J.nearEye![0]),
  FAR_AZ = azimuth(J.farEye![0]);
/** The face looks this far away from the game camera, toward the facing; the eyes sit this far to each side of it. */
export const FACE = { yaw: (NEAR_AZ + FAR_AZ) / 2, spread: (FAR_AZ - NEAR_AZ) / 2 };

// --- the tentacle -----------------------------------------------------------

// Diameter of the tentacle at a distance from its tip, outline included, read
// off the rows of s_oct_attack frame 9 and corrected for the lean of its upper
// half. Frame 9 shows 90 px; the rig's longest chain (frames 11 and 12) is 110,
// and the part that is still in the ground in frame 9 keeps the width it has
// at the ground.
const TENTACLE_LENGTH = 110;
const TENTACLE_WIDTH: [fromTip: number, diameter: number][] = [
  [0, 0],
  [1, 2.4],
  [3, 4.5],
  [5, 5.6],
  [8, 6.6],
  [10, 7.5],
  [13, 8.6],
  [16, 9.6],
  [19, 10.5],
  [22, 11.2],
  [30, 11.8],
  [40, 12.2],
  [50, 12.8],
  [55, 13.5],
  [60, 14.5],
  [65, 15.5],
  [70, 16.4],
  [80, 17.3],
  [90, 17],
  [110, 17],
];
function tentacleRadius(fromTip: number) {
  const w = TENTACLE_WIDTH;
  const i = Math.max(
    1,
    w.findIndex((q) => q[0] >= fromTip),
  );
  const [d0, w0] = w[i - 1]!,
    [d1, w1] = w[i]!;
  return (w0 + ((w1 - w0) * (fromTip - d0)) / (d1 - d0)) / 2;
}
/** Where the tentacle leaves the ground in frame 9, ahead of the sprite origin. */
const A = sprite('s_oct_attack');
const TENTACLE_ROOT = (rig.animations.s_oct_attack[9].tentacleRoot as P)[0] - A.originX;

if (process.argv[2] === '--dump') {
  const hit = outline('s_oct_attack', 13);
  await Bun.write(
    process.argv[3]!,
    JSON.stringify(
      {
        stand: STAND,
        standRaw: outline('s_oct_stand', 0), // with the far eye's bump on the front rim
        standTop: stand.top,
        standProfile: Array.from({ length: Math.floor(stand.top / 0.25) + 1 }, (_, i) => ({
          up: i * 0.25,
          ...stand.at(i * 0.25)!,
        })),
        eye: {
          ...EYE,
          up: EYE_UP,
          axis: AXIS,
          nearAz: NEAR_AZ,
          farAz: FAR_AZ,
          yaw: FACE.yaw,
          spread: FACE.spread,
        },
        tentacle: { length: TENTACLE_LENGTH, width: TENTACLE_WIDTH, root: TENTACLE_ROOT },
        base: J.base![0] - O.originX,
        hit: {
          rows: hit,
          top: profileOf(hit).top,
          profile: Array.from({ length: Math.floor(profileOf(hit).top / 0.25) + 1 }, (_, i) => ({
            up: i * 0.25,
            ...profileOf(hit).at(i * 0.25)!,
          })),
          pose: rig.animations.s_oct_attack[13],
          originX: A.originX,
          originY: A.originY,
        },
      },
      null,
      1,
    ),
  );
  console.log(
    `dumped ${process.argv[3]}; smoothed outline within ${stand.worst.toFixed(2)} px of the stand sprite's rows (mean ${stand.mean.toFixed(2)})`,
  );
}

// --- drawing ----------------------------------------------------------------

const BG: RGB = [206, 206, 204];
const BLUE: RGB = [44, 112, 204];
const WHITE: RGB = [246, 246, 242];
const PUPIL: RGB = [22, 22, 24];
const LIGHT = norm([-0.45, 0.55, 0.7]); // in view space: from the upper left, toward the viewer

function norm(v: V): V {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

interface Camera {
  right: V;
  up: V;
  toward: V; // from the scene to the viewer
}
/** A level camera turned `yaw` from the game view toward the front of the octopus. */
const level = (yaw: number): Camera => ({
  right: [Math.cos(yaw), Math.sin(yaw), 0],
  up: [0, 0, 1],
  toward: [Math.sin(yaw), -Math.cos(yaw), 0],
});
/** A camera looking straight down, with the direction `fwd` pointing at the bottom of the picture. */
const above = (fwdYaw: number): Camera => {
  const f = level(fwdYaw).toward;
  return { right: level(fwdYaw).right, up: [-f[0], -f[1], 0], toward: [0, 0, 1] };
};

/** One view on the sheet: a depth-tested splat of shaded balls. */
class Shot {
  constructor(
    readonly img: PNG,
    readonly zbuf: Float32Array,
    readonly cam: Camera,
    readonly ox: number, // picture position of the model's origin
    readonly oy: number,
    readonly s: number, // picture px per sprite px
    readonly clip?: [x0: number, y0: number, x1: number, y1: number],
  ) {}
  /** A ball. With a `normal` it is a flat dot of a larger surface; without, it is shaded as a sphere. */
  ball(p: V, r: number, c: RGB, normal?: V) {
    const { img, zbuf, cam, s } = this;
    const px = this.ox + dot(p, cam.right) * s,
      py = this.oy - dot(p, cam.up) * s,
      depth = dot(p, cam.toward),
      R = r * s;
    const [cx0, cy0, cx1, cy1] = this.clip ?? [0, 0, img.width, img.height];
    if (px + R < cx0 || px - R >= cx1 || py + R < cy0 || py - R >= cy1) return;
    const flat = normal
      ? 0.6 +
        0.4 * Math.max(0, dot([dot(normal, cam.right), dot(normal, cam.up), dot(normal, cam.toward)], LIGHT))
      : 0;
    for (let y = Math.max(cy0, Math.floor(py - R)); y <= Math.min(cy1 - 1, py + R); y++)
      for (let x = Math.max(cx0, Math.floor(px - R)); x <= Math.min(cx1 - 1, px + R); x++) {
        const dx = x - px,
          dy = y - py,
          d2 = dx * dx + dy * dy;
        if (d2 > R * R) continue;
        const h = Math.sqrt(R * R - d2);
        const z = depth + h / s;
        if (z <= zbuf[y * img.width + x]!) continue;
        zbuf[y * img.width + x] = z;
        const shade = normal ? flat : 0.6 + 0.4 * Math.max(0, dot([dx / R, -dy / R, h / R], LIGHT));
        const k = (y * img.width + x) * 4;
        for (let ch = 0; ch < 3; ch++) img.data[k + ch] = Math.round(c[ch]! * shade);
      }
  }
  /** The dome: rings of dots. `only` limits it to the dots near a point, for the close-ups. */
  dome(pr: Profile, only?: { at: V; within: number }) {
    const step = 0.7 / this.s,
      r = 1.6 / this.s;
    const near = (p: V) =>
      !only || Math.hypot(p[0] - only.at[0], p[1] - only.at[1], p[2] - only.at[2]) <= only.within;
    for (let up = 0; up <= pr.top; up += step) {
      const q = pr.at(up)!,
        hi = pr.at(Math.min(pr.top, up + 1.5))!,
        lo = pr.at(Math.max(0, up - 1.5))!;
      const slope = (hi.r - lo.r) / (Math.min(pr.top, up + 1.5) - Math.max(0, up - 1.5)); // radius against height
      // Near the crown the rings are far apart on the surface, so each one is filled.
      const fill = q.r < 6 ? Math.ceil(q.r / step) + 1 : 1;
      for (let f = 0; f < fill; f++) {
        const rad = (q.r * (fill - f)) / fill;
        const n = Math.max(6, Math.ceil((2 * Math.PI * rad) / step));
        for (let k = 0; k < n; k++) {
          const a = (2 * Math.PI * k) / n;
          const p: V = [q.c + rad * Math.cos(a), rad * Math.sin(a), up];
          if (near(p)) this.ball(p, r, BLUE, f ? [0, 0, 1] : norm([Math.cos(a), Math.sin(a), -slope]));
        }
      }
    }
  }
  /** An eye ball with its centre at `p`, looking along `gaze`. */
  eye(p: V, gaze: V) {
    this.ball(p, EYE.r, WHITE);
    const d = EYE.r - EYE.pupil * 0.45;
    this.ball([p[0] + gaze[0] * d, p[1] + gaze[1] * d, p[2] + gaze[2] * d], EYE.pupil, PUPIL);
  }
  /** A tentacle along a line of points given from the root to the tip; the last `shown` px before the tip are drawn. */
  tentacle(line: V[]) {
    const len = line
      .slice(1)
      .map((p, i) => Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1], p[2] - line[i]![2]));
    const total = len.reduce((a, b) => a + b, 0);
    let done = 0;
    line.slice(1).forEach((b, i) => {
      const a = line[i]!;
      const n = Math.max(1, Math.ceil(len[i]! / 0.12));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const fromTip = total - (done + len[i]! * t);
        this.ball(
          [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
          Math.max(0.3, tentacleRadius(fromTip)),
          BLUE,
        );
      }
      done += len[i]!;
    });
  }
}

/** The two eye centres on a dome whose face is turned `yaw` from the game camera toward the facing. */
function eyes(pr: Profile, yaw: number, up = EYE_UP) {
  const q = pr.at(up)!;
  const gaze = level(yaw).toward;
  return [-1, 1].map((side) => {
    const a = yaw + side * FACE.spread;
    return { at: [q.c + q.r * Math.sin(a), -q.r * Math.cos(a), up] as V, gaze };
  });
}

/** A Catmull-Rom curve through points, as a dense line. */
function curve(pts: V[], per = 24): V[] {
  const outLine: V[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!,
      p1 = pts[i]!,
      p2 = pts[i + 1]!,
      p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      outLine.push(
        [0, 1, 2].map(
          (c) =>
            0.5 *
            (2 * p1[c]! +
              (p2[c]! - p0[c]!) * t +
              (2 * p0[c]! - 5 * p1[c]! + 4 * p2[c]! - p3[c]!) * t * t +
              (3 * p1[c]! - p0[c]! - 3 * p2[c]! + p3[c]!) * t * t * t),
        ) as V,
      );
    }
  }
  outLine.push(pts.at(-1)!);
  return outLine;
}

interface View {
  cam: Camera;
  /** Extent of the view left and right of the model's origin, in sprite px. */
  left: number;
  right: number;
  draw: (shot: Shot) => void;
}

/** Lay views out in one row at one scale, standing on one ground line. */
async function row(file: string, s: number, views: View[], W = 2352, H = 1008, ground = 0.86) {
  const img = canvas(W, H, BG);
  const zbuf = new Float32Array(W * H).fill(-Infinity);
  const wide = views.reduce((a, v) => a + v.left + v.right, 0) * s;
  const gap = (W - wide) / (views.length + 1);
  if (gap < 30) throw new Error(`${file}: the views do not fit at ${s} px per sprite px`);
  let x = gap;
  for (const v of views) {
    // Nothing is drawn below the ground line: the dome and the tentacle are cut off by it.
    v.draw(new Shot(img, zbuf, v.cam, x + v.left * s, H * ground, s, [0, 0, W, Math.round(H * ground)]));
    x += (v.left + v.right) * s + gap;
  }
  await save(img, `${out}/inputs/${file}.png`);
  console.log(`${file} ${W}x${H}, ${s} px per sprite px`);
}

// The scale the body and the tentacle share, so that the two panels can be compared.
const S = 6.2;
const BASE_R = stand.at(0.5)!.r;

// 1. The dome in its rest pose. The views turn the body, as a turntable does:
// 0 looks the face in the eyes, 90 is its profile facing the right edge.
async function body() {
  const view = (turn: number): View => ({
    // Seen from the face's own direction, then turned: the game view itself is
    // the body turned by FACE.yaw (24 degrees), between the first two views.
    cam: level(FACE.yaw - turn),
    left: BASE_R + 1,
    right: BASE_R + (Math.sin(turn) > 0.3 ? EYE.r : 1),
    draw: (shot) => {
      // Centre every view on the dome's axis.
      const centred = new Shot(
        shot.img,
        shot.zbuf,
        shot.cam,
        shot.ox - dot([stand.at(0.5)!.c, 0, 0], shot.cam.right) * shot.s,
        shot.oy,
        shot.s,
        shot.clip,
      );
      centred.dome(stand);
      for (const e of eyes(stand, FACE.yaw)) centred.eye(e.at, e.gaze);
    },
  });
  await row('pose-octopus-body', S, [0, 45, 90, 180].map(deg).map(view));
}

// 2. The dome from above, with the face toward the bottom of the picture, and
// one eye enlarged: seen straight on, along its own axis, and in profile, where
// it shows as a ball half sunk into the wall of the dome. The pupils look the
// way the face does, so the pupil is not at the top of the ball.
async function eyePanel() {
  const W = 2352,
    H = 1008;
  const img = canvas(W, H, BG);
  const zbuf = new Float32Array(W * H).fill(-Infinity);
  const c = stand.at(0.5)!.c;
  const both = eyes(stand, FACE.yaw);
  const place = (cam: Camera, target: V, x: number, y: number, s: number, clip?: Shot['clip']) =>
    new Shot(img, zbuf, cam, x - dot(target, cam.right) * s, y + dot(target, cam.up) * s, s, clip);
  const whole = place(above(FACE.yaw), [c, 0, 0], W * 0.19, H * 0.5, S);
  whole.dome(stand);
  for (const e of both) whole.eye(e.at, e.gaze);
  // The enlarged eye is the far one: the eye on the right in the view from the front.
  const e = both[1]!,
    axis = FACE.yaw + FACE.spread;
  const zoom = 34,
    half = 290;
  [
    { cam: level(axis), x: W * 0.53 },
    { cam: level(axis - deg(90)), x: W * 0.83 },
  ].forEach(({ cam, x }) => {
    const y = H * 0.5;
    const shot = place(cam, e.at, x, y, zoom, [
      Math.round(x - half),
      Math.round(y - half),
      Math.round(x + half),
      Math.round(y + half),
    ]);
    shot.dome(stand, { at: e.at, within: 26 });
    shot.eye(e.at, e.gaze);
  });
  await save(img, `${out}/inputs/pose-octopus-eyes.png`);
  console.log(`pose-octopus-eyes ${W}x${H}, ${S} and ${zoom} px per sprite px`);
}

// 3. The tentacle alone, straight and upright, at the scale of the body guide.
// It is round, so the front and the side are the same; the third view looks
// down on it.
async function tentaclePanel() {
  const line: V[] = [
    [0, 0, 0],
    [0, 0, TENTACLE_LENGTH],
  ];
  const r = tentacleRadius(TENTACLE_LENGTH);
  const upright = (yaw: number): View => ({
    cam: level(yaw),
    left: r + 12,
    right: r + 12,
    draw: (shot) => shot.tentacle(line),
  });
  const W = 2352,
    H = 1008;
  await row('pose-octopus-tentacle', S, [upright(0), upright(deg(90))], Math.round(W * 0.62), H);
  // Widen the canvas and add the view from above, centred at half height.
  const narrow = (await import('pngjs')).PNG.sync.read(
    Buffer.from(await Bun.file(`${out}/inputs/pose-octopus-tentacle.png`).arrayBuffer()),
  );
  const img = canvas(W, H, BG);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < narrow.width; x++)
      for (let ch = 0; ch < 4; ch++)
        img.data[(y * W + x) * 4 + ch] = narrow.data[(y * narrow.width + x) * 4 + ch]!;
  const zbuf = new Float32Array(W * H).fill(-Infinity);
  new Shot(img, zbuf, above(0), W * 0.8, H * 0.5, S).tentacle(line);
  await save(img, `${out}/inputs/pose-octopus-tentacle.png`);
}

// 4. The attack, as the rig has it on the hit frame (s_oct_attack frame 13): the
// dome squashed to 75 px, the eyes turned up, the tentacle lashing forward out
// of the ground in front of the body. The tentacle lies in the plane of the
// body's axis, as a side-scroller draws it. Seen from the game view, turned 45
// degrees toward the front, and from the front.
async function attack() {
  const pose = rig.animations.s_oct_attack[13] as Record<string, P>;
  const hit = profileOf(outline('s_oct_attack', 13));
  const at = (id: string): V => [pose[id]![0] - A.originX, 0, A.originY - pose[id]![1]];
  const chain = [
    'tentacleRoot',
    'tentacle1',
    'tentacle2',
    'tentacle3',
    'tentacle4',
    'tentacle5',
    'tentacleTip',
  ];
  const line = curve(chain.map(at));
  /** An eye from the rig: on the dome's surface at the drawn place, on the side of the game camera. */
  const eye = (id: string) => {
    const [x, , up] = at(id);
    const q = hit.at(up)!;
    const dx = Math.max(-q.r, Math.min(q.r, x - q.c));
    return [q.c + dx, -Math.sqrt(q.r * q.r - dx * dx), up] as V;
  };
  // The eyes have moved up the dome: they look up at the tentacle.
  const gaze = norm([Math.sin(FACE.yaw) * 0.9, -Math.cos(FACE.yaw) * 0.9, 0.45]);
  const backEdge = hit.at(0.5)!.c - hit.at(0.5)!.r,
    tip = Math.max(...line.map((p) => p[0])) + 8;
  const view = (yaw: number): View => {
    const cam = level(yaw);
    // What the body and the tentacle span sideways in this view.
    const xs = [
      [backEdge, -BASE_R],
      [backEdge, BASE_R],
      [tip, -9],
      [tip, 9],
      [hit.at(0.5)!.c + hit.at(0.5)!.r, -BASE_R],
      [hit.at(0.5)!.c + hit.at(0.5)!.r, BASE_R],
    ].map(([x, y]) => x! * cam.right[0] + y! * cam.right[1]);
    return {
      cam,
      left: -Math.min(...xs) + 2,
      right: Math.max(...xs) + 2,
      draw: (shot) => {
        shot.dome(hit);
        shot.eye(eye('nearEye'), gaze);
        shot.eye(eye('farEye'), gaze);
        shot.tentacle(line);
      },
    };
  };
  await row('pose-octopus-attack', 5.6, [0, 45, 90].map(deg).map(view));
}

if (process.argv[2] !== '--dump') {
  await body();
  await eyePanel();
  await tentaclePanel();
  await attack();
  console.log(
    `face ${((FACE.yaw * 180) / Math.PI).toFixed(1)} degrees from the game camera, eyes ${((FACE.spread * 180) / Math.PI).toFixed(1)} degrees to each side`,
  );
}
