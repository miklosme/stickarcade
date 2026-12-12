import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import { assets, GROUND, STEP } from './assets';
import type { CastLibrary } from './cast';
import { SoundGame } from './sound-game';
import { Game } from './engine';
import { applyMenuEffects } from './menu';
import {
  art,
  ui,
  GameRenderer,
  RenderClock,
  WorldResolution,
  renderFrameKey,
  worldFrameKey,
  type RenderFrameInput,
} from './render';
import { Scoreboard } from './scores';
import { stageNames } from './stage';

function makeInput(game = new Game(853, new Scoreboard())): RenderFrameInput {
  return {
    game,
    renderer: {
      revision: 0,
      hideUI: false,
      promptOpen: false,
      sprites: false,
      tutorialVariant: 'keyboard',
    },
    bufferWidth: 853,
    bufferHeight: 480,
    canvasWidth: 853,
    canvasHeight: 480,
    dpr: 1,
    epoch: 0,
  };
}

describe('renderFrameKey', () => {
  test('a stationary world stays cached between ticks', () => {
    const game = new Game(853, new Scoreboard());
    const input = makeInput(game);
    const key = renderFrameKey(input);
    game.advance(1 / 60); // half a tick: the simulation's clock moves, the picture does not
    expect(renderFrameKey(input)).toBe(key);
    game.advance(1 / 60);
    expect(renderFrameKey(input)).not.toBe(key);
  });

  test('the running intro redraws between ticks even while the camera is stationary', () => {
    const game = new SoundGame();
    game.start();
    game.advance(STEP);
    const input = makeInput(game);
    const key = worldFrameKey(input);
    game.advance(STEP / 2);
    expect(worldFrameKey(input)).not.toBe(key);
  });

  test('a moving Stage invalidates the world between ticks, while pause keeps it cached', () => {
    const game = new SoundGame();
    const input = makeInput(game);
    game.player.x += 60;
    game.advance(STEP);
    const initial = worldFrameKey(input);
    game.advance(1 / 120);
    expect(worldFrameKey(input)).not.toBe(initial);
    game.paused = true;
    const paused = worldFrameKey(input);
    game.advance(1 / 120);
    expect(worldFrameKey(input)).toBe(paused);
  });

  test('changes on tick, pause fade-in, resume, menu transitions, resize, and between-tick player input', () => {
    const game = new Game(853, new Scoreboard());
    const input = makeInput(game);
    let prev = renderFrameKey(input);
    const expectChanged = (label: string) => {
      const next = renderFrameKey(input);
      expect(next, label).not.toBe(prev);
      prev = next;
    };

    // Menu -> scores -> menu
    applyMenuEffects(game, [{ type: 'showScores' }]);
    expectChanged('showScores');
    applyMenuEffects(game, [{ type: 'backFromScores' }]);
    expectChanged('backFromScores');

    // Start game (without ticking yet)
    applyMenuEffects(game, [{ type: 'start', tutorial: false }]);
    expectChanged('start');

    // Tick advances
    game.tick();
    expectChanged('tick');

    // Make player visible and guiVisible for input + pause checks
    game.player.visible = true;
    game.guiVisible = true;
    expectChanged('player visible + guiVisible');

    // Turn left between ticks (flips player.sx immediately)
    game.keyDown('ArrowLeft');
    expectChanged('turn left');

    // Punch between ticks (switches player.sprite/action/frame immediately)
    game.attack('punch');
    expectChanged('attack');

    // Pause -> pauseOpaque fade ticks (tickCount stands still while paused!) -> resume
    applyMenuEffects(game, [{ type: 'pause' }]);
    expectChanged('pause');
    const tickAtPause = game.tickCount;
    game.tick();
    expect(game.tickCount).toBe(tickAtPause);
    expectChanged('pauseOpaque fade step 1');
    game.tick();
    expectChanged('pauseOpaque fade step 2');
    applyMenuEffects(game, [{ type: 'resume' }]);
    expectChanged('resume');

    // Resize game width
    game.resize(1024);
    expectChanged('game.resize');
  });

  test('changes on renderer inputs, revision bump, buffer/canvas size/DPR, and epoch', () => {
    const input = makeInput();
    const base = renderFrameKey(input);

    expect(renderFrameKey({ ...input, renderer: { ...input.renderer, revision: 1 } })).not.toBe(base);
    expect(renderFrameKey({ ...input, renderer: { ...input.renderer, hideUI: true } })).not.toBe(base);
    expect(renderFrameKey({ ...input, renderer: { ...input.renderer, promptOpen: true } })).not.toBe(base);
    expect(renderFrameKey({ ...input, renderer: { ...input.renderer, sprites: true } })).not.toBe(base);
    expect(renderFrameKey({ ...input, renderer: { ...input.renderer, tutorialVariant: 'touch' } })).not.toBe(
      base,
    );
    expect(renderFrameKey({ ...input, bufferWidth: 1706 })).not.toBe(base);
    expect(renderFrameKey({ ...input, bufferHeight: 960 })).not.toBe(base);
    expect(renderFrameKey({ ...input, canvasWidth: 853.5 })).not.toBe(base);
    expect(renderFrameKey({ ...input, canvasHeight: 480.5 })).not.toBe(base);
    expect(renderFrameKey({ ...input, dpr: 2 })).not.toBe(base);
    expect(renderFrameKey({ ...input, epoch: 1 })).not.toBe(base);
  });

  test('worldFrameKey stays identical when only UI inputs (thumbstick or pause fade) change', () => {
    const game = new Game(853, new Scoreboard());
    const input = makeInput(game);
    const w0 = worldFrameKey(input);
    const f0 = renderFrameKey(input);

    // Moving the touch Thumbstick changes renderFrameKey (UI redraw) without invalidating worldFrameKey.
    const withStick: RenderFrameInput = {
      ...input,
      renderer: {
        ...input.renderer,
        stick: { active: true, baseX: 120, baseY: 320, knobX: 165, alpha: 1, hint: 0, nag: false },
      },
    };
    expect(renderFrameKey(withStick)).not.toBe(f0);
    expect(worldFrameKey(withStick)).toBe(w0);

    // Pause overlay fade-in (`pauseOpaque`) also stays UI-only.
    game.pauseOpaque = 0.35;
    expect(renderFrameKey(input)).not.toBe(f0);
    expect(worldFrameKey(input)).toBe(w0);

    // Advancing a tick invalidates worldFrameKey.
    game.tick();
    expect(worldFrameKey(input)).not.toBe(w0);
  });
});

test('the Stage stays lit when leaving the title before the Cast loads', () => {
  const game = new Game(853, new Scoreboard());
  const count = assets.pages.length + stageNames.length + 1 + art.pages.length + ui.pages.length;
  const textures = Array.from({ length: count }, () => new THREE.Texture());
  const renderer = new GameRenderer(textures, new Promise<CastLibrary>(() => {}));
  const gl = {
    domElement: new EventTarget(),
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(853, 480),
    setRenderTarget() {},
    setClearColor() {},
    clear() {},
    render() {},
  } as unknown as THREE.WebGLRenderer;
  try {
    renderer.render(gl, game);
    expect(renderer.worldBatch.lit).toBe(true);
    applyMenuEffects(game, [{ type: 'showScores' }]);
    renderer.render(gl, game);
    expect(renderer.worldBatch.lit).toBe(true);
    applyMenuEffects(game, [{ type: 'backFromScores' }, { type: 'start', tutorial: false }]);
    renderer.render(gl, game);
    expect(renderer.worldBatch.lit).toBe(true);
  } finally {
    renderer.dispose();
  }
});

describe('GameRenderer.revision', () => {
  test('increments when the Cast library promise resolves', async () => {
    const textures = Array.from(
      { length: assets.pages.length + stageNames.length + 1 },
      () => new THREE.Texture(),
    );
    let resolveCast!: (lib: CastLibrary) => void;
    const cast = new Promise<CastLibrary>((r) => {
      resolveCast = r;
    });
    const renderer = new GameRenderer(textures, cast);
    expect(renderer.revision).toBe(0);
    resolveCast({ models: new Map(), bySprite: new Map(), dispose() {} });
    await renderer.ready;
    expect(renderer.revision).toBe(1);
    renderer.dispose();
  });
});

describe('world resolution', () => {
  test('keeps the normal cadence and isolated stalls sharp, backs off under sustained load', () => {
    const resolution = new WorldResolution();
    const size = new THREE.Vector2();
    let now = 0;
    const frame = (ms: number, width = 1440, height = 810) => {
      resolution.fit(size.set(width, height), (now += ms));
      return size.toArray();
    };
    for (let i = 0; i < 60; i++) expect(frame(i % 9 ? 33 : 120)).toEqual([1440, 810]);
    expect(frame(3000)).toEqual([1440, 810]);
    for (let i = 0; i < 10; i++) frame(70);
    expect(frame(33)).toEqual([1152, 648]);
    expect(frame(33, 960, 540)).toEqual([960, 540]);
    for (let i = 0; i < 10; i++) frame(80, 960, 540);
    expect(frame(33, 960, 540)).toEqual([853, 480]);
    for (let i = 0; i < 14; i++) expect(frame(100, 640, 360)).toEqual([640, 360]);
  });
});

test('live presentation tops out at 60 fps without changing simulation time', () => {
  for (const hz of [30, 60, 90, 120, 144, 165, 240]) {
    const clock = new RenderClock();
    const game = new Game();
    let draws = 0;
    for (let i = 0; i < hz * 2; i++) {
      game.advance(1 / hz);
      if (clock.due(1 / hz)) draws++;
    }
    expect(draws).toBe(2 * Math.min(60, hz));
    expect(game.tickCount).toBe(60);
    expect(clock.due(0.5)).toBe(true);
    expect(clock.due(1 / 120)).toBe(false);
  }
});

test('the Bean ink field and grass mask move together between ticks without moving the game', () => {
  const game = new SoundGame();
  game.player.x += 30;
  game.advance(STEP);
  const mud = game.create('mud', 930.25, GROUND, 's_bean_mud');
  mud.frame = 10;
  const count = assets.pages.length + stageNames.length + 1 + art.pages.length + ui.pages.length;
  const textures = Array.from({ length: count }, () => new THREE.Texture());
  const renderer = new GameRenderer(textures, new Promise<CastLibrary>(() => {}));
  const ink: number[] = [];
  const mask: number[] = [];
  const gl = {
    domElement: new EventTarget(),
    extensions: { has: () => false },
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(853, 480),
    setRenderTarget() {},
    setClearColor() {},
    clear() {},
    render(scene: THREE.Scene) {
      for (const mesh of scene.children) {
        if (!(mesh instanceof THREE.Mesh)) continue;
        if (mesh.geometry.attributes.aWeight) ink.push(mesh.geometry.attributes.position.getX(0));
        const uniforms = mesh.material.uniforms;
        if (uniforms?.uField && uniforms.uGroundRect) mask.push(uniforms.uGroundRect.value.x);
      }
    },
  } as unknown as THREE.WebGLRenderer;
  try {
    const start = game.viewX;
    renderer.render(gl, game);
    game.advance(STEP / 2);
    renderer.render(gl, game);
    expect(ink).toHaveLength(2);
    expect(ink[1]! - ink[0]!).toBeCloseTo(-2.5);
    expect(mask.at(-1)! - mask[0]!).toBeCloseTo(2.5);
    expect(game.viewX).toBe(start);
    expect(game.camera).toBe(start);
    expect(mud.x).toBe(930.25);
    expect(game.tickCount).toBe(1);
  } finally {
    renderer.dispose();
  }
});
