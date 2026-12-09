import { contains, GROUND, WORLD_WIDTH } from '../../../src/game/assets';
import { isEnemy, type Actor, type Attack, type Game } from '../../../src/game/engine';

export interface BotState {
  lastDir: number;
  dirHold: number;
  flipCooldown: number;
  patrolDir: number;
  idleTicks: number;
  octTeaseIds: Set<number>;
}

export function createBotState(): BotState {
  return {
    lastDir: 0,
    dirHold: 0,
    flipCooldown: 0,
    patrolDir: 1,
    idleTicks: 0,
    octTeaseIds: new Set(),
  };
}

/**
 * Deterministic, human-like gameplay bot.
 * Uses ONLY the game's public input methods (`game.touchMove`, `game.attack`).
 */
export function stepBot(game: Game, state: BotState): void {
  const p = game.player;
  if (!p.visible || !p.alive || game.mode !== 'playing' || game.paused) {
    if (state.lastDir !== 0) {
      game.touchMove(0);
      state.lastDir = 0;
    }
    return;
  }

  if (state.dirHold > 0) state.dirHold--;
  if (state.flipCooldown > 0) state.flipCooldown--;
  if (p.action === 'stand' && Math.abs(p.speed) < 0.2) state.idleTicks++;
  else state.idleTicks = 0;

  const setMove = (dir: number, urgent = false) => {
    const clamped = dir < 0 ? -1 : dir > 0 ? 1 : 0;
    if (clamped === state.lastDir) return;
    // Prevent rapid left<->right jitter: keep minimum cooldown on full direction reversals
    const isReversal = clamped !== 0 && clamped !== p.sx;
    if (isReversal && state.flipCooldown > 0 && !urgent) return;
    if (!urgent && state.dirHold > 0) return;
    game.touchMove(clamped);
    if (isReversal) state.flipCooldown = 8;
    state.lastDir = clamped;
    state.dirHold = urgent ? 3 : 6;
  };

  const doAttack = (type: Attack) => {
    // Only queue near the very end of a swing to avoid accidental double-whiffs
    if (p.action === 'punch' || p.action === 'kick') {
      const endFrame = p.action === 'kick' ? 6.5 : 8.5;
      if (p.frame < endFrame || p.queued) return;
    }
    game.attack(type);
  };

  const attacking = p.action === 'punch' || p.action === 'kick';

  const enemies = game.actors.filter((e) => e.alive && isEnemy(e));
  // Emerging octopuses are invulnerable until frame 47; treat them as active starting at frame 42
  const activeEnemies = enemies.filter((e) => e.sprite !== 's_oct_create' || e.frame >= 42);

  // Favor enemies we are already facing (hysteresis prevents ping-ponging between left/right)
  const threatScore = (e: Actor): number => {
    const dx = Math.abs(e.x - p.x);
    const facingBonus = Math.sign(e.x - p.x) === p.sx ? 0.85 : 1.0;
    if (e.kind === 'sheep' && e.y < GROUND) {
      const headingAtPlayer = Math.sign(e.vx) === Math.sign(p.x - e.x);
      return (headingAtPlayer ? dx * 0.32 : dx * 1.4) * facingBonus;
    }
    if (e.kind === 'warrior') {
      return (e.sprite === 's_skeleton_attack' ? dx * 0.28 : dx * 0.62) * facingBonus;
    }
    if (e.kind === 'oct') {
      if (e.sprite === 's_oct_create') return dx + 220;
      return (e.sprite === 's_oct_attack' ? dx * 0.42 : dx * 0.76) * facingBonus;
    }
    if (e.kind === 'bean') {
      return (e.sprite === 's_bean_bite' ? dx * 0.38 : dx * 0.8) * facingBonus;
    }
    return dx * 0.72 * facingBonus;
  };

  activeEnemies.sort((a, b) => threatScore(a) - threatScore(b));
  const nearestThreat = activeEnemies[0] ?? null;
  const nearestDist = nearestThreat ? Math.abs(nearestThreat.x - p.x) : Infinity;

  // 1. AIRBORNE SHEEP INTERCEPT: face it and punch it cleanly out of the air
  const jumpingSheep = activeEnemies.find(
    (e) =>
      e.kind === 'sheep' &&
      e.y < GROUND &&
      Math.abs(e.x - p.x) < 165 &&
      Math.sign(e.vx || e.sx) === Math.sign(p.x - e.x),
  );
  if (jumpingSheep) {
    const side = Math.sign(jumpingSheep.x - p.x) || 1;
    const dist = Math.abs(jumpingSheep.x - p.x);
    if (p.sx !== side) {
      setMove(side, true);
    } else if (dist < 135) {
      setMove(0, true);
      if (!attacking) doAttack('punch');
    } else {
      setMove(side, true);
    }
    return;
  }

  // 2. CLOSE-RANGE COMBAT
  const imminent = activeEnemies.find((e) => {
    const d = Math.abs(e.x - p.x);
    if (e.kind === 'warrior' && d < 145) return true;
    if (e.kind === 'bean' && d < 115) return true;
    if (e.kind === 'oct' && e.sprite !== 's_oct_create' && d < 120) return true;
    if (e.kind === 'sheep' && d < 120) return true;
    return false;
  });

  if (imminent) {
    const side = Math.sign(imminent.x - p.x) || 1;
    const dist = Math.abs(imminent.x - p.x);

    if (p.sx !== side) {
      // Only turn urgently if we aren't locked in a reversal cooldown from jitter, OR enemy is truly right on us
      setMove(side, dist < 95 || state.flipCooldown === 0);
      return;
    }

    if (imminent.kind === 'warrior') {
      // Punch hits at frame 6 (12 ticks). Skeleton moves ~5..9 px/tick until range 75..85.
      if (dist <= 130) {
        setMove(0, true);
        doAttack('punch');
      } else {
        setMove(side, true);
      }
      return;
    }

    if (imminent.kind === 'oct') {
      // Briefly let an octopus wind up its tentacle attack (up to frame 6 of 13) when safe so the attack reads on camera!
      const safeToTease =
        game.lives >= 4 &&
        activeEnemies.filter((e) => e !== imminent && Math.abs(e.x - p.x) < 140).length === 0;
      if (
        safeToTease &&
        imminent.sprite === 's_oct_attack' &&
        imminent.frame < 6 &&
        !state.octTeaseIds.has(imminent.id)
      ) {
        setMove(0, true);
        return;
      }
      if (imminent.sprite === 's_oct_attack' && imminent.frame >= 6) {
        state.octTeaseIds.add(imminent.id);
      }
      if (dist <= 108) {
        setMove(0, true);
        doAttack('kick');
      } else {
        setMove(side, true);
      }
      return;
    }

    if (imminent.kind === 'bean') {
      if (dist <= 102) {
        setMove(0, true);
        doAttack('kick');
      } else {
        setMove(side, true);
      }
      return;
    }

    if (imminent.kind === 'sheep') {
      if (dist <= 112) {
        setMove(0, true);
        doAttack('kick');
      } else {
        setMove(side, true);
      }
      return;
    }
  }

  // 3. OPPORTUNISTIC POWER-UP PICKUPS (shield, bonus, hp when lives <= 7)
  const pickups = game.actors
    .filter(
      (e) =>
        e.alive &&
        (e.kind === 'shield' || e.kind === 'bonus' || (e.kind === 'hp' && game.lives <= 7)) &&
        Math.abs(e.x - p.x) < 480,
    )
    .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x));

  if (pickups.length > 0 && nearestDist > 160) {
    const pk = pickups[0]!;
    const dx = pk.x - p.x;
    if (Math.abs(dx) > 22) {
      setMove(Math.sign(dx));
      return;
    } else if (!pk.active) {
      setMove(0);
      return;
    }
  }

  // 4. SAW WHEEL LAUNCH! Kick idle saw wheels toward enemies!
  const wheels = game.actors
    .filter((e) => e.alive && e.kind === 'wheel' && e.active && !e.vx && Math.abs(e.x - p.x) < 460)
    .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x));

  if (wheels.length > 0 && nearestDist > 160) {
    const w = wheels[0]!;
    const enemiesRight = enemies.filter((e) => e.x > w.x).length;
    const enemiesLeft = enemies.filter((e) => e.x < w.x).length;
    const launchDir =
      enemiesRight > enemiesLeft ? 1 : enemiesLeft > enemiesRight ? -1 : w.x < WORLD_WIDTH / 2 ? 1 : -1;
    // Kick reaches +6..+77 ahead, wheel bbox is -50..+49 -> kicking from 25..95px behind wheel hits it!
    const rel = (w.x - p.x) * launchDir;
    if (rel >= 22 && rel <= 90) {
      if (p.sx !== launchDir) {
        setMove(launchDir, true);
        return;
      }
      setMove(0, true);
      doAttack('kick');
      return;
    }
    const standX = w.x - launchDir * 52;
    setMove(Math.sign(standX - p.x));
    return;
  }

  // 5. BREAK CRATES (punch uppercut `s_stickman_headup`!) when safe
  const boxes = game.actors
    .filter(
      (e) =>
        e.alive &&
        e.kind === 'box' &&
        !e.vx &&
        !e.vy &&
        !e.kicked &&
        Math.abs(e.x - p.x) < 460,
    )
    .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x));

  if (boxes.length > 0 && nearestDist > 170) {
    const box = boxes[0]!;
    const side = Math.sign(box.x - p.x) || 1;
    if (p.sx === side && contains(box, p.x + p.sx * 60, p.y - 50)) {
      setMove(0, true);
      doAttack('punch');
      return;
    }
    const standX = box.x - side * 56;
    const dx = standX - p.x;
    if (Math.abs(dx) > 20) {
      setMove(Math.sign(dx));
    } else if (p.sx !== side) {
      setMove(side, true);
    } else {
      setMove(0, true);
      doAttack('punch');
    }
    return;
  }

  // 6. ACTIVELY INTERCEPT ACTIVE ENEMIES (sprint to meet them -> faster waves, more Skeletons!)
  if (nearestThreat) {
    const dx = nearestThreat.x - p.x;
    const dist = Math.abs(dx);
    const side = Math.sign(dx) || 1;

    // Against sheep about to jump: hold briefly at ~145px facing it so it leaps straight into our punch!
    if (nearestThreat.kind === 'sheep' && dist < 165 && dist > 115 && nearestThreat.canJump && state.idleTicks < 22) {
      if (p.sx !== side) setMove(side, true);
      else setMove(0);
      return;
    }

    if (dist > 90) {
      setMove(side);
    } else if (p.sx !== side) {
      setMove(side, true);
    } else {
      setMove(0);
    }
    return;
  }

  // 7. EMERGING OCTOPUS (no other active enemies/crates/pickups)
  const emergingOct = enemies.find((e) => e.sprite === 's_oct_create');
  if (emergingOct) {
    const dx = emergingOct.x - p.x;
    const dist = Math.abs(dx);
    const side = Math.sign(dx) || 1;
    if (emergingOct.frame < 34) {
      // Pace calmly near the emerging octopus instead of standing frozen for 3 seconds
      if (dist > 190) setMove(side);
      else if (dist < 75) setMove(-side);
      else if (state.idleTicks > 20) setMove(side);
      else setMove(0);
    } else {
      // Ready for it to finish emerging: position at ~90px facing it
      if (dist > 102) setMove(side);
      else if (dist < 65) setMove(-side);
      else if (p.sx !== side) setMove(side, true);
      else setMove(0);
    }
    return;
  }

  // 8. NO TARGETS: Smooth patrol across sunlit and tree-shaded areas of the stage
  if (p.x < 620) state.patrolDir = 1;
  else if (p.x > 1220) state.patrolDir = -1;
  setMove(state.patrolDir);
}
