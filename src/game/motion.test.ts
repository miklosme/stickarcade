import { expect, test } from 'bun:test';
import { assets, GROUND, STEP } from './assets';
import { glowLights } from './light';
import { actorAngle, actorFrame, actorY, castSprite, motionWeight, smoothPose } from './motion';
import { SoundGame } from './sound-game';

test('a vertical drop draws a halfway pose and stops at the grass before the landing bounce', () => {
  const g = new SoundGame();
  const box = g.dropBox();
  g.advance(STEP);
  expect(actorY(g, box)).toBe(0);
  g.advance(STEP / 2);
  expect(actorY(g, box)).toBe(5.5);
  expect(box.y).toBe(11);
  while (box.vy > 0) {
    g.advance(STEP / 2);
    expect(actorY(g, box)).toBeLessThanOrEqual(GROUND);
  }
  expect(actorY(g, box)).toBe(GROUND);
  expect(actorFrame(g, box)).toBe(0);
  g.advance(STEP / 2);
  expect(actorFrame(g, box)).toBe(0);
  expect(box.frame).toBe(0.5);
});

test('a stationary attack redraws between ticks, reaches frame 13 on the damage tick and freezes on pause', () => {
  const g = new SoundGame();
  const oct = g.spawnEnemy('oct', g.player.x + 80);
  oct.sprite = 's_oct_attack';
  oct.needHit = true;
  oct.frame = 12.5;
  g.advance(STEP);
  expect(actorFrame(g, oct)).toBe(12.5);
  g.advance(STEP / 2);
  expect(actorFrame(g, oct)).toBe(12.75);
  expect(oct.needHit).toBe(true);
  g.advance(STEP / 2);
  expect(actorFrame(g, oct)).toBe(13);
  expect(oct.needHit).toBe(false);
  g.paused = true;
  expect(motionWeight(g)).toBe(0);
  expect(actorFrame(g, oct)).toBe(oct.frame);
  expect(smoothPose('s_skeleton_attack')).toBe(false);
  expect(smoothPose('s_stickman_kick')).toBe(false);
});

test('moving enemies finish their stride across a wrap without an idle flash', () => {
  for (const kind of ['bean', 'oct', 'sheep'] as const) {
    const g = new SoundGame();
    const enemy = g.spawnEnemy(kind, 1350);
    const run = 's_' + kind + '_run';
    const count = assets.sprites[run]!.frames.length;
    enemy.sprite = run;
    enemy.frame = count - 0.5;
    enemy.speed = enemy.sp;
    g.advance(STEP * 1.5);
    expect(castSprite(enemy)).toBe(run);
    expect(actorFrame(g, enemy)).toBe(count - (kind === 'oct' ? 0.25 : 0.5));
    expect(enemy.frame).toBe(0);
    if (kind !== 'sheep') expect(enemy.sprite).toBe('s_' + kind + '_stand');
    g.advance(STEP / 2);
    expect(actorFrame(g, enemy)).toBe(0);
  }
});

test('a rotating sheepball moves and spins at the same fraction of its step', () => {
  const g = new SoundGame();
  const ball = g.create('sheepball', 1200, 200, 's_sheep_dead');
  ball.vx = 30;
  ball.imageSpeed = 0;
  g.advance(1.5 * STEP);
  expect(actorY(g, ball)).toBe(200.5);
  expect(actorAngle(g, ball)).toBeCloseTo(-5);
  expect(ball.angle).toBe(-10);
});

test('an offscreen run alone reuses the world until the enemy approaches the edge', () => {
  const g = new SoundGame();
  const bean = g.spawnEnemy('bean', g.viewX - 200);
  g.advance(STEP);
  expect(g.motion.moving).toBe(false);
  bean.x = g.viewX - 32;
  g.advance(STEP);
  expect(g.motion.moving).toBe(true);
});

test('a floating pick-up and its light lift together between ticks', () => {
  const g = new SoundGame();
  const hp = g.create('hp', 1200, 300, 's_powerup_hp');
  hp.startY = hp.y;
  g.advance(1.5 * STEP);
  expect(hp.y).toBe(298);
  expect(actorY(g, hp)).toBe(299);
  expect(glowLights(g)[0]!.y).toBe(299);
});

test('pose holds follow the stride and crate impact without retiming the actor', () => {
  const g = new SoundGame();
  const actor = g.dropBox();
  function samples(sprite: string, start: number) {
    return Array.from({ length: 5 }, (_, i) => {
      actor.frame = start + i / 4;
      const pose = actorFrame(g, actor, sprite);
      expect(actor.frame).toBe(start + i / 4);
      return pose;
    });
  }
  expect(samples('s_sheep_run', 4.25)).toEqual([4.25, 4.25, 4.25, 4.25, 5.25]);
  expect(samples('s_bean_run', 7)).toEqual([7, 7, 7, 7, 8]);
  expect(samples('s_bean_bite', 7)).toEqual([7, 7.25, 7.5, 7.75, 8]);
  expect(samples('s_box2', 8.875)[0]).toBe(8.75);
  expect(samples('s_box2', 9)).toEqual([9, 9, 9, 9, 10]);
  expect(samples('s_box_roll1', 9)).toEqual([9, 9, 9.5, 9.5, 10]);
});
