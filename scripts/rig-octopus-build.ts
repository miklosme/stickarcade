// Builds src/rig/data/octopus.json from pixel measurements of the octopus
// sprites (rig-octopus-measure.ts), plus the hand-read cases listed below
// (eyes in s_oct_create and s_oct_die, the tiny tentacle stubs). Notes and
// frameMeta are kept from the existing file.
//
//   bun scripts/rig-octopus-build.ts
import { resolve } from 'node:path';
import { frames, type Frame } from './rig-octopus-pixels';
import { components, geodesic, measure, thin, type Measure } from './rig-octopus-measure';

type P = [number, number];
type Pose = Record<string, P>;
const root = resolve(import.meta.dir, '..');
const out = `${root}/src/rig/data/octopus.json`;
const r1 = (v: number) => Math.round(v * 10) / 10;
const pt = (x: number, y: number): P => [r1(x), r1(y)];

/**
 * Body joints of an upright dome: crown = centre of the top outline row, and a
 * horizontal cross-section halfway between the ground and the crown.
 */
function body(f: Frame, m: Measure): Pose {
  const base: P = [(m.body.groundL + m.body.groundR) / 2, f.h];
  const [, tl, tr] = m.rows[0]!;
  const crown: P = [(tl + tr) / 2, m.body.top];
  const y = (base[1] + crown[1]) / 2;
  const [, l, r] = m.rows.find(([ry]) => ry === Math.floor(y))!;
  return {
    base: pt(...base),
    mid: pt((l + r) / 2, y),
    crown: pt(...crown),
    back: pt(l, y),
    front: pt(r, y),
  };
}

/**
 * Body joints of a tipping body (s_oct_die): the axis runs from the base to the
 * silhouette's centroid, the crown is the outline point farthest along it, and
 * the cross-section is perpendicular to base→crown, halfway up.
 */
function tippedBody(f: Frame, m: Measure): Pose {
  const solid = components(f, (x, y) => f.at(x, y) !== 0)[0]!;
  const inside = new Set(solid.map(([x, y]) => y * f.w + x));
  const isIn = (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    return xi >= 0 && yi >= 0 && xi < f.w && yi < f.h && inside.has(yi * f.w + xi);
  };
  const base: P = [(m.body.groundL + m.body.groundR) / 2, f.h];
  const cx = solid.reduce((s, p) => s + p[0], 0) / solid.length + 0.5;
  const cy = solid.reduce((s, p) => s + p[1], 0) / solid.length + 0.5;
  let ux = cx - base[0],
    uy = cy - base[1];
  const ul = Math.hypot(ux, uy);
  ux /= ul;
  uy /= ul;
  const proj = (p: P) => (p[0] + 0.5 - base[0]) * ux + (p[1] + 0.5 - base[1]) * uy;
  const max = Math.max(...solid.map(proj));
  const top = solid.filter((p) => proj(p) >= max - 1);
  const crown: P = [
    top.reduce((s, p) => s + p[0] + 0.5, 0) / top.length + 0.5 * ux,
    top.reduce((s, p) => s + p[1] + 0.5, 0) / top.length + 0.5 * uy,
  ];
  // cross-section perpendicular to base→crown, halfway up
  let ax = crown[0] - base[0],
    ay = crown[1] - base[1];
  const al = Math.hypot(ax, ay);
  ax /= al;
  ay /= al;
  const px = -ay,
    py = ax; // points to the front (+x) when the body stands upright
  const m0: P = [(base[0] + crown[0]) / 2, (base[1] + crown[1]) / 2];
  const edge = (dir: number) => {
    let t = 0;
    while (isIn(m0[0] + dir * (t + 0.25) * px, m0[1] + dir * (t + 0.25) * py)) t += 0.25;
    return t + 0.25;
  };
  const tf = edge(1),
    tb = edge(-1);
  const front: P = [m0[0] + tf * px, m0[1] + tf * py];
  const back: P = [m0[0] - tb * px, m0[1] - tb * py];
  const mid: P = [(front[0] + back[0]) / 2, (front[1] + back[1]) / 2];
  return {
    base: pt(...base),
    mid: pt(...mid),
    crown: pt(...crown),
    back: pt(...back),
    front: pt(...front),
  };
}

/** Eyes in the upright poses: ring around the big shine = near eye, small shine on the rim = far eye. */
function uprightEyes(m: Measure): Pose {
  const whites = [...m.whites].sort((a, b) => b.n - a.n);
  const big = whites[0]!,
    small = whites[1]!;
  const ring = m.marks.find((k) => Math.hypot(k.x - big.x, k.y - big.y) < 3 && k.w <= 14 && k.h <= 14);
  const near = ring ?? big;
  return { nearEye: pt(near.x, near.y), farEye: pt(small.x, small.y) };
}

/** Polyline resampled to n points evenly spaced by arc length. */
function resample(line: P[], n: number): P[] {
  const cum = [0];
  for (let i = 1; i < line.length; i++)
    cum.push(cum[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const total = cum.at(-1)!;
  const res: P[] = [];
  for (let k = 0; k < n; k++) {
    const s = (total * k) / (n - 1);
    let i = 1;
    while (i < line.length - 1 && cum[i]! < s) i++;
    const t = cum[i]! === cum[i - 1]! ? 0 : (s - cum[i - 1]!) / (cum[i]! - cum[i - 1]!);
    res.push(
      pt(
        line[i - 1]![0] + (line[i]![0] - line[i - 1]![0]) * t,
        line[i - 1]![1] + (line[i]![1] - line[i - 1]![1]) * t,
      ),
    );
  }
  return res;
}

const TENT = ['tentacleRoot', 'tentacle1', 'tentacle2', 'tentacle3', 'tentacle4', 'tentacle5', 'tentacleTip'];

/** The tentacle's medial line from its ground exit to the tip, or undefined if not drawn. */
function tentacleLine(f: Frame, frame: number): P[] | undefined {
  // tiny stubs where thinning has nothing to work with: read off the pixels
  if (frame === 5)
    return [
      [139.5, 120],
      [140.5, 110.5],
    ]; // tip just breaking the ground
  if (frame === 25)
    return [
      [132.5, 120],
      [134, 112],
    ]; // tip sinking back
  const comps = components(f, (x, y) => f.at(x, y) !== 0);
  const tent = comps[1];
  if (!tent || tent.length < 100) return undefined;
  const sk = thin(tent, f.w, f.h);
  const key = (p: P) => p[0] * 10000 + p[1];
  const set = new Set(sk.map(key));
  const deg = (p: P) => {
    let d = 0;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && set.has(key([p[0] + dx, p[1] + dy]))) d++;
    return d;
  };
  const ends = sk.filter((p) => deg(p) === 1);
  // the root is the skeleton end nearest the ground, leftmost (nearest the body) when several lie on the ground
  const low = ends.filter((p) => p[1] >= f.h - 15);
  const start = (low.length ? low.sort((a, b) => a[0] - b[0]) : ends.sort((a, b) => b[1] - a[1]))[0]!;
  // the tip: the tentacle pixel geodesically farthest from the root
  const gt = geodesic(tent, start);
  let tip = start,
    best = -1;
  for (const p of tent) {
    const d = gt.dist.get(gt.key(p)) ?? -1;
    if (d > best) [best, tip] = [d, p];
  }
  const gs = geodesic(sk, start);
  let near = start,
    nd = 1e9;
  for (const p of sk) {
    if (!gs.dist.has(gs.key(p))) continue;
    const d = Math.hypot(p[0] - tip[0], p[1] - tip[1]);
    if (d < nd) [nd, near] = [d, p];
  }
  const path = gs.path(near).map(([x, y]) => [x + 0.5, y + 0.5] as P);
  // smooth the 1-px staircase
  const sm = path.map((_, i) => {
    const a = path.slice(Math.max(0, i - 3), i + 4);
    return [a.reduce((s, p) => s + p[0], 0) / a.length, a.reduce((s, p) => s + p[1], 0) / a.length] as P;
  });
  sm[0] = path[0]!;
  return [[path[0]![0], f.h], ...sm, [tip[0] + 0.5, tip[1] + 0.5]];
}

const rig: {
  character: string;
  skeleton: string;
  skeletonFor: Record<string, string>;
  animations: Record<string, Pose[]>;
  frameMeta: Record<string, Record<string, { inferred?: string[] }>>;
  notes: Record<string, string>;
} = {
  character: 'octopus',
  skeleton: 'octopusBody',
  skeletonFor: { s_oct_attack: 'octopus' },
  animations: {},
  frameMeta: {},
  notes: {},
};
const old = await Bun.file(out)
  .json()
  .catch(() => ({}));
rig.notes = old.notes ?? {};
const inferred = (sprite: string, frame: number, ids: string[]) => {
  const fm = (rig.frameMeta[sprite] ??= {});
  fm[frame] = { inferred: [...(fm[frame]?.inferred ?? []), ...ids] };
};

// --- stand, run: upright body, both eyes drawn
for (const sprite of ['s_oct_stand', 's_oct_run']) {
  const fs = frames(sprite);
  rig.animations[sprite] = measure(sprite).map((m, i) => ({ ...body(fs[i]!, m), ...uprightEyes(m) }));
}

// --- attack: upright body + tentacle
{
  const sprite = 's_oct_attack';
  const fs = frames(sprite);
  const ms = measure(sprite);
  const lines = fs.map((f, i) => tentacleLine(f, i));
  const firstRoot = lines.find((l) => l)![0]!;
  rig.animations[sprite] = ms.map((m, i) => {
    const line = lines[i];
    const chain = line ? resample(line, TENT.length) : TENT.map(() => pt(...firstRoot));
    if (!line) inferred(sprite, i, TENT);
    return {
      ...body(fs[i]!, m),
      ...uprightEyes(m),
      ...Object.fromEntries(TENT.map((id, k) => [id, chain[k]!])),
    };
  });
}

// --- die: eyes are X marks (no shine)
{
  const sprite = 's_oct_die';
  const fs = frames(sprite);
  const ms = measure(sprite);
  const big = (m: Measure) => m.marks.filter((k) => k.n >= 30).sort((a, b) => a.x - b.x);
  rig.animations[sprite] = ms.map((m, i) => {
    const b = tippedBody(fs[i]!, m);
    const xs = big(m);
    let nearEye: P, farEye: P;
    if (i === 0) {
      nearEye = pt(xs[0]!.x, xs[0]!.y);
      farEye = [172, 79.5]; // X on the front rim, merged with the outline (read off the pixels)
    } else if (i <= 3) {
      nearEye = pt(xs[0]!.x, xs[0]!.y);
      farEye = pt(xs[1]!.x, xs[1]!.y);
    } else if (i === 4) {
      nearEye = pt(xs[0]!.x, xs[0]!.y);
      // far X is gone: it turned under, toward the ground; keep frame 3's eye spacing
      farEye = [r1(nearEye[0] + 24), r1(nearEye[1] - 6)];
      inferred(sprite, i, ['farEye']);
    } else {
      // flat puddle: both eyes are hidden; keep them on the puddle's top, over its thick end
      nearEye = [r1(b.mid![0] - 12), r1(b.mid![1] - 2)];
      farEye = [r1(b.mid![0] + 12), r1(b.mid![1] - 4)];
      inferred(sprite, i, ['nearEye', 'farEye']);
    }
    return { ...b, nearEye, farEye };
  });
}

// --- create: emerging from the ground, eyes peek at ground level
{
  const sprite = 's_oct_create';
  const fs = frames(sprite);
  const ms = measure(sprite);
  // which eye each mark is, read frame by frame (see notes): 'n' near, 'f' far
  const markAt = (m: Measure, x: number) =>
    m.marks.reduce((a, k) => (Math.abs(k.x - x) < Math.abs(a.x - x) ? k : a), m.marks[0]!);
  rig.animations[sprite] = ms.map((m, i) => {
    const b = body(fs[i]!, m);
    const L = m.body.left,
      R = m.body.right;
    let nearEye: P, farEye: P;
    const hide: string[] = [];
    if (i <= 7) {
      // still underground (frame 7 shows only their top edges at x 28 and 70)
      nearEye = [29, 103];
      farEye = [71, 103];
      hide.push('nearEye', 'farEye');
    } else if (i <= 12 || (i >= 37 && i <= 49) || i === 58) {
      // facing the camera: two eyes, near on the left; 48-49 and 58 are blinks (closed-eye dashes)
      const l = markAt(m, L),
        r = markAt(m, R);
      nearEye = pt(l.x, l.y);
      farEye = pt(r.x, r.y);
    } else if (i <= 23) {
      // turned away to the left: the near eye went behind the left rim, the far eye crosses the face
      const k = i === 14 ? markAt(m, 68) : i === 13 ? markAt(m, 71) : markAt(m, 60);
      farEye = pt(k.x, k.y);
      if (i <= 14) {
        // 13-14: the near eye is still partly visible, sliding behind the left rim
        const l = markAt(m, 28);
        nearEye = pt(l.x, l.y);
      } else {
        nearEye = [L + 4, 98];
        hide.push('nearEye');
      }
    } else if (i <= 25) {
      // fast turn back through the front: near eye enters at the left rim, far eye leaves at the right
      const l = markAt(m, L),
        r = markAt(m, R);
      nearEye = pt(l.x, l.y);
      farEye = pt(r.x, r.y);
    } else if (i <= 35) {
      // turned to the right: one eye (the near one) on the face, far eye behind the right rim
      const k = markAt(m, 50);
      nearEye = pt(k.x, k.y);
      farEye = [R - 4, 98];
      hide.push('farEye');
    } else if (i === 36) {
      // swinging back to the front: near eye smeared at the left, far eye re-appearing on the right rim
      const l = markAt(m, L),
        r = markAt(m, R);
      nearEye = pt(l.x, l.y);
      farEye = pt(r.x, r.y);
    } else {
      // 50-57: stretched / squashed with the eyes squeezed shut and not drawn
      // 59-60: open again (ring + shine, as in the stand pose)
      if (i >= 59) ({ nearEye, farEye } = uprightEyes(m) as { nearEye: P; farEye: P });
      else {
        // eyes shut and not drawn: keep them where the stand pose has them
        // relative to the cross-section (near eye 0.42 of the half width behind
        // mid, far eye 0.87 in front); their height eases from where they shut
        // (y 77, frame 49) to where they open (y 67.5, frame 58)
        const hw = (b.front![0] - b.back![0]) / 2;
        const yy = r1(77 + ((67.5 - 77) * (i - 49)) / 9);
        nearEye = [r1(b.mid![0] - Math.max(12, 0.42 * hw)), yy];
        farEye = [r1(b.mid![0] + 0.87 * hw), yy];
        hide.push('nearEye', 'farEye');
      }
    }
    if (hide.length) inferred(sprite, i, hide);
    return { ...b, nearEye: nearEye!, farEye: farEye! };
  });
}

// --- write, one pose per line
const order = ['s_oct_stand', 's_oct_create', 's_oct_run', 's_oct_attack', 's_oct_die'];
const J = (v: unknown) =>
  JSON.stringify(v)
    .replace(/,"/g, ', "')
    .replace(/":/g, '": ')
    .replace(/\[(-?[\d.]+),/g, '[$1, ');
const anims = order
  .map(
    (s) =>
      `    "${s}": [\n${rig.animations[s]!.map((p) => `      ${J(p).replace(/^\{/, '{ ').replace(/\}$/, ' }')}`).join(',\n')}\n    ]`,
  )
  .join(',\n');
const meta = order
  .filter((s) => rig.frameMeta[s])
  .map(
    (s) =>
      `    "${s}": {\n${Object.entries(rig.frameMeta[s]!)
        .map(([f, v]) => `      "${f}": ${J(v).replace(/^\{/, '{ ').replace(/\}$/, ' }')}`)
        .join(',\n')}\n    }`,
  )
  .join(',\n');
const notes = Object.entries(rig.notes)
  .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  .join(',\n');
const text = `{
  "character": "octopus",
  "skeleton": "${rig.skeleton}",
  "skeletonFor": ${J(rig.skeletonFor).replace(/^\{/, '{ ').replace(/\}$/, ' }')},
  "animations": {
${anims}
  },
  "frameMeta": {
${meta}
  },
  "notes": {
${notes}
  }
}
`;
JSON.parse(text);
await Bun.write(out, text);
console.log(`wrote ${out}`);
