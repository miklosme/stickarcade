// Draw the expression guides for the stickman's face sheet: the head from the
// front, four to a row, each with one expression drawn as a plain diagram. The
// image models keep the shape of an eye only when they are given a drawing of it.
//   bun concept-art/tools/faces-stickman.ts
//     -> inputs/faces-stickman-<row>.png   one picture per row of FACES
//
// The head is the model's (MODELS.md, Stickman): a shell 37.5 game pixels
// across with a ring 4 wide, and two eyes 35 degrees either side of straight
// ahead on a ball of radius 16, 2.5 below its centre: 8 either side of the
// middle on the approved head sheet. An eye at rest is a lid 9 long and 2 thick
// with half a pupil under it.
//
// Every expression is made of the same few parts, so that the game can blend
// from one to the next: the lid (tilt, height, bend), the pupil (where it
// sits along the lid, how much of it hangs out, its size) and, for the eyes
// that are not eyes any more, a mark (cross, chevron, spiral, closed arc).
import { canvas, out, save, type RGB } from './lib';

type P = [number, number];

interface Lid {
  /** Degrees. Positive lowers the inner end (a frown), negative the outer end (a droop). */
  tilt?: number;
  /** Game pixels above the eye's rest height. */
  dy?: number;
  len?: number;
  thick?: number;
  /** How far the middle of the lid rises above its ends. */
  arc?: number;
}
interface Pupil {
  /** `half` hangs under the lid, `dot` is a whole disc free of the lid. */
  kind: 'half' | 'dot';
  r?: number;
  /** Game pixels toward the right of the picture: the gaze. */
  dx?: number;
  /** For a dot: game pixels above the eye's rest height. */
  dy?: number;
  /** For a half: how far the disc's centre is pushed behind the lid, which leaves a sliver. */
  sink?: number;
}
interface Eye {
  lid?: Lid;
  pupil?: Pupil;
  mark?: 'cross' | 'chevron' | 'spiral' | 'arcDown';
}
export interface Face {
  name: string;
  /** What the game would use it for. */
  use: string;
  /** Both eyes moved on the disc, right and up in game pixels: the ball turned inside the shell. */
  shift?: [number, number];
  /** The eye on the left of the picture and the one on the right; one eye stands for both. */
  eyes: Eye | [Eye, Eye];
}

const REST: Eye = { lid: {}, pupil: { kind: 'half' } };
const frown = (tilt: number, pupil: Pupil = { kind: 'half' }, lid: Lid = {}): Eye => ({
  lid: { tilt, ...lid },
  pupil,
});

/** The rows of the sheet, in order. The game faces right, so "ahead" is the right of the picture. */
export const FACES: Record<string, { title: string; faces: Face[] }> = {
  everyday: {
    title: 'Everyday: the rest face, and where he looks',
    faces: [
      { name: 'Deadpan', use: 'rest face', eyes: REST },
      { name: 'Blink', use: 'every few seconds', eyes: { lid: { dy: -0.6 } } },
      {
        name: 'Side-eye',
        use: 'tracks the nearest enemy',
        eyes: { lid: {}, pupil: { kind: 'half', dx: 2.9 } },
      },
      // The ball turns up inside the shell, so both eyes ride higher, and the lids open.
      {
        name: 'Look up',
        use: 'a crate is falling',
        shift: [0, 4.6],
        eyes: { lid: {}, pupil: { kind: 'half', r: 3.1 } },
      },
    ],
  },
  temper: {
    title: 'Temper: it rises with the fight',
    faces: [
      { name: 'Annoyed', use: 'an enemy is close', eyes: frown(16) },
      { name: 'Angry', use: 'punching and kicking', eyes: frown(26, { kind: 'half' }, { len: 10 }) },
      {
        name: 'Furious',
        use: 'a long combo, bonus time',
        eyes: frown(38, { kind: 'dot', r: 1.5, dy: -3.1 }, { len: 10.5, thick: 2.5 }),
      },
      {
        name: 'Glare',
        use: 'angry and tracking an enemy',
        eyes: frown(26, { kind: 'half', dx: 3.4 }, { len: 10 }),
      },
    ],
  },
  trouble: {
    title: 'Trouble: what the monsters do to him',
    faces: [
      {
        name: 'Alarmed',
        use: 'the saw wheel, a near miss',
        eyes: { lid: { dy: 3.6, arc: 1.6 }, pupil: { kind: 'dot', r: 2.1, dy: -0.4 } },
      },
      { name: 'Wince', use: 'the moment he is hit', eyes: { mark: 'chevron' } },
      { name: 'Dizzy', use: 'the moments after a hit', eyes: { mark: 'spiral' } },
      { name: 'Dead', use: 'the death animation', eyes: { mark: 'cross' } },
    ],
  },
  moods: {
    title: 'Rare moods: when they leave him alone, or nearly',
    faces: [
      {
        name: 'Bored',
        use: 'nothing to hit for a while',
        eyes: { lid: { tilt: -11, dy: -1.2 }, pupil: { kind: 'half', sink: 0.8 } },
      },
      {
        name: 'Unimpressed',
        use: 'shielded: go on, try',
        eyes: [
          { lid: { dy: -0.6 }, pupil: { kind: 'half', sink: 0.8 } },
          { lid: { dy: 3, tilt: -9 }, pupil: { kind: 'half', r: 2.9 } },
        ],
      },
      { name: 'Content', use: 'a health pick-up, grudgingly', eyes: { mark: 'arcDown' } },
      {
        name: 'Strain',
        use: 'the hit frame of a kick',
        eyes: [{ mark: 'chevron' }, frown(26, { kind: 'half' }, { len: 10 })],
      },
    ],
  },
};

const HEAD = { outer: 18.75, inner: 14.75, eyeX: 8, eyeY: -2.5 };
const BACKDROP: RGB = [206, 206, 206],
  BLACK: RGB = [24, 24, 26],
  PALE: RGB = [236, 232, 220];

/** Distance from p to the segment a-b. */
function seg(p: P, a: P, b: P) {
  const vx = b[0] - a[0],
    vy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t);
}
const line = (p: P, pts: P[], thick: number) => {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, seg(p, pts[i - 1]!, pts[i]!));
  return d - thick / 2;
};

/**
 * Signed distance from p to the ink of one eye, in the eye's own frame: u runs
 * outward from the nose, v up, the origin is the eye's rest centre.
 */
function eyeInk(p: P, eye: Eye, side: number) {
  let d = Infinity;
  if (eye.mark === 'cross') {
    const h = 3.6;
    d = Math.min(
      line(
        p,
        [
          [-h, -h],
          [h, h],
        ],
        2.2,
      ),
      line(
        p,
        [
          [-h, h],
          [h, -h],
        ],
        2.2,
      ),
    );
  } else if (eye.mark === 'chevron') {
    // The point of the chevron is toward the nose: > <
    d = line(
      p,
      [
        [4.2, 3.6],
        [-3.4, 0],
        [4.2, -3.6],
      ],
      2.2,
    );
  } else if (eye.mark === 'spiral') {
    const pts: P[] = [];
    for (let t = 0; t <= 1; t += 1 / 90) {
      const a = t * Math.PI * 3.4,
        r = 0.5 + t * 3.9;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    d = line(p, pts, 1.5);
  } else if (eye.mark === 'arcDown') {
    const pts: P[] = [];
    for (let t = -1; t <= 1.001; t += 0.05) pts.push([t * 4.6, -2.8 * (1 - t * t) + 1]);
    d = line(p, pts, 2.2);
  }
  const lid = eye.lid;
  if (lid) {
    const { tilt = 0, dy = 0, len = 9, thick = 2, arc = 0 } = lid;
    const sin = Math.sin((tilt * Math.PI) / 180),
      cos = Math.cos((tilt * Math.PI) / 180);
    // A point of the lid: s along it from the middle, n above it.
    const at = (s: number, n: number): P => [s * cos - n * sin, dy + s * sin + n * cos];
    const pts: P[] = [];
    for (let t = -1; t <= 1.001; t += 0.1) pts.push(at((t * len) / 2, arc * (1 - t * t)));
    d = Math.min(d, line(p, pts, thick));
    const pupil = eye.pupil;
    if (pupil) {
      const { kind, r = 2.6, dx = 0, sink = 0 } = pupil;
      if (kind === 'dot') d = Math.min(d, Math.hypot(p[0] - dx * side, p[1] - (pupil.dy ?? 0)) - r);
      else {
        const up = -1;
        const s = dx * side * cos;
        const c = at(s, arc * (1 - ((2 * s) / len) ** 2) - up * sink);
        // The side of the lid the pupil shows on: the other half is cut off.
        const n = (p[0] - at(s, 0)[0]) * -sin + (p[1] - at(s, 0)[1]) * cos;
        d = Math.min(d, Math.max(Math.hypot(p[0] - c[0], p[1] - c[1]) - r, -up * n));
      }
    }
  }
  return d;
}

const W = 2352,
  H = 1008,
  S = 11.5; // picture pixels per game pixel
const mix = (img: ReturnType<typeof canvas>, x: number, y: number, c: RGB, a: number) => {
  if (a <= 0) return;
  const i = (y * img.width + x) * 4;
  for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k]! * (1 - a) + c[k]! * a);
};
/** Coverage of a pixel whose centre is d game pixels outside a shape. */
const cover = (d: number) => Math.max(0, Math.min(1, 0.5 - d * S));

// The job file and the sheet import FACES; only a direct run draws.
for (const [row, { faces }] of import.meta.main ? Object.entries(FACES) : []) {
  const img = canvas(W, H, BACKDROP);
  faces.forEach((face, i) => {
    const cx = (W / faces.length) * (i + 0.5),
      cy = 470;
    const [sx, sy] = face.shift ?? [0, 0];
    const eyes = Array.isArray(face.eyes) ? face.eyes : [face.eyes, face.eyes];
    const reach = Math.ceil(HEAD.outer * S) + 2;
    for (let y = cy - reach; y <= cy + reach * 1.5; y++)
      for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
        const p: P = [(x - cx) / S, (cy - y) / S];
        const r = Math.hypot(p[0], p[1]);
        // The neck stub, the shell, the ball, then the eyes on the ball.
        mix(img, x, y, BLACK, cover(seg(p, [0, -17], [0, -25.5]) - 2));
        mix(img, x, y, BLACK, cover(r - HEAD.outer));
        mix(img, x, y, PALE, cover(r - HEAD.inner));
        for (const side of [-1, 1]) {
          const eye = eyes[side < 0 ? 0 : 1]!;
          const local: P = [(p[0] - sx - side * HEAD.eyeX) * side, p[1] - sy - HEAD.eyeY];
          mix(img, x, y, BLACK, Math.min(cover(eyeInk(local, eye, side)), cover(r - HEAD.inner)));
        }
      }
  });
  const file = `${out}/inputs/faces-stickman-${row}.png`;
  await save(img, file);
  console.log(file);
}
