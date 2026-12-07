// The two gameplay moments of the concept art, as actors placed by hand. tools/scene.ts draws them
// with the Original's sprites as the image model's first reference; `bun run game:shot` stages the
// same ones in the game, to compare it with the concept frames made from them.
import { GROUND } from '../../src/game/assets';
import type { Place, StagedScene } from '../../src/shot';

export type { Place };

const enemy = { depth: -50 },
  box = { kind: 'box' as const, depth: 200 };

// A busy fight: one of everything, in poses taken from the original frames.
export const action: StagedScene = {
  actors: [
    { ...box, sprite: 's_box1', frame: 17, x: 640 },
    { ...box, sprite: 's_box2', frame: 3, x: 1060, y: 150 },
    { kind: 'bean', ...enemy, sprite: 's_bean_run', frame: 3, x: 735, sx: 1 },
    { kind: 'oct', ...enemy, sprite: 's_oct_attack', frame: 15, x: 860, sx: 1 },
    { kind: 'warrior', ...enemy, sprite: 's_skeleton_attack', frame: 4, x: 1175, sx: -1 },
    { kind: 'sheep', ...enemy, sprite: 's_sheep_jump', frame: 1, x: 1300, y: GROUND - 120, sx: -1 },
    { kind: 'oct', ...enemy, sprite: 's_oct_create', frame: 30, x: 1370, sx: -1 },
    { kind: 'hp', depth: 150, sprite: 's_powerup_hp', x: 880, y: GROUND - 150 },
  ],
  player: { sprite: 's_stickman_punch', frame: 5, sx: 1, x: 1000 },
};

// A crate bursting open: planks and smoke in the air, the saw wheel rolling
// out, a shield pickup floating, the hero mid-kick, a bean's mud splat.
const flying: Place[] = [];
const rnd = (() => {
  let s = 7;
  return (n: number) => ((s = (s * 16807) % 2147483647), s % n);
})();
for (let i = 0; i < 6; i++)
  flying.push({
    kind: 'smoke',
    depth: 145,
    sprite: i % 2 ? 's_smoke' : 's_smoke_bordered',
    frame: 2 + (i % 3),
    x: 1090 + rnd(110),
    y: GROUND - 30 - rnd(90),
    angle: rnd(360),
  });
for (let i = 0; i < 11; i++)
  flying.push({
    kind: 'plank',
    depth: rnd(400) - 200,
    sprite: 's_plank',
    frame: rnd(4),
    x: 1060 + rnd(190),
    y: GROUND - 20 - rnd(170),
    angle: rnd(360),
  });
export const burst: StagedScene = {
  actors: [
    ...flying,
    { kind: 'wheel', depth: 150, sprite: 's_powerup_wheel', x: 1245, y: GROUND - 45, angle: 20 },
    { kind: 'shield', depth: 150, sprite: 's_powerup_shield', x: 850, y: GROUND - 80 },
    { kind: 'bonus', depth: 150, sprite: 's_powerup_bonus', x: 740, y: GROUND - 80 },
    { ...box, sprite: 's_box_roll1', frame: 3, x: 1400, sx: -1 },
    { kind: 'mud', depth: 0, sprite: 's_bean_mud', frame: 10, x: 930 },
    { kind: 'dead', depth: 0, sprite: 's_bean_die', frame: 4, x: 930, sx: -1 },
    // A resting sheepball: the engine holds it 30 above the ground line (its origin is its centre).
    { kind: 'sheepball', depth: 50, sprite: 's_sheep_dead', frame: 0, x: 640, y: GROUND - 30, sx: 1 },
  ],
  player: { sprite: 's_stickman_kick', frame: 4, sx: 1, x: 1010 },
};

// What the two gameplay frames leave out, for `bun run game:shot` only (no concept frame shows
// them): the Skeleton's swing trail, the shielded player (white) with the red ghost of bonus mode,
// a sheepball, and a fading corpse.
export const effects: StagedScene = {
  actors: [
    { kind: 'warrior', ...enemy, sprite: 's_skeleton_attack', frame: 7, x: 1150, sx: -1 },
    { kind: 'swing', depth: -45, sprite: 's_swing', x: 1150, sx: -1 },
    { kind: 'warrior', ...enemy, sprite: 's_skeleton_attack', frame: 8, x: 700, sx: 1 },
    { kind: 'swing', depth: -45, sprite: 's_swing', x: 700, sx: 1, alpha: 0.6 },
    { kind: 'dead', depth: 0, sprite: 's_skeleton_die', frame: 6, x: 1290, sx: 1, alpha: 0.5 },
    { kind: 'sheepball', depth: 150, sprite: 's_sheep_dead', frame: 0, x: 860, y: GROUND - 140, angle: 120 },
  ],
  player: { sprite: 's_stickman_punch', frame: 4, sx: 1, x: 980, color: 0xffffff },
  game: { shield: 200, bonus: 200, tickCount: 4 },
};

// The player's death: the corpse, and the whole picture turning grey.
export const death: StagedScene = {
  actors: [
    { kind: 'deadplayer', depth: 0, sprite: 's_stickman_die', frame: 18, x: 1000, sx: 1, color: 0 },
    { kind: 'bean', ...enemy, sprite: 's_bean_bite', frame: 3, x: 1200, sx: -1 },
    { kind: 'oct', ...enemy, sprite: 's_oct_stand', frame: 0, x: 820, sx: 1 },
    { ...box, sprite: 's_box1', frame: 17, x: 1340 },
  ],
  game: { grayscale: 0.7 },
};
