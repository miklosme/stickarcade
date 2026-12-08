import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { assets, assetUrl, HEIGHT, layout, TOUCH_THRESHOLD } from './game/assets';
import { Game } from './game/engine';
import { InputDeviceTracker, KEYBOARD_MEDIA_QUERY } from './game/input-device';
import { Scoreboard } from './game/scores';
import { GameAudio } from './game/audio';
import { art, buttons, GameRenderer, ui, uiSpriteStyle, type GameButton } from './game/render';
import type { CastLibrary } from './game/cast';
import { loadCastLibrary } from './game/cast-load';
import { stage as paintedStage, stageNames } from './game/stage';
import type { Shot } from './shot';
import logo from './game/logo.json';

function Scene({
  game,
  textures,
  cast,
  audio,
  inputDevice,
  update,
  requestName,
  shot,
  observe,
}: {
  game: Game;
  textures: THREE.Texture[];
  cast: Promise<CastLibrary>;
  audio: GameAudio;
  inputDevice: InputDeviceTracker;
  update: () => void;
  requestName: () => Promise<string | null>;
  /** While set, the game stands still in the state `bun run game:shot` gave it (dev). */
  shot?: { current: Shot | null };
  /** Dev hook so `shot.live`/`shot.stage` can feed ticks into the renderer's plank tracker. */
  observe?: { current: (() => void) | null };
}) {
  const renderer = useMemo(() => new GameRenderer(textures, cast), [textures, cast]);
  const fingerprint = useRef('');
  const asking = useRef(false);
  useEffect(() => {
    if (observe) observe.current = () => renderer.observe(game);
    return () => {
      if (observe) observe.current = null;
      renderer.dispose();
    };
  }, [renderer, game, observe]);
  useFrame(({ gl }, delta) => {
    const still = shot?.current;
    if (!still && !document.hidden && !asking.current) game.advance(delta);
    audio.play(game.sounds.splice(0));
    renderer.hideUI = still ? !still.hud : false;
    renderer.sprites = still?.sprites ?? false;
    renderer.tutorialVariant = still?.tutorialVariant ?? inputDevice.current;
    renderer.render(gl, game);
    if (still) {
      still.ready ??= renderer.ready;
      still.drawn++;
    }
    const next = [
      game.mode,
      game.started,
      game.paused,
      game.guiVisible,
      game.guiShift,
      game.player.visible,
      game.player.alive,
      game.width,
      game.mobile,
    ].join(':');
    if (next !== fingerprint.current) {
      fingerprint.current = next;
      update();
    }
    if (game.needsName && !asking.current && !still) {
      asking.current = true;
      // The original game also asks for a name after the death animation.
      void requestName().then((name) => {
        game.saveName(name);
        game.accumulator = 0;
        asking.current = false;
        update();
      });
    }
  }, 1);
  return null;
}
export default function App() {
  const [size, setSize] = useState(() => layout(window.innerWidth, window.innerHeight));
  const game = useMemo(() => {
    let board: Scoreboard;
    try {
      board = new Scoreboard(window.localStorage);
    } catch {
      board = new Scoreboard();
    }
    return new Game(size.logicalWidth, board);
  }, []);
  const audio = useMemo(() => new GameAudio(), []);
  const inputDevice = useMemo(
    () =>
      new InputDeviceTracker({
        matchMedia: window.matchMedia.bind(window),
        maxTouchPoints: navigator.maxTouchPoints,
      }),
    [],
  );
  const [textures, setTextures] = useState<THREE.Texture[] | null>(null);
  const castRef = useRef<Promise<CastLibrary> | null>(null);
  const [, refresh] = useState(0);
  const update = () => refresh((n) => n + 1);
  const stage = useRef<HTMLDivElement>(null);
  // Dev builds can hold the game still in a given state for `bun run game:shot` (src/shot.ts).
  const shot = useRef<Shot | null>(null);
  const observe = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) {
      const host = window as unknown as { stickarcadeShot?: unknown };
      void import('./shot').then(({ createShot }) => (host.stickarcadeShot = createShot(game, shot, observe)));
      return () => {
        delete host.stickarcadeShot;
      };
    }
  }, [game]);
  const gestures = useRef(new Map<number, { anchor: number; movement: boolean }>());
  const [dialog, setDialog] = useState<'name' | 'leave' | null>(null);
  const answer = useRef<(value: string | null) => void>(() => {});
  const requestName = () =>
    new Promise<string | null>((resolve) => {
      answer.current = resolve;
      setDialog('name');
    });
  const closeDialog = (value: string | null) => {
    if (dialog === 'name') answer.current(value);
    if (dialog === 'leave' && value !== null) game.reset();
    setDialog(null);
    update();
  };
  useEffect(() => {
    // Read-only diagnostics for checking this port against the GMX source.
    // Vite removes this branch from production builds.
    if (!import.meta.env.DEV) return;
    const host = window as unknown as { stickarcadeSnapshot?: () => unknown };
    host.stickarcadeSnapshot = () => ({
      mode: game.mode,
      tick: game.tickCount,
      width: game.width,
      camera: game.camera,
      score: game.score,
      lives: game.lives,
      killed: game.killed,
      paused: game.paused,
      popIndex: game.popIndex,
      canSpawn: game.canSpawn,
      tutorial: game.tutorial
        ? {
            move: game.tutorial.move,
            left: game.tutorial.left,
            right: game.tutorial.right,
            taught: [...game.tutorial.taught],
            type: game.tutorial.type,
          }
        : null,
      player: {
        x: game.player.x,
        y: game.player.y,
        speed: game.player.speed,
        sx: game.player.sx,
        frame: game.player.frame,
        sprite: game.player.sprite,
        visible: game.player.visible,
      },
      actors: game.actors
        .filter((e) => !['skull', 'mud', 'float', 'plank', 'smoke'].includes(e.kind))
        .map((e) => ({ kind: e.kind, x: e.x, y: e.y, sprite: e.sprite, frame: e.frame })),
    });
    return () => {
      delete host.stickarcadeSnapshot;
    };
  }, [game]);
  useEffect(() => {
    let cancelled = false;
    let loaded: THREE.Texture[] = [];
    let loadedCast: CastLibrary | null = null;
    const loader = new THREE.TextureLoader();
    const castPromise = loadCastLibrary();
    castRef.current = castPromise;
    void castPromise
      .then((library) => {
        if (cancelled) library.dispose();
        else loadedCast = library;
      })
      .catch((error) => console.error('Unable to load the 3D cast models', error));
    // the Original's atlas pages, the painted Stage's layers, the logo, new-style 2D sprite art
    // pages, then remade 2D UI sprite pages, in the order the batch numbers them
    const paths = [
      ...assets.pages,
      ...stageNames.map((name) => paintedStage.layers[name]!.file),
      logo.file,
      ...art.pages.map((p) => p.file),
      ...ui.pages.map((p) => p.file),
    ];
    Promise.all([Promise.all(paths.map((path) => loader.loadAsync(assetUrl(path)))), audio.preload()])
      .then(([maps]) => {
        loaded = maps;
        maps.forEach((texture, i) => {
          texture.colorSpace = THREE.NoColorSpace;
          texture.minFilter = texture.magFilter = THREE.LinearFilter;
          // a Stage layer or the logo is drawn at about half its size on a small screen: mipmaps
          // keep it smooth; new-style 2D sprite art is 4x and adds anisotropy + negative LOD bias
          // in Batch so thin 1-game-px drips never blur outward from coarse mip levels
          texture.generateMipmaps = i >= assets.pages.length;
          if (texture.generateMipmaps) texture.minFilter = THREE.LinearMipmapLinearFilter;
          if (i >= assets.pages.length + stageNames.length + 1) texture.anisotropy = 4;
        });
        if (cancelled) maps.forEach((t) => t.dispose());
        else setTextures(maps);
      })
      .catch((error) => console.error('Unable to load the original game assets', error));
    return () => {
      cancelled = true;
      loaded.forEach((t) => t.dispose());
      loadedCast?.dispose();
      audio.dispose();
    };
  }, [audio]);
  useEffect(() => {
    const media = window.matchMedia('(pointer: coarse)');
    const fineMedia = window.matchMedia(KEYBOARD_MEDIA_QUERY);
    const resize = () => {
      const next = layout(window.innerWidth, window.innerHeight);
      game.resize(next.logicalWidth);
      game.mobile = media.matches || navigator.maxTouchPoints > 0;
      inputDevice.refresh();
      setSize(next);
      update();
    };
    resize();
    window.addEventListener('resize', resize);
    media.addEventListener('change', resize);
    fineMedia.addEventListener('change', resize);
    const handled = (key: string) =>
      ['ArrowLeft', 'ArrowRight', 's', 'S', 'd', 'D', 'Escape', 'Backspace', 'Enter'].includes(key);
    const down = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('dialog, input, textarea, [contenteditable]'))
        return;
      if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) return;
      if (!handled(event.key)) return;
      inputDevice.onKeyDown();
      event.preventDefault();
      audio.unlock();
      game.keyDown(event.key);
      update();
    };
    const up = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('dialog')) return;
      if (!handled(event.key)) return;
      event.preventDefault();
      game.keyUp(event.key);
    };
    const blur = () => {
      game.clearInput();
      game.move(0);
      gestures.current.clear();
      game.pause();
      update();
    };
    const visibility = () => {
      if (document.hidden) blur();
      game.accumulator = 0;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('resize', resize);
      media.removeEventListener('change', resize);
      fineMedia.removeEventListener('change', resize);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [game, audio, inputDevice]);
  const action = (id: string) => {
    audio.unlock();
    if (id === 'sound') audio.setEnabled(!audio.enabled);
    if (id === 'play') game.start();
    if (id === 'tutorial') game.start(true);
    if (id === 'scores') game.showScores();
    if (id === 'pause') game.pause();
    if (id === 'continue') game.resume();
    if (id === 'menu') game.backFromScores();
    if (id === 'back') setDialog('leave');
    if (id === 'punch' || id === 'kick') game.attack(id);
    if (id === 'x')
      window.open(
        `https://x.com/intent/tweet?text=${encodeURIComponent(`I just achieved ${game.score || game.board.entries[0]!.score} score in #StickArcade! https://stickarcade.miklos.dev`)}`,
        '_blank',
        'noopener,noreferrer',
      );
    update();
  };
  const point = (event: React.PointerEvent) => {
    const rect = stage.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * game.width) / rect.width,
      y: ((event.clientY - rect.top) * HEIGHT) / rect.height,
    };
  };
  const startGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || game.paused || game.mode !== 'playing') return;
    audio.unlock();
    if (event.pointerType === 'touch') {
      game.mobile = true;
      inputDevice.onTouch();
      update();
    }
    const p = point(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    const movement = p.x < game.width / 2;
    gestures.current.set(event.pointerId, { anchor: p.x, movement });
    if (!movement) game.attack(p.y < GROUND_LINE ? 'punch' : 'kick');
  };
  const moveGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestures.current.get(event.pointerId);
    if (!gesture?.movement) return;
    const p = point(event),
      delta = p.x - gesture.anchor;
    if (Math.abs(delta) > TOUCH_THRESHOLD) {
      const direction = Math.sign(delta);
      gesture.anchor = p.x - direction * TOUCH_THRESHOLD;
      game.touchMove(direction);
    }
  };
  const endGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const wasMoving = gestures.current.get(event.pointerId)?.movement;
    gestures.current.delete(event.pointerId);
    if (wasMoving && !Array.from(gestures.current.values()).some((g) => g.movement)) game.touchMove(0);
  };
  return (
    <main>
      <div
        ref={stage}
        className="game"
        role="application"
        aria-label="StickArcade. Left and right arrows to move, S to punch, D to kick. On touch screens, swipe the left side to move; tap the right side above the ground line to punch or below it to kick."
        style={{ width: size.width, height: size.height }}
        onPointerDownCapture={(event) => {
          if (event.pointerType === 'touch') inputDevice.onTouch();
        }}
        onPointerDown={startGesture}
        onPointerMove={moveGesture}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onLostPointerCapture={endGesture}
        onContextMenu={(event) => event.preventDefault()}
      >
        {textures && castRef.current && (
          <Canvas
            orthographic
            camera={{ position: [0, 0, 10] }}
            dpr={[1, 2]}
            gl={{
              antialias: true,
              alpha: false,
              powerPreference: 'high-performance',
              toneMapping: THREE.NoToneMapping,
            }}
          >
            <Scene
              game={game}
              textures={textures}
              cast={castRef.current}
              audio={audio}
              inputDevice={inputDevice}
              update={update}
              requestName={requestName}
              shot={shot}
              observe={observe}
            />
          </Canvas>
        )}
        {textures &&
          buttons(game).map((button) => (
            <OriginalButton key={button.id} button={button} scale={size.scale} action={action} />
          ))}
        {textures &&
          (game.mode === 'menu' || game.paused) &&
          (() => {
            const soundSprite = uiSpriteStyle('s_button_sound', audio.enabled ? 0 : 1, size.scale);
            return (
              <button
                type="button"
                className="sound-button"
                aria-label="Sound"
                aria-pressed={audio.enabled}
                title={audio.enabled ? 'Mute sound' : 'Enable sound'}
                style={{
                  right: 16 * size.scale,
                  bottom: 16 * size.scale,
                  width: 48 * size.scale,
                  height: 48 * size.scale,
                }}
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  action('sound');
                }}
              >
                {soundSprite && (
                  <span
                    className="sound-button-sprite"
                    aria-hidden="true"
                    style={{
                      width: soundSprite.width,
                      height: soundSprite.height,
                      backgroundImage: `url(${assetUrl(soundSprite.file)})`,
                      backgroundSize: soundSprite.backgroundSize,
                      backgroundPosition: soundSprite.backgroundPosition,
                    }}
                  />
                )}
              </button>
            );
          })()}
      </div>
      {dialog && <OriginalDialog kind={dialog} name={game.board.name} close={closeDialog} />}
    </main>
  );
}
function OriginalDialog({
  kind,
  name,
  close,
}: {
  kind: 'name' | 'leave';
  name: string;
  close: (value: string | null) => void;
}) {
  const element = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    element.current?.showModal();
  }, []);
  const label = kind === 'name' ? 'Your name is:' : 'Are you sure? Your progress will be lost.';
  return (
    <dialog
      ref={element}
      className="original-dialog"
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        close(null);
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          close(kind === 'name' ? input.current?.value || '' : 'yes');
        }}
      >
        <label htmlFor="player-name">{label}</label>
        {kind === 'name' && (
          <input
            id="player-name"
            ref={input}
            defaultValue={name}
            autoFocus
            maxLength={80}
            autoComplete="nickname"
          />
        )}
        <div className="dialog-buttons">
          <button type="submit">OK</button>
          <button type="button" onClick={() => close(null)}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
const GROUND_LINE = 380 - 70;
function OriginalButton({
  button,
  scale,
  action,
}: {
  button: GameButton;
  scale: number;
  action: (id: string) => void;
}) {
  const s = assets.sprites[button.sprite]!,
    factor = button.scale || 1;
  return (
    <button
      className="original-button"
      aria-label={button.label}
      style={{
        left: (button.x - s.originX * factor) * scale,
        top: (button.y - s.originY * factor) * scale,
        width: s.width * factor * scale,
        height: s.height * factor * scale,
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (button.press) {
          event.preventDefault();
          action(button.id);
        }
      }}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        if (!button.press || event.detail === 0) action(button.id);
      }}
    />
  );
}
