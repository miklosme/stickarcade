import { expect, test } from 'bun:test';
import { GROUND, STEP } from './assets';
import { Game } from './engine';
import { menuSound, SoundGame, type Effect } from './sound-game';

function ready() {
  const game = new SoundGame(853, undefined, () => 0.5);
  game.start();
  game.tutorial = null;
  game.guiVisible = true;
  game.actors = game.actors.filter((e) => e.kind !== 'intro');
  game.player.visible = true;
  const heard: Effect[] = [];
  game.playEffect = (name) => heard.push(name);
  return { game, heard };
}

test('one grass step per cycle, no doubling during catch-up, silence while paused', () => {
  const { game, heard } = ready();
  game.keyDown('ArrowRight');
  for (let i = 0; i < 4; i++) game.advance(6 * STEP);
  expect(heard).toEqual(['grass', 'grass', 'grass']);
  game.pause();
  game.advance(0.25);
  expect(heard).toHaveLength(3);
});

test('only live advancement plays effects and drains the original sound queue', () => {
  const { game, heard } = ready();
  game.attack('punch');
  game.advanceWithSound(7 * STEP, (name) => heard.push(name));
  expect(heard).toEqual(['punchAir']);
  expect(game.sounds).toHaveLength(0);
  game.attack('kick');
  for (let i = 0; i < 30; i++) game.tick();
  expect(heard).toEqual(['punchAir']);
});

test('swing, contact and material follow the actual attack, a miss only swings', () => {
  const { game, heard } = ready();
  game.attack('punch');
  for (let i = 0; i < 20; i++) game.tick();
  expect(heard).toEqual(['punchAir']);
  heard.length = 0;
  game.spawnEnemy('bean', 1080);
  game.attack('kick');
  for (let i = 0; i < 7; i++) game.tick();
  expect(heard).toContain('kickAir');
  expect(heard).not.toContain('kick');
  game.tick();
  expect(heard.slice(-2)).toEqual(['kick', 'bean']);
  expect(heard.filter((name) => name === 'kickAir')).toHaveLength(1);
});

test('a punch hits an airborne sheep, a kick deflects off a Skeleton and squishes an Octopus', () => {
  const { game, heard } = ready();
  const sheep = game.spawnEnemy('sheep', 1050);
  sheep.y -= 90;
  game.hit('punch');
  expect(heard).toEqual(['punch', 'sheep']);
  heard.length = 0;
  const skeleton = game.spawnEnemy('warrior', 1050);
  game.hit('kick', { x: 1042, y: 345 });
  expect(skeleton.alive).toBe(true);
  expect(heard).toEqual(['deflect']);
  game.hit('punch');
  expect(heard.slice(-3)).toEqual(['punch', 'warrior', 'combo']);
  const oct = game.spawnEnemy('oct', 1050);
  oct.mask = 's_oct_stand';
  game.hit('kick');
  expect(heard.slice(-3)).toEqual(['kick', 'oct', 'combo']);
});

test('a tutorial reminder disarms both impact and deflection', () => {
  const game = new SoundGame();
  game.start();
  const heard: Effect[] = [];
  game.playEffect = (name) => heard.push(name);
  game.harmless = true;
  game.spawnEnemy('bean', 1040);
  game.spawnEnemy('warrior', 1040);
  game.hit('kick', { x: 1042, y: 345 });
  expect(heard).toEqual([]);
});

test('enemy attack and shield response respect the original Step and End Step order', () => {
  const { game, heard } = ready();
  game.shield = 1;
  const bean = game.spawnEnemy('bean', 1030);
  bean.needHit = true;
  bean.sprite = 's_bean_bite';
  bean.frame = bean.attackPoint;
  game.spawnEnemy('sheep', 1010);
  game.tick();
  expect(heard).toEqual(['bite', 'block', 'hurt', 'expire']);
});

test('sheep leap silently and only the player shield sounds on contact', () => {
  const { game, heard } = ready();
  game.shield = 60;
  const sheep = game.spawnEnemy('sheep', 1100);
  game.tick();
  expect(sheep.vy).toBeLessThan(0);
  expect(heard).toEqual([]);
  for (let i = 0; i < 10; i++) game.tick();
  expect(heard).toEqual(['block']);
});

test('pickup cues require collection and cover stacked timers', () => {
  const { game, heard } = ready();
  for (const kind of ['hp', 'shield', 'bonus'] as const) {
    const item = game.create(kind, 1000, GROUND - 75, 's_powerup_' + kind);
    item.active = true;
  }
  game.shield = 9;
  game.tick();
  expect(heard).toEqual(['shield', 'bonus']);
  game.lives = 7;
  game.tick();
  expect(heard.at(-1)).toBe('hp');
  game.tick();
  expect(heard).toHaveLength(3);
});

test('crate uppercut, saw launch and projectile kill are separate from a melee kill', () => {
  const { game, heard } = ready();
  game.powerBag = [0];
  const box = game.dropBox();
  box.x = 1060;
  box.y = GROUND;
  box.vy = 0;
  game.attack('punch');
  for (let i = 0; i < 13; i++) game.tick();
  expect(heard).toEqual(['punchAir', 'punch', 'break', 'wheelPop']);
  for (let i = 0; i < 60; i++) game.tick();
  expect(heard).toContain('wheelBounce');
  expect(heard).toContain('debris');
  heard.length = 0;
  game.hit('kick');
  game.spawnEnemy('bean', 1090);
  game.tick();
  expect(heard).toEqual(['kick', 'spin', 'wheel_bean']);
});

test('the moving wheel plays a distinct hit for each enemy it passes through', () => {
  const { game, heard } = ready();
  const wheel = game.create('wheel', 1100, GROUND - 45, 's_powerup_wheel');
  for (const kind of ['bean', 'sheep', 'oct', 'warrior'] as const) game.spawnEnemy(kind, wheel.x);
  game.collisions();
  expect(heard).toEqual([]);
  wheel.vx = 30;
  game.collisions();
  expect(heard.filter((name) => name !== 'combo')).toEqual([
    'wheel_bean',
    'wheel_sheep',
    'wheel_oct',
    'wheel_warrior',
  ]);
  expect(game.killed).toBe(4);
});

test('a sheepball that reaches an enemy first keeps its own impact even with a wheel overlapping', () => {
  const { game, heard } = ready();
  const ball = game.create('sheepball', 1100, GROUND - 30, 's_sheep_dead');
  const wheel = game.create('wheel', 1100, GROUND - 45, 's_powerup_wheel');
  ball.vx = wheel.vx = 30;
  game.spawnEnemy('bean', 1100).sx = -ball.sx;
  game.collisions();
  expect(heard).toEqual(['bean']);
});

test('combo crate drops, lands, rolls and reveals its contents before collection', () => {
  const { game, heard } = ready();
  game.combo = 3;
  game.powerBag = [2];
  game.spawnEnemy('bean', 1040);
  game.pendingHits.push({ type: 'kick', x: 1042, y: 345 });
  game.tick();
  expect(heard).toContain('drop');
  for (let i = 0; i < 44; i++) game.tick();
  expect(heard).toContain('land');
  const box = game.actors.find((e) => e.kind === 'box')!;
  game.hit('kick', { x: box.x, y: GROUND - 35 });
  expect(heard.at(-1)).toBe('roll');
  for (let i = 0; i < 25; i++) game.tick();
  expect(heard).toContain('break');
  expect(heard).toContain('reveal');
  expect(heard).not.toContain('shield');
});

test('death cue and body landing each play once even while the scoreboard is showing', () => {
  const { game, heard } = ready();
  game.lives = 0;
  for (let i = 0; i < 125; i++) game.tick();
  expect(heard).toEqual(['over', 'fall']);
});

test('UI sounds follow actual state changes', () => {
  expect(menuSound('menu', 'playing')).toBe('start');
  expect(menuSound('playing', 'paused')).toBe('pause');
  expect(menuSound('paused', 'playing')).toBe('resume');
  expect(menuSound('name-entry', 'scores')).toBe('save');
  expect(menuSound('name-entry', 'scores', true)).toBe('record');
  expect(menuSound('playing', 'playing')).toBeUndefined();
  expect(menuSound('playing', 'scores')).toBeUndefined();
});

test('same gameplay, original sound rolls and random stream through a full run', () => {
  function run(Kind: typeof Game) {
    let seed = 123;
    const game = new Kind(
      853,
      undefined,
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32,
    );
    const effects: Effect[] = [];
    if (game instanceof SoundGame) game.playEffect = (name) => effects.push(name);
    game.board.tutorialDone = true;
    game.start();
    for (let i = 0; i < 2600; i++) {
      if (i % 18 === 0) game.attack(i % 54 === 0 ? 'punch' : 'kick');
      if (i % 80 === 0) game.move(i % 160 === 0 ? 1 : -1);
      game.tick();
    }
    const { actors, score, lives, mode, sounds, killed } = game;
    return { snapshot: { actors, score, lives, mode, sounds, killed, seed }, effects };
  }
  const withAudio = run(SoundGame);
  expect(withAudio.effects.length).toBeGreaterThan(50);
  expect(withAudio.snapshot).toEqual(run(Game).snapshot);
});
