// The warrior, posed like s_skeleton_stand frame 0: a black rubber stick figure
// with an ivory skull, a broad steel sword held low in the near hand and a tall
// kite shield on the far arm.
//
// Shapes are traced from the sprite's pixels, in sprite px (+Y down; `at`
// converts). Depth (z) is this file's choice: the body stands in the z = 0
// plane, the sword hangs flat beside it on the near side, and the shield stands
// in front of the far shoulder, turned so the game camera sees its face.
//
// `head`, `sword` and `shield` are rigid groups whose origins are the skull's
// centre and the rig's swordHilt and shieldTop joints. Their meshes are built
// in model orientation, so the groups are unrotated in this pose.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, named, part, rigPose, spriteSpace, tube } from '../kit';
import type { ModelSource } from '../types';

const SPRITE = 's_skeleton_stand';
const rad = THREE.MathUtils.degToRad;
const { clamp } = THREE.MathUtils;
const { at } = spriteSpace(SPRITE);
const J = rigPose('warrior', SPRITE, 0);

/** Radius of every stick limb: the sprite's strokes are 4 px wide. */
const LIMB_R = 2;

// --- the skull --------------------------------------------------------------------
// The sprite's head is a 39 px disc (white with a 4 px black outline). The
// skull's cranium fills the disc, outline included; below the eyes it tapers,
// as in the concept, to the row of teeth that makes the bottom of the disc.
const SKULL = { x: 106.6, y: 70, r: 19.3 };
/** The turn of the face away from the game camera, toward the facing direction (+X). */
const SKULL_YAW = rad(8);
/**
 * The sprite's head is an egg leaning toward the facing direction: its top sits
 * 2 px ahead of its middle. The skull leans the same way: x shifts by this per px of height.
 */
const SKULL_LEAN = 0.1;
const skullPose = new THREE.Matrix4()
  .makeShear(0, 0, SKULL_LEAN, 0, 0, 0)
  .multiply(new THREE.Matrix4().makeRotationY(SKULL_YAW));
/**
 * The lower skull, by height from its centre: where the cheeks start to taper,
 * the gum line (with the half-width there) and the underside. `front` pushes
 * the upper jaw out past the ball, `back` tucks the back of the base in, and
 * `square` flattens the front of the jaw so the teeth stand in a shallow arc.
 */
const CHEEK = {
  top: -4.5,
  gum: -13.2,
  under: -15.2,
  gumHalf: 9.9,
  front: 1.1,
  back: 0.12,
  square: 1.5,
};
/** Each socket's angle to the side of the face axis and below the skull's equator, and its radius. */
const EYE = { side: rad(29), drop: rad(-7.5), r: 4.1 };
/** The nose hole: a small triangle, point up. */
const NOSE = { drop: rad(-28), halfWide: 1.9, up: 2.1, down: 1.5 };
const TEETH = { count: 5, pitch: 3.9, size: [3.45, 5.3, 2.7] as const, round: 0.95, top: -12.6, proud: 0.35 };
/** Multiplies the bone colour at the bottom of a recess. */
const HOLLOW = new THREE.Color(0.05, 0.034, 0.027);

/** A unit direction in the skull's own frame: +Z is the face, +Y is up. */
const skullDir = (az: number, el: number) =>
  new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));

/**
 * The skull's level cross-section at height y: its half-width, how far it
 * reaches forward and back, and how square its front half is (2 is an ellipse).
 */
function skullSection(y: number) {
  const R = SKULL.r;
  if (y >= R || y <= CHEEK.under) return null;
  const ball = Math.sqrt(R * R - y * y);
  if (y >= CHEEK.top) return { half: ball, front: ball, back: ball, power: 2 };
  // 0 at the cheek, 1 at the gum, easing in and out so the surface has no crease.
  const t = Math.min(1, (CHEEK.top - y) / (CHEEK.top - CHEEK.gum)),
    s = t * t * t * (10 - 15 * t + 6 * t * t);
  const gumBall = Math.sqrt(R * R - CHEEK.gum ** 2);
  // Below the gum the section closes into a nearly flat underside.
  const close = y < CHEEK.gum ? Math.sqrt(1 - ((CHEEK.gum - y) / (CHEEK.gum - CHEEK.under)) ** 2) : 1;
  return {
    half: (ball - (gumBall - CHEEK.gumHalf) * s) * close,
    front: (ball + CHEEK.front * s) * close,
    back: ball * (1 - CHEEK.back * s) * close,
    power: 2 + CHEEK.square * s,
  };
}
/** Negative inside the skull (before the recesses are cut), positive outside. */
function skullField(x: number, y: number, z: number) {
  const s = skullSection(y);
  if (!s) return 1;
  const n = z >= 0 ? s.power : 2;
  return (Math.abs(x / s.half) ** n + Math.abs(z / (z >= 0 ? s.front : s.back)) ** n) ** (1 / n) - 1;
}
/** The skull's surface: its distance from the centre along `d`. */
function shellRadius(d: THREE.Vector3) {
  let lo = 8,
    hi = lo;
  while (hi < SKULL.r + 4 && skullField(d.x * hi, d.y * hi, d.z * hi) < 0) {
    lo = hi;
    hi += 0.5;
  }
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (skullField(d.x * mid, d.y * mid, d.z * mid) < 0) lo = mid;
    else hi = mid;
  }
  return lo;
}
const shellPoint = (d: THREE.Vector3) => d.clone().multiplyScalar(shellRadius(d));
function shellNormal(d: THREE.Vector3): THREE.Vector3 {
  const t1 = new THREE.Vector3()
      .crossVectors(d, new THREE.Vector3(Math.abs(d.y) < 0.9 ? 0 : 1, 1, 0))
      .normalize(),
    t2 = new THREE.Vector3().crossVectors(d, t1);
  const slope = (t: THREE.Vector3) =>
    shellPoint(d.clone().addScaledVector(t, 0.006).normalize()).sub(
      shellPoint(d.clone().addScaledVector(t, -0.006).normalize()),
    );
  const n = slope(t1).cross(slope(t2)).normalize();
  return n.dot(d) < 0 ? n.negate() : n;
}

/** Flat coordinates on the skull around a direction: px east and north of it along the surface. */
function surfaceAround(centre: THREE.Vector3) {
  const east = new THREE.Vector3(centre.z, 0, -centre.x).normalize(),
    north = new THREE.Vector3().crossVectors(centre, east);
  return {
    to(d: THREE.Vector3): [number, number] {
      const px = d.dot(east),
        py = d.dot(north),
        l = Math.hypot(px, py) || 1,
        along = SKULL.r * centre.angleTo(d);
      return [(along * px) / l, (along * py) / l];
    },
    from(x: number, y: number): THREE.Vector3 {
      const along = Math.hypot(x, y);
      if (along < 1e-9) return centre.clone();
      const t = along / SKULL.r;
      return centre
        .clone()
        .multiplyScalar(Math.cos(t))
        .addScaledVector(east, (Math.sin(t) * x) / along)
        .addScaledVector(north, (Math.sin(t) * y) / along);
    },
  };
}

/** A dark recess cut into the skull, with a crisp edge. */
interface Hollow {
  centre: THREE.Vector3;
  /** Distance (px along the surface) to its edge, negative inside, at a point east and north of the centre. */
  edge: (x: number, y: number) => number;
  /** The wall and floor: how far in from the edge, how deep, how dark (0..1). The first entry is the edge itself. */
  steps: [inset: number, depth: number, dark: number][];
  floor: number;
}
const socket = (side: number): Hollow => ({
  centre: skullDir(side * EYE.side, EYE.drop),
  edge: (x, y) => Math.hypot(x, y) - EYE.r,
  // A narrow lip, a steep wall and a rounded floor.
  steps: [
    [0, 0, 0.45],
    [0.5, 0.45, 0.86],
    [0.9, 2.3, 1],
    [2, 3.5, 1],
    [3.1, 3.9, 1],
  ],
  floor: 4,
});
const HOLLOWS: Hollow[] = [
  socket(-1),
  socket(1),
  {
    centre: skullDir(0, NOSE.drop),
    edge: (x, y) =>
      Math.max(
        -y - NOSE.down,
        ((NOSE.up + NOSE.down) * Math.abs(x) + NOSE.halfWide * (y - NOSE.up)) /
          Math.hypot(NOSE.up + NOSE.down, NOSE.halfWide),
      ),
    steps: [
      [0, 0, 0.5],
      [0.45, 1.4, 1],
    ],
    floor: 1.8,
  },
];

/**
 * The skull: a ball of directions pushed out to the skull's surface, with the
 * sockets and the nose cut out of the mesh along their exact edges and closed
 * with dark cups.
 */
function skullGeometry(): THREE.BufferGeometry {
  // 1. A sphere of directions: rows by elevation, close together from the eyes
  // down to the underside, where the shape turns quickly.
  const LON = 44;
  const elevations: number[] = [90, 81, 72, 63, 54, 45, 36, 28, 21, 15];
  for (let el = 10.5; el >= -62; el -= 3.8) elevations.push(el);
  elevations.push(-69, -77, -90);
  const dirs: THREE.Vector3[] = [];
  const rows = elevations.map((el) =>
    Array.from({ length: Math.abs(el) === 90 ? 1 : LON }, (_, k) => {
      dirs.push(skullDir((k / LON) * Math.PI * 2, rad(el)));
      return dirs.length - 1;
    }),
  );
  let tris: number[][] = [];
  const outward = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return;
    const pa = dirs[a]!;
    const out = dirs[b]!.clone().sub(pa).cross(dirs[c]!.clone().sub(pa)).dot(pa) > 0;
    tris.push(out ? [a, b, c] : [a, c, b]);
  };
  for (let j = 0; j < rows.length - 1; j++) {
    const r0 = rows[j]!,
      r1 = rows[j + 1]!;
    for (let k = 0; k < LON; k++) {
      const a = r0[k % r0.length]!,
        b = r0[(k + 1) % r0.length]!,
        c = r1[k % r1.length]!,
        d = r1[(k + 1) % r1.length]!;
      outward(a, c, d);
      outward(a, d, b);
    }
  }

  // 2. Cut each recess out along its edge. New vertices land exactly on the edge.
  const rims = HOLLOWS.map((hollow) => {
    const surface = surfaceAround(hollow.centre);
    const f = (d: THREE.Vector3) => hollow.edge(...surface.to(d));
    const value = dirs.map(f);
    const made = new Map<string, number>();
    const cut = (outside: number, inside: number) => {
      const key = `${outside}:${inside}`;
      let i = made.get(key);
      if (i === undefined) {
        let lo = 0,
          hi = 1;
        const mix = (t: number) => dirs[outside]!.clone().lerp(dirs[inside]!, t).normalize();
        for (let n = 0; n < 24; n++) {
          const mid = (lo + hi) / 2;
          if (f(mix(mid)) > 0) lo = mid;
          else hi = mid;
        }
        dirs.push(mix(lo));
        i = dirs.length - 1;
        made.set(key, i);
      }
      return i;
    };
    const kept: number[][] = [];
    for (const t of tris) {
      const out = t.map((i) => value[i]! > 0);
      const count = out.filter(Boolean).length;
      if (count === 3) kept.push(t);
      else if (count === 2) {
        const k = out.indexOf(false);
        const [i, o1, o2] = [t[k]!, t[(k + 1) % 3]!, t[(k + 2) % 3]!];
        const p1 = cut(o1, i),
          p2 = cut(o2, i);
        kept.push([p1, o1, o2], [p1, o2, p2]);
      } else if (count === 1) {
        const k = out.indexOf(true);
        const [o, i1, i2] = [t[k]!, t[(k + 1) % 3]!, t[(k + 2) % 3]!];
        kept.push([o, cut(o, i1), cut(o, i2)]);
      }
    }
    tris = kept;
    // Counter-clockwise seen from outside.
    return [...made.values()]
      .map((i) => ({ i, at: surface.to(dirs[i]!) }))
      .sort((p, q) => Math.atan2(p.at[1], p.at[0]) - Math.atan2(q.at[1], q.at[0]));
  });

  // 3. The shell.
  const pos: number[] = [],
    nor: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  const add = (p: THREE.Vector3, n: THREE.Vector3 | null, dark: number) => {
    const c = new THREE.Color(1, 1, 1).lerp(HOLLOW, dark);
    pos.push(p.x, p.y, p.z);
    nor.push(n?.x ?? 0, n?.y ?? 0, n?.z ?? 0);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  const shellIndex = new Map<number, number>();
  const shell = (i: number) => {
    let v = shellIndex.get(i);
    if (v === undefined) {
      v = add(shellPoint(dirs[i]!), shellNormal(dirs[i]!), 0);
      shellIndex.set(i, v);
    }
    return v;
  };
  for (const t of tris) idx.push(shell(t[0]!), shell(t[1]!), shell(t[2]!));

  // 4. A cup under each cut: rings stepping in from the edge and down, then the floor.
  HOLLOWS.forEach((hollow, h) => {
    const rim = rims[h]!,
      n = rim.length,
      surface = surfaceAround(hollow.centre),
      first = pos.length / 3;
    const start = hollow.steps.map(([inset, depth, dark]) => {
      const s = pos.length / 3;
      for (const {
        i,
        at: [x, y],
      } of rim) {
        if (inset === 0) add(shellPoint(dirs[i]!), null, dark);
        else {
          const e = 0.01,
            gx = hollow.edge(x + e, y) - hollow.edge(x - e, y),
            gy = hollow.edge(x, y + e) - hollow.edge(x, y - e),
            g = Math.hypot(gx, gy) || 1;
          const d = surface.from(x - (gx / g) * inset, y - (gy / g) * inset);
          add(d.clone().multiplyScalar(shellRadius(d) - depth), null, dark);
        }
      }
      return s;
    });
    const floor = add(
      hollow.centre.clone().multiplyScalar(shellRadius(hollow.centre) - hollow.floor),
      null,
      hollow.steps.at(-1)![2],
    );
    const cup: number[] = [];
    for (let k = 0; k < start.length - 1; k++) {
      const a = start[k]!,
        b = start[k + 1]!;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        cup.push(a + i, a + j, b + j, a + i, b + j, b + i);
      }
    }
    for (let i = 0; i < n; i++) cup.push(start.at(-1)! + i, start.at(-1)! + ((i + 1) % n), floor);
    // Smooth normals inside the cup; its edge stays a crease against the shell.
    const P = (i: number) => new THREE.Vector3(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    const sum = Array.from({ length: pos.length / 3 - first }, () => new THREE.Vector3());
    for (let k = 0; k < cup.length; k += 3) {
      const a = P(cup[k]!),
        face = P(cup[k + 1]!)
          .sub(a)
          .cross(P(cup[k + 2]!).sub(a));
      for (let m = 0; m < 3; m++) sum[cup[k + m]! - first]!.add(face);
    }
    sum.forEach((v, i) => {
      v.normalize();
      nor.splice((first + i) * 3, 3, v.x, v.y, v.z);
    });
    idx.push(...cup);
  });

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g.applyMatrix4(skullPose);
}

/** The row of teeth: rounded blocks hanging from the gum line, around the front of the jaw. */
function teethGeometry(): THREE.BufferGeometry {
  const gum = skullSection(CHEEK.gum)!;
  /** The gum line's front arc at x. */
  const arc = (x: number) =>
    new THREE.Vector3(x, 0, gum.front * (1 - Math.abs(x / gum.half) ** gum.power) ** (1 / gum.power));
  const up = new THREE.Vector3(0, 1, 0);
  const teeth: THREE.BufferGeometry[] = [];
  for (let i = 0; i < TEETH.count; i++) {
    const x = (i - (TEETH.count - 1) / 2) * TEETH.pitch;
    const along = arc(x + 0.2)
        .sub(arc(x - 0.2))
        .normalize(),
      out = new THREE.Vector3().crossVectors(along, up);
    const g = new RoundedBoxGeometry(...TEETH.size, 1, TEETH.round);
    g.applyMatrix4(
      new THREE.Matrix4().makeBasis(along, up, out).setPosition(
        arc(x)
          .addScaledVector(out, TEETH.proud - TEETH.size[2] / 2)
          .setY(TEETH.top - TEETH.size[1] / 2),
      ),
    );
    teeth.push(g);
  }
  const g = mergeGeometries(teeth)!;
  // The skull's material reads vertex colours; the teeth are plain bone.
  g.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position!.count * 3).fill(1), 3),
  );
  return g.applyMatrix4(skullPose);
}

// --- the sword --------------------------------------------------------------------
// The drawn sword is symmetric about its own axis, which runs from the middle
// of the crossguard to the point of the blade. That axis sits ~2 px off the
// rig's swordHilt → swordTip line and 2.5° from it, so the meshes are built in
// the drawn sword's frame (s along the blade from the guard, p across it) and
// fitted into the rig-driven `sword` group.
const SWORD = {
  z: 6,
  /** The wrist joins the fist on its near side, clear of the pommel. */
  wrist: 2.5,
  guard: [64.5, 148.5] as const,
  /** Degrees below horizontal of the drawn blade, pointing back and down. */
  slope: rad(40.7),
  /** Blade corners in sprite px: both shoulders and the point. The point and the lower shoulder rest on the ground. */
  upperShoulder: [7.2, 182.4] as const,
  point: [5.6, 199.75] as const,
  lowerShoulder: [24.6, 199.75] as const,
  /** Where the blade leaves the guard (s) and its half-width there. */
  root: 1.5,
  rootHalf: 5.1,
  /** Blade section: half-thickness at the cutting edge, at the inner edge of the bevel, and at the ridge. */
  edge: 0.4,
  bevelWide: 2.8,
  bevelHigh: 1.8,
  ridge: 3,
  guardSize: [7.4, 28.4, 12] as const,
  guardRound: 3.1,
  gripR: 1.9,
  gripEnd: -15,
  pommel: -14.3,
  pommelR: 4.1,
  /** The fist on the grip: centre (s) and half-sizes along the grip, across it and in depth. */
  fist: -8.4,
  fistSize: [4.3, 4.9, 4.5] as const,
};

const swordAngle = Math.PI + SWORD.slope;
const swordOrigin = () => at(SWORD.guard[0], SWORD.guard[1], SWORD.z);
/** The drawn sword's frame → model space. */
const swordToModel = (s: number, p: number, z = 0) =>
  new THREE.Vector3(s, p, z).applyAxisAngle(new THREE.Vector3(0, 0, 1), swordAngle).add(swordOrigin());
/** Sprite px → (s, p) in the drawn sword's frame. */
const swordLocal = (x: number, y: number) => {
  const d = at(x, y)
    .sub(swordOrigin().setZ(0))
    .applyAxisAngle(new THREE.Vector3(0, 0, 1), -swordAngle);
  return new THREE.Vector2(d.x, d.y);
};

/** Move each corner of a convex, counter-clockwise polygon inward by `d`. */
function inset(poly: THREE.Vector2[], d: number): THREE.Vector2[] {
  const n = poly.length;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n]!,
      b = poly[(i + 1) % n]!;
    const e1 = p.clone().sub(a).normalize(),
      e2 = b.clone().sub(p).normalize();
    const n1 = new THREE.Vector2(-e1.y, e1.x),
      n2 = new THREE.Vector2(-e2.y, e2.x);
    return p.clone().add(n1.add(n2).multiplyScalar(d / (1 + n1.dot(n2))));
  });
}

/** Flat-shaded geometry from a list of triangles. */
function facets(triangles: THREE.Vector3[][]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry().setFromPoints(triangles.flat());
  g.computeVertexNormals();
  return g;
}

/**
 * The blade: a flat diamond section with a ridge down the middle and a broad
 * bevel along the edges, widening to two shoulders and a short point.
 */
function bladeGeometry(): THREE.BufferGeometry {
  const a = swordLocal(...SWORD.upperShoulder),
    tip = swordLocal(...SWORD.point),
    b = swordLocal(...SWORD.lowerShoulder);
  // Counter-clockwise seen from +Z: the side with negative p first.
  const [lo, hi] = a.y < b.y ? [a, b] : [b, a];
  const outer = [
    new THREE.Vector2(SWORD.root, -SWORD.rootHalf),
    lo!,
    tip,
    hi!,
    new THREE.Vector2(SWORD.root, SWORD.rootHalf),
  ];
  const inner = inset(outer, SWORD.bevelWide);
  const ridge = [
    new THREE.Vector2(SWORD.root, 0),
    new THREE.Vector2((lo!.x + hi!.x) / 2, (lo!.y + hi!.y) / 2),
  ];
  const tris: THREE.Vector3[][] = [];
  for (const side of [1, -1]) {
    const v = (p: THREE.Vector2, z: number) => new THREE.Vector3(p.x, p.y, z * side);
    const o = outer.map((p) => v(p, SWORD.edge)),
      i = inner.map((p) => v(p, SWORD.bevelHigh)),
      r = ridge.map((p) => v(p, SWORD.ridge));
    const face = (...p: THREE.Vector3[]) => {
      for (let k = 1; k < p.length - 1; k++)
        tris.push(side > 0 ? [p[0]!, p[k]!, p[k + 1]!] : [p[0]!, p[k + 1]!, p[k]!]);
    };
    for (let k = 0; k < 5; k++) face(o[k]!, o[(k + 1) % 5]!, i[(k + 1) % 5]!, i[k]!);
    face(i[0]!, i[1]!, r[1]!, r[0]!);
    face(i[1]!, i[2]!, r[1]!);
    face(i[2]!, i[3]!, r[1]!);
    face(i[3]!, i[4]!, r[0]!, r[1]!);
    face(i[4]!, i[0]!, r[0]!);
  }
  // The cutting edge itself: a narrow flat between the two sides.
  for (let k = 0; k < 5; k++) {
    const p = outer[k]!,
      q = outer[(k + 1) % 5]!;
    const p1 = new THREE.Vector3(p.x, p.y, SWORD.edge),
      p0 = new THREE.Vector3(p.x, p.y, -SWORD.edge),
      q1 = new THREE.Vector3(q.x, q.y, SWORD.edge),
      q0 = new THREE.Vector3(q.x, q.y, -SWORD.edge);
    tris.push([p1, p0, q0], [p1, q0, q1]);
  }
  return facets(tris);
}

// --- the shield -------------------------------------------------------------------
// A gently curved plate with a raised rim. Its group sits on the rig's
// shieldTop joint with −Y along the shieldTop → shieldTip axis, and is turned
// about that axis so the plate faces between the game camera and the facing
// direction. Plate coordinates: u across, v up the axis, w out of the face.
const SHIELD = {
  /** Depth of the shieldTop joint. */
  z: -12,
  /** The plate's turn away from the game camera, toward the facing direction. */
  yaw: rad(28),
  thick: 3.6,
  rimHigh: 1.9,
  rimWide: 4.3,
  bevel: 1.9,
  chamfer: 1,
  /** The plate bows out toward its face: its edges sit this far behind its middle. */
  sag: 4.5,
  halfWidth: 24.5,
  /** Sprite px the mesh fans out from. */
  centre: [129.5, 122] as const,
  /** The grip bar on the back, and how far it stands off the plate. */
  gripOff: 3.4,
  gripHalf: 6.5,
  gripR: 1.1,
  fistR: 3.3,
  /** How far behind the plate's back the elbow passes. */
  elbowOff: 4.6,
};
/**
 * The shield's outline as the game camera sees it, in sprite px, clockwise from
 * the top-left corner: flat top, a swoop up to two horns with a notch between
 * them, the long far edge, the bottom point and the near edge. The plate's
 * thickness widens every outward corner in this view by about 3 px, so the
 * point is drawn as one corner and the horns are narrower than they look.
 */
const SHIELD_OUTLINE: [number, number][] = [
  [113.8, 99.5],
  [125.5, 99.3],
  [129, 97.9],
  [131.6, 95.4],
  [133.4, 91.6],
  [134.5, 87.2],
  [139.2, 87.2],
  [141.5, 93.2],
  [143.6, 84.3],
  [149, 84.3],
  [149, 108],
  [147.4, 122],
  [145, 134],
  [143, 146],
  [140.5, 157],
  [138, 167.5],
  [135, 176],
  [131.6, 184],
  [128.6, 192],
  [123.6, 199.6],
  [121.4, 191],
  [119.3, 184.5],
  [117.3, 178.5],
  [115.3, 171.5],
  [113.8, 167],
  [112.7, 160],
  [111.8, 152],
  [111.1, 146.5],
  [111.1, 114],
  [111.9, 104.5],
  [112.8, 101.5],
];

const shieldAxis = J.shieldTip!.clone().sub(J.shieldTop!);
/** The rotation about Z that lays −Y along the rig's shieldTop → shieldTip axis. */
const SHIELD_TILT = Math.atan2(shieldAxis.x, -shieldAxis.y);
const shieldEuler = new THREE.Euler(0, SHIELD.yaw, SHIELD_TILT, 'ZYX');
const shieldOrigin = () => J.shieldTop!.clone().setZ(SHIELD.z);
const bulge = (u: number) => -SHIELD.sag * (u / SHIELD.halfWidth) ** 2;
/** Plate coordinates → model space. */
const shieldToModel = (p: THREE.Vector3) => p.clone().applyEuler(shieldEuler).add(shieldOrigin());
/**
 * The plate point that the game camera sees at sprite pixel (x, y), on the
 * layer `w` of the plate (0 is the face, negative is behind it).
 */
function shieldLocal(x: number, y: number, w: number): THREE.Vector3 {
  const d = at(x, y).sub(J.shieldTop!);
  const ct = Math.cos(SHIELD_TILT),
    st = Math.sin(SHIELD_TILT),
    cy = Math.cos(SHIELD.yaw),
    sy = Math.sin(SHIELD.yaw);
  const across = ct * d.x + st * d.y,
    v = -st * d.x + ct * d.y;
  let u = across / cy;
  for (let i = 0; i < 10; i++) u = (across - (w + bulge(u)) * sy) / cy;
  return new THREE.Vector3(u, v, w + bulge(u));
}

/**
 * The outline in plate coordinates, counter-clockwise. The plate is thick and
 * turned, so the camera sees its back edge on the near side and its front edge
 * on the far side; each point is placed on the layer that makes the silhouette.
 */
function shieldOutline(spacing = 2.9): THREE.Vector2[] {
  const target: THREE.Vector2[] = [];
  const n = SHIELD_OUTLINE.length;
  for (let i = 0; i < n; i++) {
    const a = new THREE.Vector2(...SHIELD_OUTLINE[i]!),
      b = new THREE.Vector2(...SHIELD_OUTLINE[(i + 1) % n]!);
    const steps = Math.max(1, Math.round(a.distanceTo(b) / spacing));
    for (let k = 0; k < steps; k++) target.push(a.clone().lerp(b, k / steps));
  }
  const m = target.length;
  /** How wide the plate's edge looks from the game camera. */
  const front = SHIELD.rimHigh - SHIELD.chamfer,
    back = SHIELD.thick - SHIELD.chamfer,
    seen = (front + back) * Math.sin(SHIELD.yaw);
  const out = target.map((p, i) => {
    const before = p
        .clone()
        .sub(target[(i + m - 1) % m]!)
        .normalize(),
      after = target[(i + 1) % m]!.clone().sub(p).normalize();
    // Clockwise on screen with +Y down: the outward normal's x is the travel's y.
    let facing = clamp(((before.y + after.y) / 2) * 3, -1, 1);
    // Where the shape is narrower than the thickness looks from here (toward the
    // bottom point), ease the correction off so the two edges cannot cross.
    let chord = Infinity;
    for (let j = 0; j < m; j++) {
      const a = target[j]!,
        b = target[(j + 1) % m]!;
      if (j === i || (j + 1) % m === i || a.y === b.y || (a.y - p.y) * (b.y - p.y) > 0) continue;
      const reachX = (a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x) - p.x) * -Math.sign(facing);
      if (reachX > 0.01) chord = Math.min(chord, reachX);
    }
    facing *= clamp((chord - 0.5) / seen, 0, 1);
    const l = shieldLocal(p.x, p.y, facing > 0 ? facing * front : facing * back);
    return new THREE.Vector2(l.x, l.y);
  });
  return out.reverse();
}

function distanceToSegment(p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) {
  const abx = b.x - a.x,
    aby = b.y - a.y;
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby || 1), 0, 1);
  return Math.hypot(p.x - a.x - abx * t, p.y - a.y - aby * t);
}

/**
 * The plate and its rim in one mesh. Every outline point gets a ray to the
 * centre; rings of vertices sit on those rays where the profile changes: the
 * chamfered edge, the flat top of the rim, the bevel down to the face.
 */
function shieldGeometry(): THREE.BufferGeometry {
  const outline = shieldOutline();
  const N = outline.length;
  const c3 = shieldLocal(SHIELD.centre[0], SHIELD.centre[1], 0);
  const C = new THREE.Vector2(c3.x, c3.y);
  const depth = (p: THREE.Vector2) => {
    let best = Infinity;
    for (let i = 0; i < N; i++)
      best = Math.min(best, distanceToSegment(p, outline[i]!, outline[(i + 1) % N]!));
    return best;
  };
  /** The direction into the plate at outline point i: between the normals of its two edges. */
  const inward = outline.map((p, i) => {
    const e1 = p
        .clone()
        .sub(outline[(i + N - 1) % N]!)
        .normalize(),
      e2 = outline[(i + 1) % N]!.clone().sub(p).normalize();
    const n = new THREE.Vector2(-e1.y - e2.y, e1.x + e2.x);
    return n.lengthSq() > 1e-6 ? n.normalize() : new THREE.Vector2(-e1.y, e1.x);
  });
  /**
   * The point reached by walking from outline point i into the plate until it is
   * `d` deep. A horn is narrower than the rim, so the walk meets its middle line
   * first; from there it follows the middle line down into the plate.
   */
  const reach = (i: number, d: number) => {
    const step = 0.15,
      p = outline[i]!.clone();
    let here = 0;
    const settle = (from: THREE.Vector2, to: THREE.Vector2) => {
      let lo = 0,
        hi = 1;
      for (let j = 0; j < 10; j++) {
        const mid = (lo + hi) / 2;
        if (depth(from.clone().lerp(to, mid)) >= d) hi = mid;
        else lo = mid;
      }
      return from.clone().lerp(to, hi);
    };
    // Straight in, while that keeps getting deeper.
    for (let n = 0; n < 400; n++) {
      const next = p.clone().addScaledVector(inward[i]!, step),
        deep = depth(next);
      if (deep >= d) return settle(p, next);
      if (deep < here) break;
      p.copy(next);
      here = deep;
    }
    // Then uphill on the depth, whichever way that is.
    for (let n = 0; n < 400; n++) {
      let best: THREE.Vector2 | null = null,
        bestDepth = here;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2,
          next = new THREE.Vector2(p.x + Math.cos(a) * step, p.y + Math.sin(a) * step),
          deep = depth(next);
        if (deep > bestDepth) {
          best = next;
          bestDepth = deep;
        }
      }
      if (!best) break;
      if (bestDepth >= d) return settle(p, best);
      p.copy(best);
      here = bestDepth;
    }
    return p;
  };
  const { thick, rimHigh, rimWide, bevel, chamfer } = SHIELD;
  const pChamfer = outline.map((_, i) => reach(i, chamfer)),
    pRim = outline.map((_, i) => reach(i, rimWide)),
    pFace = outline.map((_, i) => reach(i, rimWide + bevel));
  const toCentre = (from: THREE.Vector2[], f: number) => (i: number) => C.clone().lerp(from[i]!, f);

  const pos: number[] = [],
    idx: number[] = [];
  const ring = (p: (i: number) => THREE.Vector2, w: number) => {
    const start = pos.length / 3;
    for (let i = 0; i < N; i++) {
      const q = p(i);
      pos.push(q.x, q.y, w + bulge(q.x));
    }
    return start;
  };
  const point = (w: number) => {
    pos.push(C.x, C.y, w + bulge(C.x));
    return pos.length / 3 - 1;
  };
  /** Quads between two rings; `front` faces +w when ring a is the outer one. */
  const band = (a: number, b: number, front: boolean) => {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (front) idx.push(a + i, a + j, b + j, a + i, b + j, b + i);
      else idx.push(a + i, b + j, a + j, a + i, b + i, b + j);
    }
  };
  const fan = (a: number, centre: number, front: boolean) => {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (front) idx.push(a + i, a + j, centre);
      else idx.push(a + i, centre, a + j);
    }
  };
  // Front: edge chamfer, rim top, bevel, then the face in to the centre.
  const front = [
    ring((i) => outline[i]!, rimHigh - chamfer),
    ring((i) => pChamfer[i]!, rimHigh),
    ring((i) => pRim[i]!, rimHigh),
    ring((i) => pFace[i]!, 0),
    ring(toCentre(pFace, 0.68), 0),
    ring(toCentre(pFace, 0.36), 0),
  ];
  for (let k = 0; k < front.length - 1; k++) band(front[k]!, front[k + 1]!, true);
  fan(front.at(-1)!, point(0), true);
  // Back: flat behind the face.
  const back = [
    ring((i) => outline[i]!, -thick + chamfer),
    ring((i) => pChamfer[i]!, -thick),
    ring(toCentre(pChamfer, 0.5), -thick),
  ];
  for (let k = 0; k < back.length - 1; k++) band(back[k]!, back[k + 1]!, false);
  fan(back.at(-1)!, point(-thick), false);
  // The edge wall. Seen from outside, front → back runs clockwise.
  band(back[0]!, front[0]!, true);

  // Rings that meet on a horn's middle line leave triangles with no area: drop them.
  const P = (i: number) => new THREE.Vector3(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
  const solid: number[] = [];
  for (let k = 0; k < idx.length; k += 3) {
    const a = P(idx[k]!);
    const area = P(idx[k + 1]!)
      .sub(a)
      .cross(P(idx[k + 2]!).sub(a))
      .length();
    if (area > 1e-3) solid.push(idx[k]!, idx[k + 1]!, idx[k + 2]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(solid);
  return toCreasedNormals(g, rad(30));
}

/** A sphere with a triangle count that suits a fist or a pommel, optionally squashed per axis. */
const orbGeometry = (radius: number, scale: readonly [number, number, number] = [1, 1, 1]) =>
  new THREE.SphereGeometry(radius, 16, 10).scale(...scale);

// --- depth ------------------------------------------------------------------------
const spritePx = (p: THREE.Vector3) => [p.x + 100, 200 - p.y] as const;
/** The far hand on the shield's grip and the far elbow behind its top edge, in plate coordinates. */
const gripLocal = () => shieldLocal(...spritePx(J.farHand!), -SHIELD.thick - SHIELD.gripOff);
const elbowLocal = () => shieldLocal(...spritePx(J.farElbow!), -SHIELD.thick - SHIELD.elbowOff);
const tenth = (v: number) => Math.round(v * 10) / 10;

/** How far each rig joint sits toward the game camera. */
const DEPTH: Record<string, number> = {
  head: 0,
  neck: 0,
  chest: 0,
  spine: 0,
  pelvis: 0,
  nearElbow: 4.5,
  nearHand: SWORD.z + SWORD.wrist,
  swordHilt: SWORD.z,
  swordTip: SWORD.z,
  farElbow: tenth(shieldToModel(elbowLocal()).z),
  farHand: tenth(shieldToModel(gripLocal()).z),
  shieldTop: SHIELD.z,
  shieldTip: SHIELD.z,
  nearKnee: 2.5,
  nearFoot: 4,
  farKnee: -2.5,
  farFoot: -4,
};
const joint = (id: string) => J[id]!.clone().setZ(DEPTH[id] ?? 0);

const model: ModelSource = {
  status: 'ready',
  faceAz: 8,
  notes: [
    'The skull looks at the game camera, turned 8° toward the facing direction: that is where the sprite and the object render put both sockets. The turnaround turns it further.',
    'The cranium fills the sprite’s head disc, black outline included. Below the eyes it tapers to the row of teeth, as in the concept, so the disc’s two lower corners stay empty (2 to 4 px).',
    'The sockets are 8 px across, between the sprite’s 5 px eyes and the concept’s. The nose hole is the concept’s; the sprite has none.',
    'The head leans 2 px toward the facing direction at the top, like the sprite’s egg-shaped head.',
    'The shield is turned 28° from the game camera toward the facing direction, so it also has width from the front. The turnaround has it facing fully forward, which would be edge-on in the game view.',
    'The sprite draws the shield’s top right as one stepped block. The model has the concept’s two horns with a notch, which leaves a small gap in the sprite’s silhouette there.',
    'The far arm hooks over the shield’s top edge and runs down its back to a grip bar. The forearm, the hand and the grip are hidden in the sprite, so they are a guess.',
    'The dark blob at the sprite’s hilt is a black fist on the grip with a steel pommel behind it. The concept reads it as one steel ball and shows no hand.',
    'The blade lies flat, 6 px to the near side. It widens toward the point as drawn; the point and one shoulder rest on the ground, where the frame cuts the sprite’s blade off.',
    'The drawn sword sits about 2 px off the rig’s swordHilt to swordTip line and 2.5° from it. The model follows the drawing.',
    'Limbs are 4 px thick like the sprite’s strokes, thinner than in the renders. They follow the strokes, so the far knee joint is 1.5 px off its limb’s centreline, still inside the limb.',
    'The sword and shield groups sit on the swordHilt and shieldTop joints and are unrotated in this pose.',
    'Steel reads darker than the concept on the shield’s broad face under the preview lights. The palette’s steel is used unchanged.',
  ],
  jointDepth: DEPTH,
  build() {
    const rubber = mat.rubber(),
      bone = mat.bone(),
      steel = mat.steel(),
      steelDark = mat.steelDark();
    // The sockets, nose and mouth are darkened per vertex.
    bone.vertexColors = true;
    const limb = (name: string, points: THREE.Vector3[], radius: number | ((t: number) => number) = LIMB_R) =>
      tube(name, points, radius, rubber, { segments: 16, radialSegments: 10 });
    const mesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) =>
      named(name, new THREE.Mesh(geometry, material));

    // --- head: a group on the skull's centre; the turn of the face is in the meshes
    const head = part('head', mesh('skull', skullGeometry(), bone), mesh('teeth', teethGeometry(), bone));
    head.position.copy(at(SKULL.x, SKULL.y, 0));

    // --- body: the spine runs up into the skull and widens into the hips
    const torso = limb(
      'torso',
      [
        joint('chest'),
        at(93.6, 92.5),
        at(91.4, 100.5),
        joint('spine'),
        at(90, 115),
        at(90.1, 122),
        at(91, 129),
        at(91.9, 137),
      ],
      (t) => LIMB_R + 2 * clamp((t - 0.7) / 0.3, 0, 1) ** 1.2,
    );
    const nearLeg = limb('nearLeg', [
      joint('pelvis'),
      at(94.6, 141.5, 0.5),
      at(97.4, 152, 1.4),
      joint('nearKnee'),
      at(102.9, 183, 3.3),
      at(105.3, 198, 4),
    ]);
    const farLeg = limb('farLeg', [
      joint('pelvis'),
      at(90.3, 143, -0.6),
      at(90.9, 158, -1.9),
      at(89.6, 167.5, -2.5),
      at(88.3, 178, -3.1),
      at(86.5, 190, -3.7),
      at(84.9, 198, -4),
    ]);

    // --- sword arm: the fist closes around the grip
    const nearArm = part(
      'nearArm',
      limb('nearArmRod', [
        joint('chest'),
        at(93, 89.7, 1),
        at(88.2, 96.5, 2),
        at(82.6, 107, 3.3),
        joint('nearElbow'),
        at(75.3, 127.5, 6.3),
        at(73.6, 134.5, 7.6),
        joint('nearHand'),
      ]),
      mesh(
        'nearHand',
        orbGeometry(1, SWORD.fistSize)
          .rotateZ(swordAngle)
          .translate(...swordToModel(SWORD.fist, 0).toArray()),
        rubber,
      ),
    );

    // --- sword: a rigid group on the rig's swordHilt joint. The meshes are in
    // model orientation, so the group is unrotated in this pose.
    const hilt = joint('swordHilt');
    const drawn = new THREE.Matrix4().makeRotationZ(swordAngle).setPosition(swordOrigin().sub(hilt));
    const inSword = (g: THREE.BufferGeometry) => g.applyMatrix4(drawn);
    const sword = part(
      'sword',
      mesh('blade', inSword(bladeGeometry()), steel),
      mesh('crossguard', inSword(new RoundedBoxGeometry(...SWORD.guardSize, 3, SWORD.guardRound)), steel),
      mesh(
        'grip',
        inSword(
          new THREE.CylinderGeometry(SWORD.gripR, SWORD.gripR, -SWORD.gripEnd, 10)
            .rotateZ(Math.PI / 2)
            .translate(SWORD.gripEnd / 2, 0, 0),
        ),
        steelDark,
      ),
      mesh('pommel', inSword(orbGeometry(SWORD.pommelR).translate(SWORD.pommel, 0, 0)), steel),
    );
    sword.position.copy(hilt);

    // --- shield arm: over the top edge and down the back of the plate to the grip
    const elbow = shieldToModel(elbowLocal()),
      hand = shieldToModel(gripLocal());
    const farArm = part(
      'farArm',
      limb('farArmRod', [
        joint('chest'),
        at(104.8, 89, elbow.z * 0.25),
        at(110.2, 92.9, elbow.z * 0.55),
        elbow,
        elbow.clone().lerp(hand, 0.5),
        hand,
      ]),
      mesh('farHand', orbGeometry(SHIELD.fistR).translate(...hand.toArray()), rubber),
    );

    // --- shield: a rigid group on the rig's shieldTop joint, unrotated in this pose
    const turned = new THREE.Matrix4().makeRotationFromEuler(shieldEuler);
    const g = gripLocal(),
      onBack = (v: number) => new THREE.Vector3(g.x, g.y + v, bulge(g.x) - SHIELD.thick + 0.4),
      offBack = (v: number) => new THREE.Vector3(g.x, g.y + v, g.z);
    const shield = part(
      'shield',
      mesh('plate', shieldGeometry().applyMatrix4(turned), steel),
      tube(
        'handle',
        [
          onBack(SHIELD.gripHalf + 1.5),
          offBack(SHIELD.gripHalf),
          offBack(-SHIELD.gripHalf),
          onBack(-SHIELD.gripHalf - 1.5),
        ].map((p) => p.applyMatrix4(turned)),
        SHIELD.gripR,
        steelDark,
        { segments: 8, radialSegments: 6 },
      ),
    );
    shield.position.copy(shieldOrigin());

    return part('warrior', head, torso, nearArm, farArm, nearLeg, farLeg, sword, shield);
  },
};

export default model;
