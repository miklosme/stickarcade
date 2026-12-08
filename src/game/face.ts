// The stickman's face: which expression he wears and where he looks. Rendering only: the
// `FaceDirector` reads the `Game` state each frame, the way the music director does, and changes
// nothing in it. `src/game/cast-face.ts` moves the model's eye parts to the pose it gives.
// RENDERING.md, "The stickman's face", has the design.
//
// He is a grumpy man who wants the monsters to leave him alone. The face has two eyes and nothing
// else, so an expression is the shape of the lids, how much of the pupils shows and, for a few, a
// mark in place of each eye. The expressions are those of the sheet
// concept-art/renders/06-charsheets/charsheet-stickman-faces.webp.
import { clamp, GROUND } from './assets';
import { isEnemy, type Actor, type EnemyKind, type Game } from './engine';

/** A shape that stands in for an eye. `wide` is the alarmed eye: a raised brow over a whole pupil. */
export type Mark = 'cross' | 'chevron' | 'spiral' | 'wide';

/** One eye. Lengths are game pixels on the face ball, angles degrees. */
export interface Eye {
  /** Tilt of the lid: positive lowers its inner end (a frown), negative its outer end (a droop). */
  tilt: number;
  /** How far the lid is raised above its rest height. */
  dy: number;
  /** Length and thickness of the lid; 9 and 2 at rest. */
  len: number;
  thick: number;
  /** Size of the pupil; 1 at rest, 0 hides it (a blink). */
  pupil: number;
  /** How far the pupil is pushed up behind the lid, which leaves a sliver. */
  sink: number;
  /** The mark shown in place of the lid and the pupil, or null. */
  mark: Mark | null;
}

export interface FacePose {
  near: Eye;
  far: Eye;
  /** The face ball turned inside the shell, degrees: toward where he faces, and up. */
  yaw: number;
  pitch: number;
  /** The pupils slid along the lids toward where he faces, game pixels. */
  slide: number;
}

const eye = (e: Partial<Eye> = {}): Eye => ({
  tilt: 0,
  dy: 0,
  len: 9,
  thick: 2,
  pupil: 1,
  sink: 0,
  mark: null,
  ...e,
});
const both = (e: Partial<Eye>): [Eye, Eye] => [eye(e), eye(e)];

export type Expression =
  | 'deadpan'
  | 'annoyed'
  | 'angry'
  | 'furious'
  | 'alarmed'
  | 'wince'
  | 'dizzy'
  | 'dead'
  | 'unimpressed'
  | 'strain';

/** The near eye (toward the camera, behind him on screen) and the far eye (ahead of him). */
export const EXPRESSIONS: Record<Expression, [near: Eye, far: Eye]> = {
  deadpan: both({}),
  annoyed: both({ tilt: 16 }),
  angry: both({ tilt: 26, len: 10 }),
  // the pupils are larger than at rest: the steep lids would hide small ones
  furious: both({ tilt: 38, len: 10.5, thick: 2.2, pupil: 1.2 }),
  alarmed: both({ mark: 'wide' }),
  wince: both({ mark: 'chevron' }),
  dizzy: both({ mark: 'spiral' }),
  dead: both({ mark: 'cross' }),
  // heavy lids: long thick bars set low, with only a sliver of pupil under them
  unimpressed: both({ dy: -1.5, len: 11.5, thick: 3.4, pupil: 1.05 }),
  strain: [eye({ mark: 'chevron' }), eye({ tilt: 26, len: 10 })],
};

export const REST_FACE: FacePose = { near: eye(), far: eye(), yaw: 0, pitch: 0, slide: 0 };

/** An expression as a pose, with the face turned `yaw` toward where he faces and `pitch` up. */
export function poseOf(expression: Expression, yaw = 0, pitch = 0): FacePose {
  const [near, far] = EXPRESSIONS[expression];
  return {
    near: { ...near },
    far: { ...far },
    yaw,
    pitch,
    slide: clamp(yaw / GAZE_YAW_AHEAD, -1, 1) * GAZE_SLIDE,
  };
}

/** The death animation's face: he winces as he is struck, then the eyes are crosses. */
export const deathFace = (frame: number) => poseOf(frame < 3 ? 'wince' : 'dead');

/**
 * Dev, for `bun run game:shot`: a staged still names the face of a stickman by its actor's id, and
 * a new still raises `epoch`, which makes the director forget the still before it.
 */
export const staged = { epoch: 0, faces: new Map<number, FacePose>() };

/**
 * The face ball turns at most this far to follow something, and the pupils slide this far. The
 * face already shows a little ahead of the camera, so it turns less far ahead than behind: further,
 * and the far eye leaves the opening of the shell.
 */
export const GAZE_YAW = 22;
export const GAZE_YAW_AHEAD = 11;
export const GAZE_PITCH = 14;
export const GAZE_SLIDE = 2.6;
/** A thing this far to the side takes the whole turn. */
const GAZE_REACH = 170;
/** He keeps looking at one enemy until another is this much nearer. */
const GAZE_STICK = 40;
/** How far ahead of him a punch or a kick can change a thing: its reach, and the step of what walks into it. */
const REACH = 130;
/** A thing this far behind him can still overlap the strike. */
const BEHIND = 30;
/** He is annoyed this long after a punch or a kick that hit nothing. */
const ANNOYED = 30;
/** Ticks (30 a second). */
const WINCE = 8;
const DIZZY = 24;
const ALARM = 14;
/** He stays angry this long after a punch or a kick. */
const TEMPER = 18;
const BLINK = 3;
/** The combo at which he is furious; the bonus power-up does it too. */
const FURIOUS_COMBO = 4;
/** The hit frames of the kick (PORTING.md: the kick lands on frame 4). */
const KICK_STRAIN: [number, number] = [4, 7];

/** A repeatable number in 0..1 for the n-th blink. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const NUMERIC = ['tilt', 'dy', 'len', 'thick', 'pupil', 'sink'] as const;

type Watched = Pick<
  Game,
  | 'actors'
  | 'player'
  | 'mode'
  | 'paused'
  | 'shake'
  | 'shield'
  | 'bonus'
  | 'combo'
  | 'viewX'
  | 'width'
  | 'tickCount'
>;

export class FaceDirector {
  /** The expression he is wearing, before the blink and the easing. */
  expression: Expression = 'deadpan';
  private pose: FacePose = structuredClone(REST_FACE);
  private fresh = true;
  private epoch = 0;
  private now = 0;
  private lastTick = -1;
  private lastMode: Game['mode'] | null = null;
  private shake = 0;
  private winceUntil = -1;
  private dizzyUntil = -1;
  private alarmUntil = -1;
  private annoyedUntil = -1;
  /** The attack in progress: the player's frame, whether it has hit, and what it can still hit. */
  private swing: {
    frame: number;
    hit: boolean;
    things: Map<Actor, { x: number; state: string }>;
  } | null = null;
  private temperUntil = -1;
  private seen = new Set<EnemyKind>();
  private target: Actor | null = null;
  private blinks = 0;
  private nextBlink = 40;

  private reset(g: Watched) {
    this.winceUntil = this.dizzyUntil = this.alarmUntil = this.annoyedUntil = this.temperUntil = -1;
    this.swing = null;
    this.seen.clear();
    this.target = null;
    this.shake = g.shake;
    this.fresh = true;
  }

  /** Read the game and return the face for this frame. Call once a frame. */
  update(g: Watched): FacePose {
    const dt = this.lastTick < 0 || g.paused ? 0 : clamp(g.tickCount - this.lastTick, 0, 8);
    this.lastTick = g.tickCount;
    this.now += dt;
    if (staged.epoch !== this.epoch) {
      // a new still: nothing of the one before it stays, the blink's clock included
      this.epoch = staged.epoch;
      this.lastMode = null;
      this.now = 0;
      this.blinks = 0;
      this.nextBlink = 40;
      this.lastTick = g.tickCount;
    }
    if (g.mode !== this.lastMode) {
      // a new run starts with a clean slate; so does the menu
      if (g.mode === 'playing' || g.mode === 'menu') this.reset(g);
      this.lastMode = g.mode;
    }
    const now = this.now,
      p = g.player;

    // --- what happened to him
    if (g.mode === 'playing') {
      // `Game.damage` starts the screen shake, also in the tutorial, where no life is lost; nothing
      // else raises it
      if (g.shake > this.shake) {
        this.winceUntil = now + WINCE;
        this.dizzyUntil = now + WINCE + DIZZY;
      }
    }
    this.shake = g.shake;
    const attacking = p.alive && (p.action === 'punch' || p.action === 'kick');
    if (attacking) this.temperUntil = now + TEMPER;
    // A punch or a kick that hit nothing annoys him. The game does not say whether one landed, so
    // the things within his reach are watched from its first frame to its end: an enemy killed, a
    // crate kicked or broken, the saw wheel or a sheepball sent rolling. What changes further off
    // or behind him (a rolling saw's kill) is not his doing.
    const stateOf = (e: Actor) => (isEnemy(e) ? `${e.alive}` : `${e.alive}${e.kicked}${!!e.vx}`);
    if (this.swing)
      for (const [e, was] of this.swing.things)
        if (stateOf(e) !== was.state) {
          const ahead = (was.x - p.x) * (Math.sign(p.sx) || 1);
          if (ahead > -BEHIND && ahead < REACH) this.swing.hit = true;
          this.swing.things.delete(e);
        } else was.x = e.x;
    // a queued attack starts on the tick the one before it ends: the frame falls back
    const ended = this.swing && (!attacking || p.frame < this.swing.frame);
    if (ended) {
      if (g.mode === 'playing' && p.alive && !this.swing!.hit) {
        this.annoyedUntil = now + ANNOYED;
        this.temperUntil = -1;
      } else this.annoyedUntil = -1;
      this.swing = null;
    }
    if (attacking) {
      this.swing ??= {
        frame: p.frame,
        hit: false,
        things: new Map(
          g.actors
            .filter((e) => e.alive && (isEnemy(e) || ['box', 'wheel', 'sheepball'].includes(e.kind)))
            .map((e) => [e, { x: e.x, state: stateOf(e) }]),
        ),
      };
      this.swing.frame = p.frame;
    }

    // --- what he sees
    const facing = Math.sign(p.sx) || 1;
    const onScreen = (e: Actor) => e.x > g.viewX - 20 && e.x < g.viewX + g.width + 20;
    const enemies = g.actors.filter((e) => e.alive && e.visible && isEnemy(e) && onScreen(e));
    for (const e of enemies)
      if (!this.seen.has(e.kind as EnemyKind)) {
        // the first of each kind of monster startles him
        this.seen.add(e.kind as EnemyKind);
        // (not one that is there when he first looks: a still of `game:shot` stops the clock)
        if (g.mode === 'playing' && !this.fresh) this.alarmUntil = now + ALARM;
      }
    const away = (e: Actor) => Math.abs(e.x - p.x);
    let nearest: Actor | null = null;
    for (const e of enemies) if (!nearest || away(e) < away(nearest)) nearest = e;
    if (!this.target || !enemies.includes(this.target)) this.target = nearest;
    else if (nearest && away(nearest) + GAZE_STICK < away(this.target)) this.target = nearest;
    // a crate falling near him draws his eyes up
    const crate = g.actors.find(
      (e) => e.alive && e.kind === 'box' && e.vy > 0 && e.y < GROUND - 90 && away(e) < 130,
    );
    const looksAt = crate ?? this.target;

    // --- the expression
    // (the death animation has its own face: `deathFace`)
    const shape: Expression =
      !p.alive || g.mode !== 'playing'
        ? 'deadpan'
        : now < this.winceUntil
          ? 'wince'
          : now < this.dizzyUntil
            ? 'dizzy'
            : now < this.alarmUntil
              ? 'alarmed'
              : p.action === 'kick' && p.frame >= KICK_STRAIN[0] && p.frame < KICK_STRAIN[1]
                ? 'strain'
                : g.bonus > 0 || g.combo >= FURIOUS_COMBO
                  ? 'furious'
                  : attacking
                    ? 'angry'
                    : now < this.annoyedUntil
                      ? 'annoyed'
                      : now < this.temperUntil
                        ? 'angry'
                        : g.shield > 0
                          ? 'unimpressed'
                          : 'deadpan';
    this.expression = shape;
    const [near, far] = EXPRESSIONS[shape];

    // --- the gaze: the ball turns toward the thing, and the pupils slide the last bit
    let yaw = 0,
      pitch = 0;
    if (looksAt && p.alive && g.mode === 'playing') {
      const side = clamp(((looksAt.x - p.x) * facing) / GAZE_REACH, -1, 1);
      yaw = side * (side > 0 ? GAZE_YAW_AHEAD : GAZE_YAW);
      if (looksAt === crate) pitch = GAZE_PITCH * (1 - Math.abs(side) * 0.5);
    }
    // the punch moves the head out of the arm's way (src/anim/stickman.ts); the face keeps still
    if (p.alive && p.action === 'punch') yaw = pitch = 0;
    const slide = clamp(yaw / GAZE_YAW_AHEAD, -1, 1) * GAZE_SLIDE;

    // --- ease toward it; a mark appears at once
    const pose = this.pose;
    const quick = this.fresh ? 1 : 1 - 0.5 ** dt,
      slow = this.fresh ? 1 : 1 - 0.75 ** dt;
    for (const [cur, to] of [
      [pose.near, near],
      [pose.far, far],
    ] as const) {
      const snap = cur.mark !== to.mark;
      cur.mark = to.mark;
      for (const k of NUMERIC) cur[k] += (to[k] - cur[k]) * (snap ? 1 : quick);
    }
    pose.yaw += (yaw - pose.yaw) * slow;
    pose.pitch += (pitch - pose.pitch) * slow;
    pose.slide += (slide - pose.slide) * slow;
    this.fresh = false;

    // --- the blink, laid over eyes that have lids
    if (now >= this.nextBlink + BLINK) {
      this.blinks++;
      this.nextBlink = now + 50 + Math.floor(hash(this.blinks) * 90);
    }
    const blinking = now >= this.nextBlink && p.alive;
    if (!blinking) return pose;
    const shut = (e: Eye): Eye => (e.mark ? e : { ...e, pupil: 0, dy: e.dy - 0.6 });
    return { ...pose, near: shut(pose.near), far: shut(pose.far) };
  }
}
