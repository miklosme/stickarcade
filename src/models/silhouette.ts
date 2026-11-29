// Silhouette check: the model, seen exactly as the game camera sees it, against
// the original sprite frame. The game's hitboxes were tuned to the sprites, so
// the outline is the one thing a model must not change.
import * as THREE from 'three';
import { assets } from '../game/assets';
import type { ModelMeta } from './types';

/** Inclusive sprite pixels, as in the sprite's own bbox. */
export interface PxBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface SilhouetteStats {
  width: number;
  height: number;
  spritePx: number;
  modelPx: number;
  /** Intersection over union of the two masks, 0..1. */
  iou: number;
  /** The same after filling enclosed holes in both (a ring head counts as a disc). */
  filledIou: number;
  /** Share of sprite pixels that have model within 1 px. Low = something is missing or too thin. */
  covered: number;
  /**
   * Share of model pixels that lie within 1 px of the sprite's outline with its
   * enclosed holes filled (a face inside a ring head is inside). Low = the
   * model sticks out.
   */
  inside: number;
  spriteBox: PxBox | null;
  modelBox: PxBox | null;
}

export interface SilhouetteReport extends SilhouetteStats {
  /** Enlarged picture of the comparison: see DIFF_COLORS. */
  diffUrl: string;
}

export const DIFF_COLORS = { both: '#cfd4dc', spriteOnly: '#ff4f5e', modelOnly: '#3fa9ff', none: '#1d2026' };

type Mask = Uint8Array;

function box(mask: Mask, w: number, h: number): PxBox | null {
  let left = w,
    right = -1,
    top = h,
    bottom = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[y * w + x]) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
  return right < 0 ? null : { left, right, top, bottom };
}

/** Fill every region of empty pixels that is not connected to the frame border. */
export function fillHoles(mask: Mask, w: number, h: number): Mask {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (mask[i] || outside[i]) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < w; x++) (push(x, 0), push(x, h - 1));
  for (let y = 0; y < h; y++) (push(0, y), push(w - 1, y));
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w,
      y = (i - x) / w;
    (push(x + 1, y), push(x - 1, y), push(x, y + 1), push(x, y - 1));
  }
  return outside.map((o) => (o ? 0 : 1));
}

function dilate(mask: Mask, w: number, h: number): Mask {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let dy = -1; dy <= 1 && !on; dy++)
        for (let dx = -1; dx <= 1 && !on; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && mask[yy * w + xx]) on = 1;
        }
      out[y * w + x] = on;
    }
  return out;
}

const count = (m: Mask) => m.reduce((n, v) => n + v, 0);
function iouOf(a: Mask, b: Mask) {
  let both = 0,
    either = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) both++;
    if (a[i] || b[i]) either++;
  }
  return either ? both / either : 1;
}
function within(a: Mask, near: Mask) {
  let hit = 0,
    total = 0;
  for (let i = 0; i < a.length; i++)
    if (a[i]) {
      total++;
      if (near[i]) hit++;
    }
  return total ? hit / total : 1;
}

/** Compare two masks of the sprite frame (row 0 = top). */
export function compareMasks(sprite: Mask, model: Mask, w: number, h: number): SilhouetteStats {
  return {
    width: w,
    height: h,
    spritePx: count(sprite),
    modelPx: count(model),
    iou: iouOf(sprite, model),
    filledIou: iouOf(fillHoles(sprite, w, h), fillHoles(model, w, h)),
    covered: within(sprite, dilate(model, w, h)),
    inside: within(model, dilate(fillHoles(sprite, w, h), w, h)),
    spriteBox: box(sprite, w, h),
    modelBox: box(model, w, h),
  };
}

const spriteMasks = new Map<string, Mask>();
function spriteMask(meta: ModelMeta, pages: HTMLImageElement[]): Mask {
  const key = `${meta.sprite}:${meta.frame}`;
  let mask = spriteMasks.get(key);
  if (!mask) {
    const s = assets.sprites[meta.sprite]!,
      f = s.frames[meta.frame]!;
    const canvas = document.createElement('canvas');
    canvas.width = f.w;
    canvas.height = f.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(pages[f.page]!, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    const data = ctx.getImageData(0, 0, f.w, f.h).data;
    mask = new Uint8Array(f.w * f.h);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3]! >= 128 ? 1 : 0;
    spriteMasks.set(key, mask);
  }
  return mask;
}

/** The drawn extent of the model's sprite frame, in inclusive sprite pixels. */
export function spriteBounds(meta: ModelMeta, pages: HTMLImageElement[]): PxBox {
  const s = assets.sprites[meta.sprite]!;
  return (
    box(spriteMask(meta, pages), s.width, s.height) ?? {
      left: 0,
      top: 0,
      right: s.width - 1,
      bottom: s.height - 1,
    }
  );
}

const SUPERSAMPLE = 4;
const flat = new THREE.MeshBasicMaterial({ color: 0xffffff });

/** The model's coverage of each sprite pixel in the game view (row 0 = top). */
function modelMask(gl: THREE.WebGLRenderer, object: THREE.Object3D, meta: ModelMeta): Mask {
  const s = assets.sprites[meta.sprite]!;
  const w = s.width,
    h = s.height,
    W = w * SUPERSAMPLE,
    H = h * SUPERSAMPLE;
  const camera = new THREE.OrthographicCamera(-s.originX, w - s.originX, s.originY, s.originY - h, 1, 4000);
  camera.position.set(0, 0, 2000);
  const scene = new THREE.Scene();
  scene.overrideMaterial = flat;
  const target = new THREE.WebGLRenderTarget(W, H);
  const parent = object.parent;
  const previous = gl.getRenderTarget();
  const color = gl.getClearColor(new THREE.Color()),
    alpha = gl.getClearAlpha();
  const pixels = new Uint8Array(W * H * 4);
  try {
    scene.add(object);
    gl.setRenderTarget(target);
    gl.setClearColor(0x000000, 1);
    gl.clear();
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, W, H, pixels);
  } finally {
    if (parent) parent.add(object);
    else scene.remove(object);
    gl.setRenderTarget(previous);
    gl.setClearColor(color, alpha);
    target.dispose();
  }
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++)
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          // The render target's row 0 is the bottom of the frame.
          const py = H - 1 - (y * SUPERSAMPLE + sy);
          if (pixels[(py * W + x * SUPERSAMPLE + sx) * 4]! > 127) on++;
        }
      mask[y * w + x] = on * 2 >= SUPERSAMPLE * SUPERSAMPLE ? 1 : 0;
    }
  return mask;
}

function diffPicture(sprite: Mask, model: Mask, w: number, h: number, scale = 3): string {
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = DIFF_COLORS.none;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = sprite[y * w + x],
        b = model[y * w + x];
      if (!a && !b) continue;
      ctx.fillStyle = a && b ? DIFF_COLORS.both : a ? DIFF_COLORS.spriteOnly : DIFF_COLORS.modelOnly;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  return canvas.toDataURL('image/png');
}

/** Render `object` in the game view and compare it with the model's sprite frame. */
export function measureSilhouette(
  gl: THREE.WebGLRenderer,
  object: THREE.Object3D,
  meta: ModelMeta,
  pages: HTMLImageElement[],
): SilhouetteReport {
  const s = assets.sprites[meta.sprite]!;
  const sprite = spriteMask(meta, pages),
    model = modelMask(gl, object, meta);
  return {
    ...compareMasks(sprite, model, s.width, s.height),
    diffUrl: diffPicture(sprite, model, s.width, s.height),
  };
}
