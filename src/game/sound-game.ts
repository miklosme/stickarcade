import { GROUND, overlaps, PLAYER_SPEED } from './assets';
import { Game, isEnemy, type Actor, type Attack, type EnemyKind } from './engine';
import { WorldMotion } from './motion';
import type regions from './effects.json';
import type { MenuState } from './menu';

export type Effect = keyof typeof regions;
export type PlayEffect = (name: Effect, gain?: number, rate?: number) => void;

export function menuSound(from: MenuState, to: MenuState, record = false): Effect | undefined {
  if (from === to || to === 'dying' || (from === 'playing' && to === 'scores')) return;
  if (to === 'playing') return from === 'menu' ? 'start' : 'resume';
  if (to === 'paused' && from === 'playing') return 'pause';
  if (to === 'menu' || from === 'leave-confirm') return 'back';
  if (from === 'name-entry') return record ? 'record' : 'save';
  return 'click';
}

const enemyAttack = { bean: 'bite', warrior: 'slash', oct: 'lash' } as const;
type Enemy = Actor & { kind: EnemyKind };

// Observe the original steps, including steps between renders. Every override
// delegates once. The original sound rolls still happen in their original order.
export class SoundGame extends Game {
  playEffect?: PlayEffect;
  readonly motion = new WorldMotion();

  override resume() {
    super.resume();
    this.motion.moving = false;
  }

  /** Only live play produces audio. Dev tools can still advance a silent game. */
  advanceWithSound(seconds: number, play: PlayEffect) {
    this.playEffect = play;
    try {
      super.advance(seconds);
    } finally {
      this.playEffect = undefined;
      this.sounds.length = 0;
    }
  }

  private strike: Attack | null = null;

  private nearby(e: Actor, name: Effect, gain = 1, rate = 1) {
    const distance = Math.abs(e.x - this.viewX - this.width / 2) / (this.width / 2);
    if (distance < 1.15) this.playEffect?.(name, gain * Math.min(1, (1.15 - distance) * 2), rate);
  }

  override hit(type: Attack, position?: { x: number; y: number }) {
    // A kick against the Skeleton has no state change to observe. Use the
    // actual hit instance supplied by tick, including its pre-motion position.
    if (type === 'kick' && position && !this.disarmed) {
      const hit = { ...position, sprite: 'm_hit', sx: 1, sy: 1, angle: 0 };
      if (this.actors.some((e) => e.alive && e.kind === 'warrior' && overlaps(hit, e)))
        this.playEffect?.('deflect');
    }
    const props = this.actors.filter(
      (e) => e.alive && ((e.kind === 'box' && !e.kicked) || (e.kind === 'wheel' && !e.vx)),
    );
    this.strike = type;
    super.hit(type, position);
    this.strike = null;
    for (const e of props) {
      if (e.kind === 'box' ? e.kicked : e.vx) {
        this.playEffect?.(type, 0.75);
        this.nearby(e, e.kind === 'box' ? 'roll' : 'spin');
      }
    }
  }

  override kickBall(e: Actor) {
    const moving = e.vx;
    super.kickBall(e);
    if (!moving && e.vx) {
      if (this.strike && e.age) this.playEffect?.(this.strike);
      this.nearby(e, 'launch');
    }
  }

  override kill(e: Actor, byKick = false, projectile?: 'wheel' | 'sheepball') {
    const combo = this.combo;
    const alive = e.alive;
    super.kill(e, byKick, projectile);
    if (!alive || e.alive || !isEnemy(e)) return;
    if (this.strike) this.playEffect?.(this.strike);
    this.nearby(e, projectile === 'wheel' ? `wheel_${e.kind}` : e.kind);
    if (combo > 1 && this.player.alive) this.playEffect?.('combo', 1, 2 ** (((combo - 2) * 3) / 12));
  }

  override breakBox(e: Actor) {
    const whole = e.alive;
    super.breakBox(e);
    if (whole && !e.alive) {
      if (this.player.headBox === e) this.playEffect?.('punch', 0.75);
      this.nearby(e, 'break');
    }
  }

  private enemyContact(e: Enemy, before: number) {
    if (!this.player.alive) return;
    if (e.kind !== 'sheep') this.playEffect?.(enemyAttack[e.kind]);
    if (this.shield) this.playEffect?.('block');
    else if (this.lives < before) this.playEffect?.('hurt');
  }

  override enemyStep(e: Enemy) {
    const pending = e.needHit,
      lives = this.lives;
    super.enemyStep(e);
    if (pending && !e.needHit) this.enemyContact(e, lives);
  }

  override enemyEnd(e: Enemy) {
    const pending = e.needHit,
      lives = this.lives;
    super.enemyEnd(e);
    // Sheep connect in End Step, after the shield countdown.
    if (e.kind === 'sheep' && pending && !e.needHit) this.enemyContact(e, lives);
  }

  override stepActor(e: Actor) {
    const vy = e.vy,
      speed = e.speed;
    const previousSounds = this.sounds.length;
    super.stepActor(e);
    if (e.kind === 'box' && this.sounds.length > previousSounds && e.alive) this.nearby(e, 'land');
    if (e.kind === 'player' && (speed === -PLAYER_SPEED || (speed === PLAYER_SPEED && e.friction)))
      this.playEffect?.('skid');
    if (vy <= 0 || e.vy > 0) return;
    if (e.kind === 'sheep' || e.kind === 'sheepball') this.nearby(e, 'bounce', Math.min(1, vy / 9));
    if (e.kind === 'wheel') this.nearby(e, 'wheelBounce', Math.min(1, vy / 10));
    if (e.kind === 'plank') this.nearby(e, 'debris');
  }

  override animate(e: Actor) {
    // Listen once on entry to a frame. The Original's rounded frame checks
    // can otherwise play a swing or footstep twice, 33 ms apart.
    if (e.alive && e.visible && e.imageSpeed > 0) {
      const frame = Math.floor(e.frame + e.imageSpeed);
      if (frame > e.frame) {
        if (e.sprite === 's_stickman_run' && frame === 2) this.nearby(e, 'grass');
        if (e.sprite === 's_stickman_kick' && frame === 3) this.playEffect?.('kickAir');
        if ((e.sprite === 's_stickman_punch' || e.sprite === 's_stickman_headup') && frame === 3)
          this.playEffect?.('punchAir');
        if (e.kind === 'deadplayer' && frame === 18) this.playEffect?.('fall');
        if (this.player.alive && isEnemy(e)) {
          if (e.sprite === 's_oct_create' && frame === 44) this.nearby(e, 'emerge');
          if (e.sprite.endsWith('_run') && frame === 2 && e.y === GROUND)
            this.nearby(e, e.kind === 'warrior' || e.kind === 'sheep' ? 'stride' : 'scuttle');
        }
      }
    }
    if (e.alive && this.player.alive) {
      if (!e.age && e.kind === 'box') this.nearby(e, 'drop');
      if (!e.age && e.kind === 'wheel') this.nearby(e, 'wheelPop');
      if (!e.age && (e.kind === 'hp' || e.kind === 'shield' || e.kind === 'bonus')) this.nearby(e, 'reveal');
      if (!e.age && e.kind === 'fade') {
        if (e.sprite === 's_powerup_hp') this.playEffect?.('hp');
        if (e.sprite === 's_powerup_shield') this.playEffect?.('shield');
        if (e.sprite === 's_powerup_bonus') this.playEffect?.('bonus');
      }
      if (e.kind === 'sheepball' && e.alphaLoss && e.alpha === 1 - e.alphaLoss) this.nearby(e, 'ricochet');
    }
    super.animate(e);
  }

  override tick() {
    const shield = this.shield,
      bonus = this.bonus;
    const alive = this.player.alive,
      visible = this.player.visible;
    const lesson = this.tutorial?.teaching,
      moved = this.tutorial?.move;
    if (!this.paused) this.motion.capture(this);
    super.tick();
    if (!this.paused) this.motion.finish(this);
    if (this.paused || !this.started) return;
    if (alive && !this.player.alive) this.playEffect?.('over');
    if (!this.player.alive) return;
    if ((shield && !this.shield) || (bonus && !this.bonus)) this.playEffect?.('expire');
    if (this.tutorial) {
      if ((!visible && this.player.visible && !this.tutorial.move) || (!lesson && this.tutorial.teaching))
        this.playEffect?.('lesson');
      if ((!moved && this.tutorial.move) || (lesson && !this.tutorial.teaching)) this.playEffect?.('learned');
    }
  }
}
