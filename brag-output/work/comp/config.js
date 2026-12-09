// What the timeline plays: gameplay clips by game tick (one tick per video frame), the rig
// animations, the widget capture and the thread titles of the swarm wall.

export const BPM = 136,
  FPS = 30,
  BEATS = 200; // 50 bars: 88.2 s

/** Where each scene starts, in beats from the start (4 beats to a bar, 136 beats a minute). */
export const CUT = {
  hook: 0,
  revealA: 8,
  revealB: 16,
  revealC: 24,
  ch1: 30,
  swarm: 36,
  ch2: 50,
  wall: 56,
  stage: 64,
  stageGame: 70,
  ch3: 74,
  blender: 80,
  lineup: 92,
  ch4: 102,
  rig: 108,
  review: 116,
  ch5: 122,
  t3: 128,
  previews: 144,
  light: 152,
  face: 162,
  music: 170,
  musicGame: 174,
  numbers: 180,
  outro: 188,
  end: BEATS,
};

/** `from`: first tick; `len`: ticks available (the clip holds its last frame after that). */
const clip = (from, len = 240, dir = 'run') => ({ from, len, dir });
export const CLIPS = {
  // HUD off, recorded larger so the action sits right of the hook line
  hook: clip(2860, 110, 'hook'),
  // HUD on: the game as a player sees it
  revealA: clip(1447, 110),
  revealB: clip(815, 110),
  revealC: clip(3125, 82),
  // HUD off, so the captions have the bottom of the frame
  stage: clip(1320, 110, 'stage'),
  light: clip(3600, 140, 'light'),
  face: { ...clip(3500, 110, 'face'), zoomDir: 'face4k' },
  music: clip(1605, 104, 'music'),
  numbers: clip(4290, 110, 'numbers'),
};

/** The numbers on screen: counted on 2026-12-09 (156 threads, 122 commits), plus a tenth for the
 *  work still going on, rounded. The days are hands-on hours over eight (brag-plan.md). */
export const NUMBERS = { agents: 170, commits: 135, days: 4, concepts: 105 };

export const RIG = [
  { sprite: 's_stickman_kick', label: 'kick', frames: 8 },
  { sprite: 's_skeleton_attack', label: 'attack', frames: 12 },
];

export const WIDGET = { dir: 'anim-skeleton', width: 1456, height: 1064, frames: 185 };

// Real thread titles of this project in T3 Code (c: Claude, g: Gemini 4 Neon, s: GPT-6.2 Sol).
export const TILES = [
  ['g', 'R1 T1: 3D Cast layer'],
  ['g', 'R1 T2: crate solver'],
  ['g', 'R1 T4: particle art'],
  ['s', 'Round 1 review (Sol)'],
  ['g', 'R2 T3 contact shadows'],
  ['g', 'R2 T5 Cast light rig and rim'],
  ['g', 'R2 T6 Skeleton skull and shield'],
  ['c', 'Round 2 review (Opus)'],
  ['g', 'R3 T4 Skeleton solver'],
  ['g', 'R3 T5 octopus death and eye'],
  ['g', 'R4 T5 sheep ball, jaw, snout'],
  ['s', 'Round 4 review (Sol)'],
  ['g', 'Crate as a 3D model'],
  ['g', 'Pick-ups as 3D models'],
  ['g', 'Bean death: ink blob disintegrates'],
  ['s', 'Council R3: GPT Sol'],
  ['g', 'Shiny cartoon metal: sword, shield, wheel'],
  ['g', 'Crate-break smoke as particles'],
  ['g', 'Repaint foliage: bushes, trees, cypresses'],
  ['s', 'Sol review: light system (round 2)'],
  ['g', 'UI sprites remade like the logo'],
  ['g', 'Scoreboard redesign and font'],
  ['g', 'Wheel height map (image model)'],
  ['s', 'Sol review: stickman face system (round 3)'],
];
