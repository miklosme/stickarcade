import { STEP, VIEW_WIDTH } from '../../../src/game/assets';
import { Game, isEnemy, type EnemyKind } from '../../../src/game/engine';
import { createBotState, stepBot } from './bot';

function seeded(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SeedReport {
  seed: number;
  survivedTicks: number;
  aliveAtEnd: boolean;
  score: number;
  livesEnd: number;
  minLives: number;
  killed: number;
  killsByKind: Record<EnemyKind, number>;
  cratesBroken: number;
  pickups: { hp: number; shield: number; bonus: number; wheelLaunched: number };
  maxCombo: number;
  beanCombos: number;
  octAttacksSeen: number;
  skeletonDuels: number;
  sunClearTicks: number;
  shadeTicks: number;
  hitsTaken: number;
  deathTick: number | null;
}

function evalSeed(seed: number, maxTicks = 4500): SeedReport {
  const g = new Game(VIEW_WIDTH);
  g.random = seeded(seed);
  g.reset();
  g.start();
  g.tutorial = null;
  g.guiVisible = g.canSpawn = true;

  const bot = createBotState();
  const killsByKind: Record<EnemyKind, number> = { bean: 0, sheep: 0, oct: 0, warrior: 0 };
  let cratesBroken = 0;
  const pickups = { hp: 0, shield: 0, bonus: 0, wheelLaunched: 0 };
  let maxCombo = 1;
  let beanCombos = 0;
  let octAttacksSeen = 0;
  let skeletonDuels = 0;
  let sunClearTicks = 0;
  let shadeTicks = 0;
  let hitsTaken = 0;
  let minLives = g.lives;
  let deathTick: number | null = null;

  const seenOctAttack = new Set<number>();
  const seenWheelLaunch = new Set<number>();
  const seenSkeletonDuel = new Set<number>();

  let prevEnemies = new Map<number, EnemyKind>();
  let prevBoxes = new Set<number>();
  let prevPickups = new Map<number, string>();
  let prevLives = g.lives;
  let prevShield = g.shield;
  let prevBonus = g.bonus;

  for (let tick = 0; tick < maxTicks; tick++) {
    stepBot(g, bot);
    g.accumulator = 0;
    g.advance(STEP);
    g.sounds.length = 0;

    if (g.combo > maxCombo) maxCombo = g.combo;
    if (g.lives < minLives) minLives = g.lives;
    if (g.lives < prevLives) hitsTaken++;

    if (!g.player.alive && deathTick === null) deathTick = tick;

    // Detect killed enemies
    const curEnemies = new Map<number, EnemyKind>();
    for (const e of g.actors) {
      if (e.alive && isEnemy(e)) {
        curEnemies.set(e.id, e.kind);
        if (e.kind === 'oct' && e.sprite === 's_oct_attack' && e.frame >= 4 && !seenOctAttack.has(e.id)) {
          seenOctAttack.add(e.id);
          octAttacksSeen++;
        }
        if (
          e.kind === 'warrior' &&
          Math.abs(e.x - g.player.x) < 160 &&
          !seenSkeletonDuel.has(e.id)
        ) {
          seenSkeletonDuel.add(e.id);
          skeletonDuels++;
        }
      }
      if (e.alive && e.kind === 'wheel' && e.vx !== 0 && !seenWheelLaunch.has(e.id)) {
        seenWheelLaunch.add(e.id);
        pickups.wheelLaunched++;
      }
    }

    for (const [id, kind] of prevEnemies) {
      if (!curEnemies.has(id) && g.player.alive) {
        killsByKind[kind]++;
        if (kind === 'bean' && g.combo >= 3) beanCombos++;
      }
    }

    // Detect broken boxes (via plank spawn or box disappearing when player alive)
    const curBoxes = new Set<number>();
    for (const e of g.actors) if (e.alive && e.kind === 'box') curBoxes.add(e.id);
    for (const id of prevBoxes) if (!curBoxes.has(id)) cratesBroken++;

    // Detect pickups collected
    if (g.shield > prevShield + 50) pickups.shield++;
    if (g.bonus > prevBonus + 50) pickups.bonus++;
    if (g.lives > prevLives) pickups.hp++;

    // Sun clear (~viewX 520..760) vs trees' shade (~viewX 140..420)
    if (g.player.alive) {
      if (g.viewX >= 520 && g.viewX <= 760) sunClearTicks++;
      if (g.viewX >= 140 && g.viewX <= 430) shadeTicks++;
    }

    prevEnemies = curEnemies;
    prevBoxes = curBoxes;
    prevLives = g.lives;
    prevShield = g.shield;
    prevBonus = g.bonus;
    prevPickups.clear();
    for (const e of g.actors) if (e.alive && ['hp', 'shield', 'bonus'].includes(e.kind)) prevPickups.set(e.id, e.kind);
  }

  return {
    seed,
    survivedTicks: deathTick ?? maxTicks,
    aliveAtEnd: deathTick === null,
    score: g.score,
    livesEnd: g.lives,
    minLives,
    killed: g.killed,
    killsByKind,
    cratesBroken,
    pickups,
    maxCombo,
    beanCombos,
    octAttacksSeen,
    skeletonDuels,
    sunClearTicks,
    shadeTicks,
    hitsTaken,
    deathTick,
  };
}

const fromSeed = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 40);
const reports: SeedReport[] = [];
for (let s = fromSeed; s < fromSeed + count; s++) {
  reports.push(evalSeed(s, 4500));
}

console.log(
  'seed | surv | kill | bean/shp/oct/skl | box | hp/shd/bon/whl | cmb | bCmb | octA | skD | hits | sun/shd',
);
for (const r of reports) {
  const k = r.killsByKind;
  const p = r.pickups;
  console.log(
    `${String(r.seed).padStart(4)} | ${String(r.survivedTicks).padStart(4)} | ${String(r.killed).padStart(4)} | ${String(k.bean).padStart(3)}/${String(k.sheep).padStart(2)}/${String(k.oct).padStart(2)}/${String(k.warrior).padStart(2)} | ${String(r.cratesBroken).padStart(3)} | ${p.hp}/${p.shield}/${p.bonus}/${p.wheelLaunched} |  ${r.maxCombo}  | ${String(r.beanCombos).padStart(4)} | ${String(r.octAttacksSeen).padStart(4)} | ${String(r.skeletonDuels).padStart(3)} | ${String(r.hitsTaken).padStart(4)} | ${r.sunClearTicks}/${r.shadeTicks}`,
  );
}
