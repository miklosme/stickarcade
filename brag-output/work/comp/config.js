// What the timeline plays: gameplay clips by game tick (one tick per video frame), the rig
// animations, the widget capture and the thread titles of the swarm wall.

export const BPM = 136,
  FPS = 30,
  BEATS = 204; // 51 bars. The bonus state plays a stretch of the song faster: 89.7 s (clock.js)

/** Where each scene starts, in beats of the song (4 beats to a bar, 136 beats a minute). */
export const CUT = {
  hook: 0,
  revealA: 8,
  revealB: 16,
  revealC: 24,
  ch1: 34,
  swarm: 40,
  ch2: 54,
  wall: 60,
  stage: 68,
  stageGame: 74,
  ch3: 78,
  blender: 84,
  lineup: 96,
  ch4: 106,
  rig: 112,
  review: 120,
  ch5: 126,
  t3: 132,
  previews: 148,
  light: 156,
  face: 166,
  music: 174,
  musicGame: 178,
  numbers: 184,
  outro: 192, // bar 49: the song has played three times through and starts again
  end: BEATS,
};

/**
 * The music, as the game plays it (MUSIC.md): the song runs straight through and its intensity
 * rises at key points, on a bar line. [beat on which the rise is complete, intensity]. The values
 * are the game's milestones: synths alone, drums and bass, guitars creeping in, guitars, the
 * lead, the full mix. At the outro it switches into in-game immortal mode.
 */
export const INTENSITY = [
  [0, 0],
  [CUT.revealA, 0.3], // the logo lands
  [CUT.swarm, 0.45], // part 1
  [CUT.wall, 0.62], // part 2
  [CUT.rig, 0.8], // part 4: the lead comes in at the start of a phrase
  [CUT.t3, 0.92], // part 5
];
/** The tick of the run on which the stickman picks up the bonus, in the music feature's clip. */
export const BONUS_TICK = 1620;

/** `from`: first tick; `len`: ticks available (the clip holds its last frame after that). */
const clip = (from, len = 240, dir = 'run') => ({ from, len, dir });
export const CLIPS = {
  // HUD off, recorded larger so the action sits right of the hook line
  hook: clip(2860, 110, 'hook'),
  // HUD on: the game as a player sees it
  revealA: clip(1447, 110),
  revealB: clip(815, 110),
  revealC: clip(3125, 140),
  // HUD off, so the captions have the bottom of the frame
  stage: clip(1320, 110, 'stage'),
  light: clip(3600, 140, 'light'),
  face: { ...clip(3500, 110, 'face'), zoomDir: 'face4k' },
  // one take: it goes on, dimmed, behind the numbers, so the bonus state lasts until the outro
  music: clip(1605, 195, 'music'),
};

/** The numbers on screen: counted on 2026-12-09 (156 threads, 122 commits), plus a tenth for the
 *  work still going on, rounded. The days are hands-on hours over eight (brag-plan.md). */
export const NUMBERS = { agents: 170, commits: 135, days: 4, concepts: 105 };

export const RIG = [
  { sprite: 's_stickman_kick', label: 'kick', frames: 8 },
  { sprite: 's_skeleton_attack', label: 'attack', frames: 12 },
];

export const WIDGET = { dir: 'anim-skeleton', width: 1456, height: 1064, frames: 185 };

// Real thread workstreams of this project in T3 Code: each top-level Claude thread fans out to
// parallel Gemini 4 Neon builders, then converges into GPT-6.2 Sol review rounds (threads-p1.json).
export const SWARM_STREAMS = [
  {
    orch: { model: 'Opus 5.5', title: 'Integrate 3D Graphics Into Gameplay' },
    builds: [
      { title: '3D Cast layer & contact shadows', steps: 112 },
      { title: 'Skeleton skull, shield & solver', steps: 119 },
      { title: 'Octopus & sheep rig solvers', steps: 116 },
    ],
    review: { title: 'Cast & rig solvers review', rounds: ['R1', 'R2', 'R3', 'R4'] },
  },
  {
    orch: { model: 'Opus 5.5', title: '3D Assets & Bean Death Overhaul' },
    builds: [
      { title: 'Crate as a 3D model', steps: 145 },
      { title: 'Pick-ups as 3D models', steps: 187 },
      { title: 'Bean ink death & smoke particles', steps: 143 },
    ],
    review: { title: 'Council review: 3D assets', rounds: ['R1', 'R2', 'R3'] },
  },
  {
    orch: { model: 'Fable 5.2', title: 'Dynamic Sun Lighting for Sprites' },
    builds: [
      { title: 'Cast light rig & rim shader', steps: 140 },
      { title: 'Shiny cartoon metal materials', steps: 190 },
      { title: 'Windmill wheel height map', steps: 80 },
    ],
    review: { title: 'Sol review: light system', rounds: ['R1', 'R2', 'R3'] },
  },
  {
    orch: { model: 'Opus 5.5', title: 'Modernize Game UI & Graphics' },
    builds: [
      { title: 'Repaint foliage in 3D style', steps: 207 },
      { title: 'UI sprites remade like the logo', steps: 173 },
      { title: 'Scoreboard, font & stickman face', steps: 151 },
    ],
    review: { title: 'Sol review: UI & face system', rounds: ['R1', 'R2', 'R3'] },
  },
];
