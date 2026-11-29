// Generate the sheep poses (src/rig/data/sheep.json) from the sprite pixels.
//
//   bun scripts/rig-sheep-generate.ts           print the measurements per frame
//   bun scripts/rig-sheep-generate.ts --write   rewrite the poses and frameMeta
//                                               (keeps the notes); SHEEP_DEBUG=1
//                                               also prints how each knee was placed
//
// Measured per frame: the fleece centre and its turn (template fit against the
// standing fleece), the head blob (black that is not the fleece outline and
// survives an opening that removes the thin legs) and every leg stroke (root at
// the fleece outline, centreline, hoof). Hand corrections are in `overrides`.
import {
  Frame,
  fleeceAngle,
  freeBlack,
  stroke,
  simplify,
  mean,
  fmt,
  rot,
  sub,
  add,
  len,
  type P,
  type Stroke,
} from './rig-sheep-lib';

const ref = new Frame('s_sheep_run', 1);

export interface Measured {
  sprite: string;
  frame: number;
  body: P;
  angle: number;
  head: P[];
  contact: P[];
  back: Stroke[];
  front: Stroke[];
}

export function measure(sprite: string, i: number): Measured {
  const fr = new Frame(sprite, i);
  const body = mean(fr.points(fr.white));
  const angle = sprite === 's_sheep_dead' ? 0 : fleeceAngle(ref, fr).deg;
  const local = (p: P) => rot(sub(p, body), -angle);
  const free = freeBlack(fr);
  const band = fr.dilate(fr.white, 18);
  const bandBlack = fr.black.map((v, k) => (v && band[k] ? 1 : 0));
  // head: the filled blob that survives an opening wide enough to remove the legs
  const opened = fr.dilate(fr.erode(free, 8), 8).map((v, k) => (v && free[k] ? 1 : 0));
  const headPieces = fr.components(opened).filter((c) => c.length >= 20 && local(mean(c))[0] > 10);
  const head = headPieces.flat();
  const headZone = fr.dilate(fr.mask(head), 2);
  const contact = head.filter(([x, y]) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (fr.at(bandBlack, x + dx, y + dy)) return true;
    return false;
  });
  const legMask = free.map((v, k) => (v && !headZone[k] ? 1 : 0));
  const headNear = fr.dilate(fr.mask(head), 8);
  const seeds = bandBlack.map((v, k) => (v || headNear[k] ? 1 : 0));
  const legs = fr
    .components(legMask)
    .filter((c) => c.length >= 16)
    .map((c) => stroke(fr, c, seeds));
  // outer leg of a pair = root further round the fleece from straight down
  const polar = (s: Stroke) => {
    const [x, y] = local(s.root);
    return Math.atan2(Math.abs(x), y);
  };
  const back = legs.filter((s) => local(s.root)[0] < 0).sort((a, b) => polar(a) - polar(b));
  const front = legs.filter((s) => local(s.root)[0] >= 0).sort((a, b) => polar(a) - polar(b));
  return { sprite, frame: i, body, angle, head, contact, back, front };
}

// Leg pivots inside the fleece, in fleece-local coordinates (rotated with the
// fleece): least-squares meeting point of the upper leg strokes over the run.
const HIPS: P = [-17, 14];
const SHOULDERS: P = [18.5, 17];

type Pose = Record<string, P>;
const round = (p: P): P => [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2];

/**
 * Knee: halfway along the leg (pivot → drawn stroke → hoof). When the stroke
 * has a clear bend within 5 px of that point the knee snaps to the bend;
 * bends near the hoof (hoof flicks) stay inside the lower bone.
 */
function knee(s: Stroke, pivot: P): { at: P; bent: boolean } {
  const path = [pivot, ...s.line.slice(0, -1), s.end];
  const arc = [0];
  for (let i = 1; i < path.length; i++) arc.push(arc[i - 1]! + len(sub(path[i]!, path[i - 1]!)));
  const half = arc[arc.length - 1]! / 2;
  let at: P = path[path.length - 1]!;
  for (let i = 1; i < path.length; i++)
    if (arc[i]! >= half) {
      const t = (half - arc[i - 1]!) / (arc[i]! - arc[i - 1]! || 1);
      const p = path[i - 1]!,
        q = path[i]!;
      at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      break;
    }
  const bends = simplify(s.line, 1.5).slice(1, -1);
  let best: P | undefined,
    bestD = 5;
  for (const v of bends) {
    const d = len(sub(v, at));
    if (d <= bestD) {
      bestD = d;
      best = v;
    }
  }
  return best ? { at: best, bent: true } : { at, bent: false };
}

/** Front corners of the head blob: snout (upper) and jaw (lower), relative to the face direction. */
function headCorners(head: P[], neck: P, centre: P) {
  const face = Math.atan2(centre[1] - neck[1], centre[0] - neck[0]);
  const corner = (off: number) => {
    const u: P = [Math.cos(face + off), Math.sin(face + off)];
    const proj = head.map((p) => p[0] * u[0] + p[1] * u[1]);
    const max = Math.max(...proj);
    return mean(head.filter((_, i) => proj[i]! >= max - 1));
  };
  return { snout: corner(-0.6), jaw: corner(0.6) };
}

export function autoPose(m: Measured): { pose: Pose; inferred: string[] } {
  const world = (p: P) => add(rot(p, m.angle), m.body);
  const hips = world(HIPS),
    shoulders = world(SHOULDERS);
  const neck = mean(m.contact),
    centre = mean(m.head);
  const { snout, jaw } = headCorners(m.head, neck, centre);
  const pose: Pose = { body: m.body, hips, shoulders, neck, head: centre, snout, jaw };
  const inferred = ['hips', 'shoulders'];
  const legs = (list: Stroke[], part: 'Back' | 'Front', pivot: P) => {
    (['near', 'far'] as const).forEach((side, k) => {
      const s = list[k];
      if (!s) return;
      const kn = knee(s, pivot);
      if (process.env.SHEEP_DEBUG)
        console.log(
          m.sprite,
          m.frame,
          side + part,
          kn.bent ? 'bend' : 'half',
          fmt(kn.at),
          simplify(s.line, 1.5).map(fmt).join(' '),
        );
      pose[`${side}${part}Knee`] = kn.at;
      pose[`${side}${part}Hoof`] = s.end;
      if (!kn.bent && len(sub(kn.at, s.end)) > len(sub(s.root, s.end)) + 1)
        inferred.push(`${side}${part}Knee`);
    });
  };
  legs(m.back, 'Back', hips);
  legs(m.front, 'Front', shoulders);
  for (const k in pose) pose[k] = round(pose[k]!);
  return { pose, inferred };
}

/**
 * Hand corrections after checking the overlays, by sprite → frame → joint.
 * Each one is a coordinate read off the zoomed art where the automatic
 * measurement is fooled (head merged with a leg, open mouth, hidden root).
 */
const overrides: Record<string, Record<number, Pose>> = {
  s_sheep_run: {
    // mouth open: skull rows 82–94 (nose at x 122), lower jaw lobe rows 97–103
    6: { head: [114, 89], snout: [122, 88.5], jaw: [119, 101.5] },
    // mouth wide open: skull rows 88–101 (nose at x 126), jaw hangs down to row 114
    7: { head: [118, 94.5], snout: [126, 95], jaw: [116, 113] },
    // head tipped down, mouth open: nose lobe ends at (124, 119), jaw below the notch
    8: { snout: [124.5, 118.5], jaw: [118.5, 122.5] },
  },
  s_sheep_jump: {
    // closed: nose is the front point at x 127
    0: { snout: [126.5, 101.5], jaw: [122, 111] },
    // open: upper jaw raised to (126, 90), lower jaw tip merges into the far
    // front leg, which is otherwise frame 0's stroke shifted 1 px right
    1: {
      head: [113, 94],
      snout: [126, 90.5],
      jaw: [117.5, 115.5],
      farFrontKnee: [107.5, 120],
      farFrontHoof: [121.5, 122],
    },
  },
};
const extraInferred: Record<string, Record<number, string[]>> = {};
/** Knees the automatic rule calls hidden but that sit on the drawn stroke. */
const visible: Record<string, Record<number, string[]>> = {
  // the far front leg shows from (103, 117), under the head; its knee is on that stroke
  s_sheep_jump: { 0: ['farFrontKnee'], 1: ['farFrontKnee'] },
};
/** Head drawn bigger than the run's (r = 8 circle): half-size of the skull / 8 px. */
const headScale: Record<string, Record<number, [number, number]>> = {
  // skull x 103–126, y 88–101: long and flat
  s_sheep_run: { 7: [1.45, 0.8] },
  // x 98–127, y 90–116 (closed); skull x 100–126, y 87–104 (open)
  s_sheep_jump: { 0: [1.8, 1.6], 1: [1.6, 1.1] },
};

export function build() {
  const animations: Record<string, Pose[]> = {};
  const frameMeta: Record<
    string,
    Record<string, { inferred: string[]; scale?: Record<string, [number, number]> }>
  > = {};
  for (const sprite of ['s_sheep_run', 's_sheep_jump']) {
    animations[sprite] = [];
    for (let i = 0; i < Frame.count(sprite); i++) {
      const m = measure(sprite, i);
      const { pose, inferred } = autoPose(m);
      Object.assign(pose, overrides[sprite]?.[i] ?? {});
      const inf = [...new Set([...inferred, ...(extraInferred[sprite]?.[i] ?? [])])].filter(
        (j) => !visible[sprite]?.[i]?.includes(j),
      );
      animations[sprite]!.push(pose);
      const scale = headScale[sprite]?.[i];
      (frameMeta[sprite] ??= {})[i] = scale ? { inferred: inf, scale: { head: scale } } : { inferred: inf };
    }
  }
  // the dead ball is the standing fleece drawing, unrotated
  const d = measure('s_sheep_dead', 0);
  const world = (p: P) => round(add(rot(p, d.angle), d.body));
  animations.s_sheep_dead = [{ body: round(d.body), hips: world(HIPS), shoulders: world(SHOULDERS) }];
  frameMeta.s_sheep_dead = { 0: { inferred: ['hips', 'shoulders'] } };
  return { animations, frameMeta };
}

const ORDER = ['body', 'hips', 'shoulders', 'neck', 'head', 'snout', 'jaw'];
const legOrder = ['near', 'far'].flatMap((s) =>
  ['Back', 'Front'].flatMap((p) => [`${s}${p}Knee`, `${s}${p}Hoof`]),
);
const fmtPose = (pose: Pose) =>
  '{ ' +
  [...ORDER, ...legOrder]
    .filter((k) => pose[k])
    .map((k) => `"${k}": [${pose[k]![0]}, ${pose[k]![1]}]`)
    .join(', ') +
  ' }';

if (import.meta.main && process.argv.includes('--write')) {
  const path = `${import.meta.dir}/../src/rig/data/sheep.json`;
  const current = await Bun.file(path).json();
  const { animations, frameMeta } = build();
  const out: string[] = [];
  out.push('{');
  out.push('  "character": "sheep",');
  out.push('  "skeleton": "quadruped",');
  out.push('  "skeletonFor": { "s_sheep_dead": "fleeceBall" },');
  out.push('  "animations": {');
  const names = Object.keys(animations);
  names.forEach((n, j) => {
    out.push(`    "${n}": [`);
    animations[n]!.forEach((p, i) =>
      out.push(`      ${fmtPose(p)}${i < animations[n]!.length - 1 ? ',' : ''}`),
    );
    out.push(`    ]${j < names.length - 1 ? ',' : ''}`);
  });
  out.push('  },');
  out.push('  "frameMeta": {');
  const metaNames = Object.keys(frameMeta);
  metaNames.forEach((n, j) => {
    const entries = Object.entries(frameMeta[n]!);
    out.push(`    "${n}": {`);
    entries.forEach(([f, m], i) =>
      out.push(
        `      "${f}": { "inferred": ${JSON.stringify(m.inferred).replace(/,/g, ', ')}${m.scale ? `, "scale": { "head": [${m.scale.head!.join(', ')}] }` : ''} }${i < entries.length - 1 ? ',' : ''}`,
      ),
    );
    out.push(`    }${j < metaNames.length - 1 ? ',' : ''}`);
  });
  out.push('  },');
  out.push(`  "notes": ${JSON.stringify(current.notes ?? {}, null, 2).replace(/\n/g, '\n  ')}`);
  out.push('}');
  await Bun.write(path, out.join('\n') + '\n');
  console.log('wrote', path);
} else if (import.meta.main) {
  for (const sprite of ['s_sheep_run', 's_sheep_jump']) {
    for (let i = 0; i < Frame.count(sprite); i++) {
      const m = measure(sprite, i);
      const local = (p: P) => rot(sub(p, m.body), -m.angle);
      console.log(
        `== ${sprite} ${i} body${fmt(m.body)} angle ${m.angle} head n${m.head.length} c${fmt(mean(m.head))} contact${fmt(mean(m.contact))}`,
      );
      for (const [name, list] of [
        ['back', m.back],
        ['front', m.front],
      ] as const)
        for (const s of list) {
          const poly = simplify(s.line, 1.2);
          console.log(
            `  ${name} n${s.n} root${fmt(s.root)} end${fmt(s.end)} poly ${poly.map(fmt).join(' ')} | local ${poly.map((p) => fmt(local(p))).join(' ')}`,
          );
        }
    }
  }
}
