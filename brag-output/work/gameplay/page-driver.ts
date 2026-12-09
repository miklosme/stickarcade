import { STEP } from '../../../src/game/assets';
import { isEnemy, type EnemyKind, type Game } from '../../../src/game/engine';
import { createBotState, stepBot, type BotState } from './bot';

export interface RecorderHandles {
  game: Game;
  shot: { current: { sprites: boolean; hud: boolean; drawn: number; ready: Promise<void> | null } | null };
  observe: { current: (() => void) | null };
  seeded: (seed: number) => () => number;
  stagedFaces: { epoch: number; faces: Map<number, unknown> };
  getExpression: () => string;
}

export interface TickEvent {
  tick: number;
  score: number;
  guiScore: number;
  lives: number;
  hp: number;
  combo: number;
  comboTimer: number;
  killed: number;
  shield: number;
  immortal: number;
  bonus: number;
  viewX: number;
  player: {
    x: number;
    y: number;
    sprite: string;
    frame: number;
    facing: number;
    alive: boolean;
    visible: boolean;
    action: string;
    expression: string;
  };
  enemiesInView: { id: number; kind: EnemyKind; x: number; sprite: string; frame: number }[];
  sounds: string[];
  events: {
    enemiesKilled: EnemyKind[];
    crateBroken: boolean;
    pickupsCollected: ('hp' | 'shield' | 'bonus' | 'wheel')[];
    playerHit: boolean;
    playerDied: boolean;
  };
}

interface TrackerState {
  bot: BotState;
  tick: number;
  prevLives: number;
  prevShield: number;
  prevBonus: number;
  prevShake: number;
  prevKilled: number;
  prevPlayerAlive: boolean;
  prevEnemies: Map<number, EnemyKind>;
  prevBoxes: Set<number>;
  launchedWheels: Set<number>;
}

let state: TrackerState | null = null;

function getHandles(): RecorderHandles {
  const hook = (window as unknown as { stickarcadeShot?: { _recorder?: RecorderHandles } }).stickarcadeShot;
  if (!hook?._recorder) throw new Error('Recorder handles not installed on window.stickarcadeShot');
  return hook._recorder;
}

const raf = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

async function waitForReady(h: RecorderHandles, hud: boolean): Promise<void> {
  h.shot.current = { sprites: false, hud, drawn: 0, ready: null };
  while (!h.shot.current.ready) await raf();
  await h.shot.current.ready;
  // Wait 2 drawn frames so textures, cast models, and menuState React sync settle completely
  const start = h.shot.current.drawn;
  while (h.shot.current.drawn < start + 2) await raf();
}

export async function initRun(seed: number, hud: boolean): Promise<void> {
  const h = getHandles();
  // First ensure CastLibrary & all stage/UI textures are fully loaded before tick 0
  await waitForReady(h, hud);

  h.stagedFaces.epoch++;
  h.stagedFaces.faces.clear();
  h.game.random = h.seeded(seed);
  h.game.reset();
  h.observe.current?.();
  h.game.start();
  // Skip the tutorial, matching src/shot.ts live()
  h.game.tutorial = null;
  h.game.guiVisible = h.game.canSpawn = true;
  h.game.sounds.length = 0;

  h.shot.current = { sprites: false, hud, drawn: 0, ready: h.shot.current?.ready ?? null };

  // Let React sync menuState from 'menu' -> 'playing' (hides HTML sound button)
  const start = h.shot.current.drawn;
  while (h.shot.current.drawn < start + 2) await raf();

  state = {
    bot: createBotState(),
    tick: 0,
    prevLives: h.game.lives,
    prevShield: h.game.shield,
    prevBonus: h.game.bonus,
    prevShake: h.game.shake,
    prevKilled: h.game.killed,
    prevPlayerAlive: h.game.player.alive,
    prevEnemies: new Map(),
    prevBoxes: new Set(),
    launchedWheels: new Set(),
  };
}

function advanceOneTick(h: RecorderHandles, st: TrackerState): TickEvent {
  const g = h.game;
  const tick = st.tick;

  stepBot(g, st.bot);
  g.accumulator = 0;
  g.advance(STEP);
  h.observe.current?.();
  const sounds = g.sounds.splice(0);

  // Compute current living enemies and boxes
  const curEnemies = new Map<number, EnemyKind>();
  const curBoxes = new Set<number>();
  const pickupsCollected: ('hp' | 'shield' | 'bonus' | 'wheel')[] = [];

  for (const e of g.actors) {
    if (!e.alive) continue;
    if (isEnemy(e)) curEnemies.set(e.id, e.kind);
    if (e.kind === 'box') curBoxes.add(e.id);
    if (e.kind === 'wheel' && e.vx !== 0 && !st.launchedWheels.has(e.id)) {
      st.launchedWheels.add(e.id);
      pickupsCollected.push('wheel');
    }
  }

  const enemiesKilled: EnemyKind[] = [];
  if (g.killed > st.prevKilled) {
    for (const [id, kind] of st.prevEnemies) {
      if (!curEnemies.has(id)) enemiesKilled.push(kind);
    }
  }

  let crateBroken = false;
  for (const id of st.prevBoxes) {
    if (!curBoxes.has(id)) {
      crateBroken = true;
      break;
    }
  }
  if (!crateBroken && sounds.some((s) => s.startsWith('snd_break'))) crateBroken = true;

  if (g.lives > st.prevLives) pickupsCollected.push('hp');
  if (g.shield > st.prevShield) pickupsCollected.push('shield');
  if (g.bonus > st.prevBonus) pickupsCollected.push('bonus');

  const playerHit = g.lives < st.prevLives || g.shake > st.prevShake;
  const playerDied = st.prevPlayerAlive && !g.player.alive;

  const enemiesInView: { id: number; kind: EnemyKind; x: number; sprite: string; frame: number }[] = [];
  for (const e of g.actors) {
    if (!e.alive || !isEnemy(e)) continue;
    if (e.x >= g.viewX - 40 && e.x <= g.viewX + g.width + 40) {
      enemiesInView.push({
        id: e.id,
        kind: e.kind,
        x: Math.round(e.x),
        sprite: e.sprite,
        frame: Math.round(e.frame * 100) / 100,
      });
    }
  }

  const entry: TickEvent = {
    tick,
    score: g.score,
    guiScore: g.guiScore,
    lives: g.lives,
    hp: g.lives,
    combo: g.combo,
    comboTimer: g.comboTimer,
    killed: g.killed,
    shield: g.shield,
    immortal: g.shield,
    bonus: g.bonus,
    viewX: Math.round(g.viewX * 100) / 100,
    player: {
      x: Math.round(g.player.x * 100) / 100,
      y: Math.round(g.player.y * 100) / 100,
      sprite: g.player.sprite,
      frame: Math.round(g.player.frame * 100) / 100,
      facing: g.player.sx,
      alive: g.player.alive,
      visible: g.player.visible,
      action: g.player.action,
      expression: h.getExpression(),
    },
    enemiesInView,
    sounds,
    events: {
      enemiesKilled,
      crateBroken,
      pickupsCollected,
      playerHit,
      playerDied,
    },
  };

  st.tick++;
  st.prevLives = g.lives;
  st.prevShield = g.shield;
  st.prevBonus = g.bonus;
  st.prevShake = g.shake;
  st.prevKilled = g.killed;
  st.prevPlayerAlive = g.player.alive;
  st.prevEnemies = curEnemies;
  st.prevBoxes = curBoxes;

  return entry;
}

/** Fast-forward `count` ticks without rendering/capturing, keeping observe/loops/face in sync. */
export function skipTicks(count: number): TickEvent[] {
  const h = getHandles();
  if (!state) throw new Error('initRun() must be called before skipTicks()');
  const log: TickEvent[] = [];
  for (let i = 0; i < count; i++) {
    log.push(advanceOneTick(h, state));
  }
  return log;
}

/** Step one tick and wait for 2 drawn frames before returning the tick's event record. */
export async function stepAndRender(): Promise<TickEvent> {
  const h = getHandles();
  if (!state) throw new Error('initRun() must be called before stepAndRender()');
  const entry = advanceOneTick(h, state);
  const s = h.shot.current!;
  s.drawn = 0;
  while (s.drawn < 2) await raf();
  return entry;
}

/** Query WebGL renderer info from the live canvas. */
export function getGlInfo(): { renderer: string; vendor: string; width: number; height: number } {
  const canvas = document.querySelector('canvas');
  if (!canvas) return { renderer: 'no-canvas', vendor: 'no-canvas', width: 0, height: 0 };
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) return { renderer: 'no-gl', vendor: 'no-gl', width: canvas.width, height: canvas.height };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)),
    vendor: ext ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR)),
    width: canvas.width,
    height: canvas.height,
  };
}
