import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import { assets } from './assets';
import type { CastLibrary } from './cast';
import { Game } from './engine';
import { applyMenuEffects } from './menu';
import { GameRenderer, renderFrameKey, type RenderFrameInput } from './render';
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
  test('stays identical on a display refresh between two ticks, and changes with the tick', () => {
    const game = new Game(853, new Scoreboard());
    applyMenuEffects(game, [{ type: 'start', tutorial: false }]);
    const input = makeInput(game);
    const key = renderFrameKey(input);
    game.advance(1 / 60); // half a tick: the simulation's clock moves, the picture does not
    expect(renderFrameKey(input)).toBe(key);
    game.advance(1 / 60);
    expect(renderFrameKey(input)).not.toBe(key);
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
