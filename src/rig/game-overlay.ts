// Dev-only: draws each actor's rig over the running game, so the skeletons
// can be checked in real gameplay (facing, spin, tilt, fades, timing).
// Loaded by App.tsx only when import.meta.env.DEV; production never includes it.
// R toggles clean mode for recording footage: no rigs and no game UI (HUD,
// immortal glow, floating scores, prompts). Every load starts with rigs on.
import type { Actor, Game } from '../game/engine';
import { skeletonOf, type Character } from './character';
import { characters } from './characters';
import { drawSkeleton, type Projector } from './draw';
import { poseOnLoop } from './skeletons';
import { assets } from '../game/assets';

export interface RigOverlay {
  /** Clean mode (R): draw no rigs and hide the game UI, for recording footage. */
  readonly clean: boolean;
  draw(game: Game): void;
  dispose(): void;
}

export function createRigOverlay(stage: HTMLElement): RigOverlay {
  const owner = new Map<string, Character>();
  for (const c of characters) for (const name of Object.keys(c.rig.animations)) owner.set(name, c);

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  });
  stage.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;

  let clean = false;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'r' && e.key !== 'R') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest('dialog, input, textarea')) return;
    clean = !clean;
  };
  window.addEventListener('keydown', onKey);

  // Looping animations drawn as half a cycle swap limbs on every second loop;
  // the game does not count loops, so count wraps per actor here.
  const loops = new Map<number, { sprite: string; frame: number; loop: number }>();
  const loopOf = (e: Actor, frame: number) => {
    const s = loops.get(e.id);
    if (!s || s.sprite !== e.sprite) {
      loops.set(e.id, { sprite: e.sprite, frame, loop: 0 });
      return 0;
    }
    if (frame < s.frame) s.loop++;
    s.frame = frame;
    return s.loop;
  };

  function draw(game: Game) {
    const w = stage.clientWidth,
      h = stage.clientHeight,
      dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (clean) return;

    // logical game units → canvas pixels (the WebGL camera spans game.width × HEIGHT)
    const scale = (w / game.width) * dpr;
    const live = new Set<number>();
    for (const e of [...game.actors].sort((a, b) => b.depth - a.depth || a.id - b.id)) {
      if (!e.alive || !e.visible || !e.sprite) continue;
      const c = owner.get(e.sprite);
      const skeleton = c && skeletonOf(c, e.sprite);
      const sprite = assets.sprites[e.sprite];
      if (!c || !skeleton || !sprite) continue;
      live.add(e.id);
      const frame = Math.floor(Math.max(0, e.frame)) % sprite.frames.length;
      const pose = poseOnLoop(c.rig, e.sprite, frame, loopOf(e, frame));
      if (!pose) continue;
      // the same transform Batch.quad applies to the sprite (GameMaker angle is counter-clockwise)
      const a = (e.angle * Math.PI) / 180,
        cos = Math.cos(a),
        sin = Math.sin(a);
      const ox = (e.x | 0) - game.viewX;
      const proj: Projector = {
        point: (x, y) => {
          const px = (x + 0.5 - sprite.originX) * e.sx,
            py = (y + 0.5 - sprite.originY) * e.sy;
          return [(ox + px * cos + py * sin) * scale, (e.y - px * sin + py * cos) * scale];
        },
        zoom: scale * Math.max(Math.abs(e.sx), Math.abs(e.sy)) * 0.6,
        sx: e.sx,
        sy: e.sy,
        angle: -a,
      };
      drawSkeleton(ctx, skeleton, pose, proj, {
        alpha: Math.min(1, e.alpha) * 0.9,
        meta: c.rig.frameMeta?.[e.sprite]?.[frame],
      });
    }
    for (const id of loops.keys()) if (!live.has(id)) loops.delete(id);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(w - 118, h - 22, 114, 18);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('rig overlay · R', w - 112, h - 9);
  }

  return {
    get clean() {
      return clean;
    },
    draw,
    dispose() {
      window.removeEventListener('keydown', onKey);
      canvas.remove();
    },
  };
}
