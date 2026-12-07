// Dev only: the game's side of `bun run game:shot` (scripts/game-shot.ts). It puts the game in a
// fixed state and stops its clock, so a browser can photograph one frame of it. Vite leaves this
// module out of production builds.
import { GROUND, STEP } from './game/assets';
import { isEnemy, type Actor, type Game, type Kind } from './game/engine';

export type Place = Partial<Actor> & { kind: Kind; sprite: string; x: number };
/** Actors placed by hand, as concept-art/tools/scene.ts places them. */
export interface StagedScene {
  actors: Place[];
  /** The player's pose. Left out, the player is hidden. */
  player?: Partial<Actor>;
  /** The game's own state: the shield and bonus timers, the grey of the death fade, the tick. */
  game?: Partial<Pick<Game, 'shield' | 'bonus' | 'grayscale' | 'tickCount'>>;
}

/** What the game's frame loop reads while a shot is set up. */
export interface Shot {
  /** Draw the Cast as the Original's sprites, not as 3D models. */
  sprites: boolean;
  hud: boolean;
  /** Frames drawn since the state last changed. */
  drawn: number;
  /** The renderer's `ready`, filled in by the frame loop. */
  ready: Promise<void> | null;
}

export interface ShotHook {
  /** Show a staged scene, without the HUD. */
  stage(scene: StagedScene): void;
  /** Play the scripted run from its start to this tick and stop there, with the HUD. */
  live(tick: number): void;
  sprites(on: boolean): void;
  /** Resolves when the frame on screen shows the current state with everything loaded. */
  settle(): Promise<void>;
}

/** A seeded generator (mulberry32), so the scripted run is the same every time. */
function seeded(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createShot(game: Game, shot: { current: Shot | null }): ShotHook {
  const set = (hud: boolean) => {
    shot.current = { sprites: shot.current?.sprites ?? false, hud, drawn: 0, ready: null };
  };
  /** The scripted run's input: walk to the nearest enemy, face it, and punch or kick it. */
  const input = () => {
    const p = game.player;
    if (!p.visible || !p.alive) return;
    const foe = game.actors
      .filter((e) => e.alive && isEnemy(e))
      .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    const side = foe ? Math.sign(foe.x - p.x) || 1 : 0;
    if (!foe || (Math.abs(foe.x - p.x) < 110 && p.sx === side)) game.touchMove(0);
    else game.touchMove(side);
    if (foe && Math.abs(foe.x - p.x) < 110)
      game.attack(foe.kind === 'bean' || foe.kind === 'oct' ? 'kick' : 'punch');
  };
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  return {
    stage(scene) {
      game.reset();
      game.started = true;
      game.mode = 'playing';
      Object.assign(game, scene.game);
      Object.assign(game.player, { visible: !!scene.player, ...scene.player });
      for (const a of scene.actors) Object.assign(game.create(a.kind, a.x, a.y ?? GROUND, a.sprite), a);
      set(false);
    },
    live(to) {
      // Always from the start, with new actors: the renderer keeps what it saw of an actor (which
      // loop of its animation it is on), so a picture must not depend on the pictures before it.
      game.random = seeded(1);
      game.reset();
      game.start();
      // skip the tutorial, as a player with a high score does
      game.tutorial = null;
      game.guiVisible = game.canSpawn = true;
      for (let tick = 0; tick < to; tick++) {
        input();
        game.accumulator = 0;
        game.advance(STEP);
      }
      game.sounds.length = 0;
      set(true);
    },
    sprites(on) {
      if (!shot.current) throw new Error('Set up a shot first');
      shot.current = { ...shot.current, sprites: on, drawn: 0 };
    },
    async settle() {
      const s = () => shot.current!;
      while (!s().ready) await frame();
      await s().ready;
      const from = s().drawn;
      while (s().drawn < from + 2) await frame();
    },
  };
}
