// Photograph the game in fixed states, with the game's own renderer in a headless Chrome, and put
// each picture beside what it is compared with.
//
//   bun run game:shot [--out DIR] [--all-frames] [view ...]
//
// Views (default: all of them; a group name stands for its views):
//   action, burst    (group "scenes") the two gameplay frames of the concept art
//                    (concept-art/renders/04-scenes), staged as concept-art/tools/scene.ts stages them
//   effects          (group "scenes") what those two leave out, with no concept frame: the swing
//                    trail, the player Immortal and in the bonus, a sheepball, a fading corpse;
//                    below it, the player's death in the grey of the death fade
//   powerups         (group "scenes") the four 3D power-ups at four ticks of their rock and spin
//   faces            (group "scenes") the stickman's expressions, then his gaze (ahead, behind, up),
//                    a glare, a blink and a glare facing left
//   crates           (group "scenes") every procedural crate surface variant side by side at rest
//                    (facing right and left), plus falling and rolling crates
//   crates-break     (group "scenes") all five crate variants breaking via `game.breakBox`, each
//                    paired beside an unbroken crate of the same variant to compare plank shades
//   mud              (group "scenes") Bean ground splash progression (frames 0, 2, 5, 10 and mirrored)
//                    and uniform alpha fade on the painted grass blades
//   anim-<sprite>    (group "anim") one animation of a rigged sprite: up to eight of its frames
//                    (every frame with --all-frames) in rows on the ground, left to right, then
//                    one more frame facing left
//   light-<state>    (group "light") the light system (RENDERING.md): the sun clear of the trees,
//                    peeking past a crown and hidden behind it, with Skeletons across the screen
//                    and in the trees' shade; the glow lights; the Stickman's auras; the barn's
//                    roof crossing the sun; the wheel at four angles
//   live-<tick>      (group "live") the scripted run of src/shot.ts at that tick, with the HUD
//   ui-<screen>      (group "ui") fixed UI screens (menu, pause, scores, hud, tutorial-swipe,
//                    stick (the touch Thumbstick held down, then its reminder after a flick,
//                    then the tutorial run's Nag in the banner's place),
//                    tutorial-attack)
//
// Written to DIR (default .cache/shot), per view:
//   <view>.3d.png    the game as it draws now
//   <view>.2d.png    the same state with the Cast as the Original's sprites (GameRenderer.sprites)
//   <view>.png       the comparison. Scenes: the game above the concept frame, both 1376 x 768.
//                    Others: the game above its 2D picture, row by row.
//
// Each run starts its own Vite server and its own Chrome, on free ports, and stops them: several
// can run at once. Chrome draws with SwiftShader, so the pictures do not depend on the GPU.
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { meshoptGlbPlugin } from '../vite-meshopt-glb';
import { DAY_CYCLE } from '../src/game/daylight';
import { assets, HZ, GROUND, HEIGHT, VIEW_WIDTH, WORLD_WIDTH } from '../src/game/assets';
import { CRATE_VARIANTS, crateVariantIndex } from '../src/game/cast-crate';
import { EXPRESSIONS, poseOf, type Expression, type FacePose } from '../src/game/face';
import type { TutorialVariant } from '../src/game/input-device';
import type { Place, StagedScene, UiScreen } from '../src/shot';
import { action, burst, death, effects } from '../concept-art/tools/scenes';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const allFrames = args.includes('--all-frames');
const out = resolve(outAt < 0 ? `${root}/.cache/shot` : args[outAt + 1]!);
const asked = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));

const DPR = 2; // screen pixels per game pixel
const CONCEPT = '1376x768'; // the size of a concept frame
const LIVE = [600, 1000, 1200, 1400, 1800, 2000, 2400, 2800];
const viewX = WORLD_WIDTH / 2 - Math.floor(VIEW_WIDTH / 2);

interface View {
  name: string;
  group: 'scenes' | 'anim' | 'live' | 'ui' | 'light';
  /** The states to photograph: one, or one for each row of an animation. */
  states: (StagedScene | number | { ui: UiScreen; variant?: TutorialVariant })[];
  /** The concept frame this view is compared with. */
  target?: string;
  /** The rows of the frame to keep, in game pixels. */
  band?: [top: number, bottom: number];
}

const FRAMES = 8; // the most frames of one animation that are shown

const pages = await Promise.all(
  assets.pages.map(async (file) =>
    PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${file}`).bytes())),
  ),
);
/** What a sprite's frames paint, over all of them, in the sprite's own pixels. Its `bbox` is the collision mask. */
function painted(name: string) {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const f of assets.sprites[name]!.frames) {
    const page = pages[f.page]!;
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++)
        if (page.data[((f.y + y) * page.width + f.x + x) * 4 + 3]! > 0) {
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x + 1);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y + 1);
        }
  }
  return box;
}

/** An animation's frames in rows on the ground, evenly picked, and one more frame facing left. */
function rows(name: string, count: number): View {
  const s = assets.sprites[name]!,
    box = painted(name);
  const kind = name.endsWith('_die')
    ? 'dead'
    : name.startsWith('s_stickman')
      ? 'intro'
      : name.startsWith('s_skeleton')
        ? 'warrior'
        : name.startsWith('s_oct')
          ? 'oct'
          : name.startsWith('s_sheep')
            ? 'sheep'
            : name.startsWith('s_bean')
              ? 'bean'
              : 'box';
  const shown = allFrames ? count : Math.min(count, FRAMES);
  const frames = Array.from({ length: shown }, (_, i) =>
    shown === 1 ? 0 : Math.round((i * (count - 1)) / (shown - 1)),
  );
  const cells = allFrames
    ? [
        ...frames.map((frame) => ({ frame, sx: 1 })),
        // Also photograph key mirrored frames (facing left) when showing every frame.
        ...[0, 2, 4, 6].filter((f) => f < count).map((frame) => ({ frame, sx: -1 })),
      ]
    : [...frames.map((frame) => ({ frame, sx: 1 })), { frame: frames[shown >> 1]!, sx: -1 }];
  const perRow = Math.max(2, Math.min(cells.length, Math.floor(VIEW_WIDTH / (box.right - box.left + 24))));
  const middle = (box.left + box.right) / 2 - s.originX;
  // A crate's origin is not on the ground, nor is the sheepball's: the engine rests them this high.
  const lift = name.startsWith('s_box') ? 40 : name === 's_sheep_dead' ? 30 : 0;
  const states: StagedScene[] = [];
  for (let at = 0; at < cells.length; at += perRow)
    states.push({
      actors: cells.slice(at, at + perRow).map(
        ({ frame, sx }, i) =>
          ({
            kind,
            sprite: name,
            frame,
            sx,
            x: Math.round(viewX + ((i + 0.5) * VIEW_WIDTH) / perRow - middle * sx),
            y: GROUND - lift,
            // the stickman's sprites are drawn in white and tinted black, as the engine's player is
            ...(name.startsWith('s_stickman') ? { color: 0 } : {}),
          }) as Place,
      ),
    });
  return {
    name: `anim-${name}`,
    group: 'anim',
    states,
    band: [
      Math.max(0, GROUND - lift - s.originY + box.top - 12),
      Math.min(HEIGHT, Math.max(GROUND + 24, GROUND - lift - s.originY + box.bottom + 12)),
    ],
  };
}

const powerupStates: StagedScene[] = [
  { tickCount: 0, pulse: 0, wheelAngle: 0 },
  { tickCount: 10, pulse: 40, wheelAngle: -45 },
  { tickCount: 24, pulse: 96, wheelAngle: -100 },
  { tickCount: 36, pulse: 144, wheelAngle: -155 },
].map(({ tickCount, pulse, wheelAngle }) => {
  const bob = Math.floor(-Math.sin((pulse * Math.PI) / 180) * 20);
  return {
    game: { tickCount },
    actors: [
      { kind: 'hp', depth: 150, sprite: 's_powerup_hp', x: viewX + 140, y: GROUND - 80 + bob, pulse },
      { kind: 'shield', depth: 150, sprite: 's_powerup_shield', x: viewX + 340, y: GROUND - 80 + bob, pulse },
      { kind: 'bonus', depth: 150, sprite: 's_powerup_bonus', x: viewX + 540, y: GROUND - 80 + bob, pulse },
      {
        kind: 'wheel',
        depth: 150,
        sprite: 's_powerup_wheel',
        x: viewX + 720,
        y: GROUND - 45,
        angle: wheelAngle,
      },
    ],
  };
});
/** Stages every Crate surface variant side by side (facing right & left), plus falling and rolling crates. */
function crateShowcase(): StagedScene[] {
  const n = CRATE_VARIANTS.length;
  const idsByVariant: number[][] = Array.from({ length: n }, () => []);
  for (let id = 1; idsByVariant.some((list) => list.length < 3); id++) {
    const v = crateVariantIndex(id);
    if (idsByVariant[v]!.length < 3) idsByVariant[v]!.push(id);
  }
  const slotX = (i: number) => Math.round(viewX + ((i + 0.5) * VIEW_WIDTH) / n);
  const restRight: Place[] = CRATE_VARIANTS.map((_, i) => ({
    id: idsByVariant[i]![0]!,
    kind: 'box',
    depth: 200,
    sprite: 's_box1',
    frame: 17,
    x: slotX(i),
    y: GROUND,
    sx: 1,
  }));
  const fallingRight: Place[] = [1, 2, 4].map((v, i) => ({
    id: idsByVariant[v]![1]!,
    kind: 'box',
    depth: 200,
    sprite: 's_box2',
    frame: 0,
    x: Math.round(viewX + ((i + 0.5) * VIEW_WIDTH) / 3),
    y: 135 + (i % 2) * 32,
    vy: 14,
    sx: 1,
  }));

  const leftGround: Place[] = [
    {
      id: idsByVariant[0]![1]!,
      kind: 'box',
      depth: 200,
      sprite: 's_box1',
      frame: 17,
      x: slotX(0),
      y: GROUND,
      sx: -1,
    },
    {
      id: idsByVariant[1]![2]!,
      kind: 'box',
      depth: 200,
      sprite: 's_box1',
      frame: 17,
      x: slotX(1),
      y: GROUND,
      sx: -1,
    },
    {
      id: idsByVariant[2]![2]!,
      kind: 'box',
      depth: 200,
      sprite: 's_box_roll1',
      frame: 2,
      x: slotX(2) + 25,
      y: GROUND,
      sx: -1,
    },
    {
      id: idsByVariant[3]![1]!,
      kind: 'box',
      depth: 200,
      sprite: 's_box_roll2',
      frame: 4,
      x: slotX(3) + 45,
      y: GROUND,
      sx: -1,
    },
    {
      id: idsByVariant[4]![2]!,
      kind: 'box',
      depth: 200,
      sprite: 's_box_roll1',
      frame: 6,
      x: slotX(4) + 55,
      y: GROUND,
      sx: -1,
    },
  ];
  const fallingLeft: Place[] = [0, 3].map((v, i) => ({
    id: idsByVariant[v]![2]!,
    kind: 'box',
    depth: 200,
    sprite: 's_box3',
    frame: 0,
    x: Math.round(viewX + ((i + 0.5) * VIEW_WIDTH) / 2),
    y: 140 + i * 24,
    vy: 16,
    sx: -1,
  }));

  return [{ actors: [...restRight, ...fallingRight] }, { actors: [...leftGround, ...fallingLeft] }];
}
/** Stages all five Crate variants breaking via `game.breakBox`, beside an unbroken crate of each variant. */
function crateBreakShowcase(): StagedScene[] {
  const n = CRATE_VARIANTS.length;
  const idsByVariant: number[][] = Array.from({ length: n }, () => []);
  for (let id = 1; idsByVariant.some((list) => list.length < 2); id++) {
    const v = crateVariantIndex(id);
    if (idsByVariant[v]!.length < 2) idsByVariant[v]!.push(id);
  }
  const makeRow = (variantIndices: number[]): StagedScene => {
    const count = variantIndices.length;
    const actors: Place[] = [];
    const breakBoxes: { id: number; x: number; y: number; ticks: number }[] = [];
    variantIndices.forEach((v, i) => {
      const centerX = Math.round(viewX + ((i + 0.5) * VIEW_WIDTH) / count);
      actors.push({
        id: idsByVariant[v]![0]!,
        kind: 'box',
        depth: 200,
        sprite: 's_box1',
        frame: 17,
        x: centerX - 64,
        y: GROUND,
        sx: 1,
      });
      breakBoxes.push({
        id: idsByVariant[v]![1]!,
        x: centerX + 46,
        y: GROUND,
        ticks: 6,
      });
    });
    return { actors, breakBoxes };
  };
  return [makeRow([0, 1, 2]), makeRow([3, 4])];
}

// The stickman's expressions (RENDERING.md, "The stickman's face"): every expression at rest, then
// the gaze and the blink, each on a standing stickman.
function faceShowcase(): StagedScene[] {
  const row = (cells: { face: FacePose; sx?: number }[], id: number): StagedScene => ({
    actors: cells.map(({ sx = 1 }, i) => ({
      id: id + i,
      kind: 'intro' as const,
      depth: -50,
      sprite: 's_stickman_stand',
      frame: 0,
      color: 0,
      sx,
      x: viewX + ((i + 0.5) * VIEW_WIDTH) / cells.length,
    })),
    faces: Object.fromEntries(cells.map(({ face }, i) => [id + i, face])),
  });
  const all = Object.keys(EXPRESSIONS) as Expression[];
  const blink = poseOf('deadpan');
  blink.near.pupil = blink.far.pupil = 0;
  return [
    row(
      all.slice(0, 5).map((e) => ({ face: poseOf(e) })),
      700,
    ),
    row(
      all.slice(5).map((e) => ({ face: poseOf(e) })),
      720,
    ),
    row(
      [
        { face: poseOf('deadpan', 11) },
        { face: poseOf('deadpan', -22) },
        { face: poseOf('deadpan', 5, 14) },
        { face: poseOf('angry', 11) },
        { face: blink },
        { face: poseOf('angry', 11), sx: -1 },
      ],
      740,
    ),
  ];
}

const rigs = ['stickman', 'skeleton', 'octopus', 'sheep', 'bean', 'crates'];
const views: View[] = [
  { name: 'action', group: 'scenes', states: [action], target: '04-scenes/scene-action.webp' },
  { name: 'burst', group: 'scenes', states: [burst], target: '04-scenes/scene-crate-burst.webp' },
  { name: 'effects', group: 'scenes', states: [effects, death] },
  { name: 'powerups', group: 'scenes', states: powerupStates, band: [215, 415] },
  { name: 'crates', group: 'scenes', states: crateShowcase() },
  { name: 'faces', group: 'scenes', states: faceShowcase(), band: [190, 395] },
  { name: 'crates-break', group: 'scenes', states: crateBreakShowcase() },
  {
    name: 'mud',
    group: 'scenes',
    band: [305, 435],
    states: [
      {
        // Bean death + grass splash progression across frames 0, 2, 5, 10 (sx = 1) and mirrored (sx = -1).
        actors: [
          { id: 101, kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 0, x: viewX + 145, sx: 1 },
          { id: 102, kind: 'dead', depth: 0, sprite: 's_bean_die', frame: 0, x: viewX + 145, sx: 1 },
          { id: 103, kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 2, x: viewX + 325, sx: 1 },
          { id: 104, kind: 'dead', depth: 0, sprite: 's_bean_die', frame: 2, x: viewX + 325, sx: 1 },
          { id: 105, kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 5, x: viewX + 510, sx: 1 },
          { id: 106, kind: 'dead', depth: 0, sprite: 's_bean_die', frame: 5, x: viewX + 510, sx: 1 },
          { id: 107, kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 10, x: viewX + 685, sx: 1 },
          { id: 108, kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 8, x: viewX + 715, sx: -1 },
        ],
      },
      {
        // Settled grass stains fading uniformly with actor.alpha (1.0, 0.6, 0.3, 0.12).
        actors: [
          {
            id: 201,
            kind: 'mud',
            depth: 0,
            sprite: 's_bean_mud',
            frame: 10,
            x: viewX + 190,
            sx: 1,
            alpha: 1,
          },
          {
            id: 202,
            kind: 'mud',
            depth: 0,
            sprite: 's_bean_mud',
            frame: 9,
            x: viewX + 390,
            sx: 1,
            alpha: 0.6,
          },
          {
            id: 203,
            kind: 'mud',
            depth: 0,
            sprite: 's_bean_mud',
            frame: 8,
            x: viewX + 590,
            sx: 1,
            alpha: 0.3,
          },
          {
            id: 204,
            kind: 'mud',
            depth: 0,
            sprite: 's_bean_mud',
            frame: 10,
            x: viewX + 790,
            sx: 1,
            alpha: 0.12,
          },
        ],
      },
    ],
  },
];
for (const id of rigs) {
  const rig = (await Bun.file(`${root}/src/rig/data/${id}.json`).json()) as {
    animations: Record<string, unknown[]>;
  };
  // the mud is drawn with the UI, over the ground, and has no place in a row of its own
  for (const [name, poses] of Object.entries(rig.animations))
    if (name !== 's_bean_mud') views.push(rows(name, poses.length));
}
// The light system. The camera decides where the sun stands among the trees: the third tree's crown
// crosses it between about viewX 110 and 420. Actors are placed by where they are on screen.
function lightScene(
  at: number,
  more: Place[] = [],
  game: StagedScene['game'] = {},
  player: StagedScene['player'] = {},
): StagedScene {
  const foe = { depth: -50 };
  return {
    game: { viewX: at, ...game },
    actors: [
      { kind: 'warrior', ...foe, sprite: 's_skeleton_run', frame: 2, x: at + 90, sx: 1 },
      { kind: 'bean', ...foe, sprite: 's_bean_run', frame: 3, x: at + 200, sx: 1 },
      { kind: 'warrior', ...foe, sprite: 's_skeleton_run', frame: 5, x: at + 330, sx: 1 },
      { kind: 'sheep', ...foe, sprite: 's_sheep_run', frame: 1, x: at + 450, sx: -1 },
      { kind: 'warrior', ...foe, sprite: 's_skeleton_run', frame: 2, x: at + 570, sx: -1 },
      { kind: 'oct', ...foe, sprite: 's_oct_attack', frame: 15, x: at + 680, sx: -1 },
      { kind: 'warrior', ...foe, sprite: 's_skeleton_run', frame: 5, x: at + 790, sx: -1 },
      ...more,
    ],
    player: { sprite: 's_stickman_stand', frame: 0, sx: 1, x: at + 260, ...player },
  };
}
views.push(
  ...(
    [
      ['dawn', 6.75],
      ['noon', 13.5],
      ['sunset', 20.25],
      ['horizon', 22],
      ['night', 1],
      ['aurora', 1.5],
    ] as const
  ).map(([name, hour]): View => ({
    name: 'light-' + name,
    group: 'light',
    states: [
      lightScene(574, [], {
        tickCount: Math.round((((hour - DAY_CYCLE.startHour + 24) % 24) * DAY_CYCLE.minutes * 60 * HZ) / 24),
        score: name === 'aurora' ? DAY_CYCLE.auroraScore + 1 : 0,
      }),
    ],
  })),
  { name: 'light-clear', group: 'light', states: [lightScene(574)] },
  { name: 'light-golden', group: 'light', states: [lightScene(574, [], { score: DAY_CYCLE.goldenScore })] },
  { name: 'light-peek', group: 'light', states: [lightScene(412)] },
  { name: 'light-hidden', group: 'light', states: [lightScene(250)] },
  {
    name: 'light-glow',
    group: 'light',
    states: [
      lightScene(
        700,
        [
          { kind: 'hp', depth: 150, sprite: 's_powerup_hp', x: 700 + 135, y: GROUND - 70 },
          { kind: 'bonus', depth: 150, sprite: 's_powerup_bonus', x: 700 + 505, y: GROUND - 85 },
          { kind: 'shield', depth: 150, sprite: 's_powerup_shield', x: 700 + 735, y: GROUND - 75 },
        ],
        { shield: 200 },
        // the engine turns the player white while the shield lasts
        { color: 0xffffff },
      ),
    ],
  },
  {
    // the barn's roof crosses the sun: its rays leave the part of the disc that shows
    name: 'light-barn',
    group: 'light',
    band: [30, 330],
    states: [780, 860, 940].map((viewX) => ({ game: { viewX }, actors: [] })),
  },
  {
    // the Stickman's auras (src/game/cast-aura.ts): Immortal, in the bonus, and both, at two ticks
    // each, against the tower and against the sky
    name: 'light-aura',
    group: 'light',
    band: [200, 440],
    states: (
      [
        [{ shield: 200 }, 4, 's_stickman_stand', 700],
        [{ shield: 200 }, 19, 's_stickman_run', 520],
        [{ bonus: 200 }, 4, 's_stickman_stand', 700],
        [{ bonus: 200 }, 11, 's_stickman_run', 520],
        [{ shield: 200, bonus: 200 }, 4, 's_stickman_punch', 700],
      ] as const
    ).map(([game, tickCount, sprite, at]) =>
      lightScene(
        at,
        [],
        { ...game, tickCount },
        {
          sprite,
          frame: sprite === 's_stickman_punch' ? 4 : 2,
          // the engine turns the player white while the shield lasts
          color: 'shield' in game ? 0xffffff : 0,
        },
      ),
    ),
  },
  {
    name: 'light-wheel',
    group: 'light',
    band: [60, 350],
    states: [0, 100, 200, 300].map((windmill) => ({ game: { viewX: 0, windmill }, actors: [] })),
  },
);
for (const tick of LIVE) views.push({ name: `live-${tick}`, group: 'live', states: [tick] });
for (const a of asked) {
  const m = /^live-(\d+)$/.exec(a);
  if (m && !views.some((v) => v.name === a)) {
    views.push({ name: a, group: 'live', states: [Number(m[1])] });
  }
}
views.push(
  { name: 'ui-menu', group: 'ui', states: [{ ui: 'menu' }] },
  { name: 'ui-pause', group: 'ui', states: [{ ui: 'pause' }] },
  { name: 'ui-scores', group: 'ui', states: [{ ui: 'scores' }] },
  { name: 'ui-hud', group: 'ui', states: [{ ui: 'hud-main' }, { ui: 'hud-powerups' }] },
  {
    name: 'ui-tutorial-swipe',
    group: 'ui',
    states: [
      { ui: 'tutorial-swipe-left', variant: 'touch' },
      { ui: 'tutorial-swipe-right', variant: 'touch' },
    ],
  },
  {
    name: 'ui-stick',
    group: 'ui',
    states: [
      { ui: 'stick-held', variant: 'touch' },
      { ui: 'stick-hint', variant: 'touch' },
      { ui: 'stick-nag', variant: 'touch' },
    ],
  },
  {
    name: 'ui-tutorial-attack',
    group: 'ui',
    states: [
      { ui: 'tutorial-punch', variant: 'touch' },
      { ui: 'tutorial-kick', variant: 'touch' },
    ],
  },
  {
    name: 'ui-tutorial-keys-move',
    group: 'ui',
    states: [
      { ui: 'tutorial-swipe-left', variant: 'keyboard' },
      { ui: 'tutorial-swipe-right', variant: 'keyboard' },
    ],
  },
  {
    name: 'ui-tutorial-keys-attack',
    group: 'ui',
    states: [
      { ui: 'tutorial-punch', variant: 'keyboard' },
      { ui: 'tutorial-kick', variant: 'keyboard' },
    ],
  },
);

const chosen = asked.length ? views.filter((v) => asked.includes(v.name) || asked.includes(v.group)) : views;
const unknown = asked.filter((a) => !views.some((v) => v.name === a || v.group === a));
if (unknown.length || !chosen.length) {
  console.error(`Unknown view: ${unknown.join(', ')}\nViews: ${views.map((v) => v.name).join(' ')}`);
  process.exit(1);
}

// --- the game, served and opened ---------------------------------------------------------------
const scratch = await mkdtemp(join(tmpdir(), 'game-shot-'));
// Not the project's vite.config.ts: merged with a config file, `watch: null` is dropped, and the
// file watcher then runs out of handles when several of these servers run at once.
const server = await createServer({
  root,
  configFile: false,
  plugins: [react(), meshoptGlbPlugin()],
  cacheDir: `${scratch}/vite`,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 20000 + Math.floor(Math.random() * 20000), hmr: false, watch: null },
});
await server.listen();
const url = server.resolvedUrls!.local[0]!;

const chrome = Bun.spawn(
  [
    'google-chrome',
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${scratch}/chrome`,
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
);
const stop = async () => {
  chrome.kill();
  await chrome.exited;
  await server.close();
  await rm(scratch, { recursive: true, force: true });
};

/** A page of that Chrome, over the DevTools protocol. */
async function openPage() {
  const portFile = Bun.file(`${scratch}/chrome/DevToolsActivePort`);
  // Chrome writes its port there once it listens
  let port = '';
  for (let i = 0; i < 200 && !port; i++) {
    await Bun.sleep(100);
    if (await portFile.exists()) port = (await portFile.text()).split('\n')[0]!;
  }
  if (!port) throw new Error('Chrome did not start');
  const pages = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const socket = new WebSocket(pages.find((p) => p.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });
  let id = 0;
  const waiting = new Map<number, { done: (v: any) => void; fail: (e: Error) => void }>();
  const errors: string[] = [];
  socket.onmessage = (event) => {
    const m = JSON.parse(String(event.data));
    if (m.method === 'Runtime.exceptionThrown')
      errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      errors.push(
        m.params.args
          .map((a: { value?: unknown; description?: string }) => a.value ?? a.description)
          .join(' '),
      );
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.fail(new Error(m.error.message));
    else w.done(m.result);
  };
  const send = (method: string, params: object = {}) =>
    new Promise<any>((done, fail) => {
      waiting.set(++id, { done, fail });
      socket.send(JSON.stringify({ id, method, params }));
    });
  /** Run an expression in the page and wait for what it returns. */
  const run = async (expression: string) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, run, errors };
}

const magick = (...cmd: string[]) => {
  const p = Bun.spawnSync(['magick', ...cmd], { stderr: 'pipe' });
  if (p.exitCode !== 0) throw new Error(`magick failed: ${p.stderr.toString()}`);
};

try {
  await mkdir(out, { recursive: true });
  const page = await openPage();
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: VIEW_WIDTH,
    height: HEIGHT,
    deviceScaleFactor: DPR,
    mobile: false,
  });
  await page.send('Page.navigate', { url });
  for (let i = 0; !(await page.run('!!window.stickarcadeShot')); i++) {
    if (i > 300) throw new Error(`The game did not start: ${page.errors.join('\n')}`);
    await Bun.sleep(100);
  }
  const shoot = async (file: string, sprites: boolean, v: View) => {
    await page.run(`stickarcadeShot.sprites(${sprites}); stickarcadeShot.settle()`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await Bun.write(file, Buffer.from(data, 'base64'));
    if (v.band) {
      const [top, bottom] = v.band;
      magick(file, '-crop', `${VIEW_WIDTH * DPR}x${(bottom - top) * DPR}+0+${top * DPR}`, '+repage', file);
    } else magick(file, '-resize', `${CONCEPT}!`, file);
  };
  for (const v of chosen) {
    const at = `${out}/${v.name}`;
    const parts: { model: string; sprite: string }[] = [];
    for (const [i, state] of v.states.entries()) {
      await page.run(
        typeof state === 'number'
          ? `stickarcadeShot.live(${state})`
          : 'ui' in state
            ? `stickarcadeShot.ui(${JSON.stringify(state.ui)}, ${JSON.stringify(state.variant)})`
            : `stickarcadeShot.stage(${JSON.stringify(state)})`,
      );
      const part = { model: `${scratch}/${v.name}.${i}.3d.png`, sprite: `${scratch}/${v.name}.${i}.2d.png` };
      await shoot(part.model, false, v);
      await shoot(part.sprite, true, v);
      parts.push(part);
    }
    magick(...parts.map((p) => p.model), '-append', `${at}.3d.png`);
    magick(...parts.map((p) => p.sprite), '-append', `${at}.2d.png`);
    if (v.target) magick(`${at}.3d.png`, `${root}/concept-art/renders/${v.target}`, '-append', `${at}.png`);
    else magick(...parts.flatMap((p) => [p.model, p.sprite]), '-append', `${at}.png`);
    console.log(`${at}.png`);
  }
  if (page.errors.length) console.error(`The page reported errors:\n${[...new Set(page.errors)].join('\n')}`);
} finally {
  await stop();
}
