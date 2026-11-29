// Canvas drawing for the rig review page. Every position is converted from
// original sprite pixels; a pixel index x covers [x, x+1), so its centre is
// x + 0.5, matching scripts/rig-sheet.ts.
import type { Sprite } from '../game/types';
import { sideColor, type FrameMeta, type Pose, type SkeletonDef } from './skeletons';
import type { Box } from './timing';

export interface View {
  zoom: number;
  /** Screen position of the sprite origin (CSS px). */
  ox: number;
  oy: number;
  mirror: boolean;
}

/** Sprite pixel (relative to the sprite's top-left) → screen. */
export const toScreen = (v: View, sprite: Sprite, x: number, y: number): [number, number] => [
  v.ox + (v.mirror ? -1 : 1) * (x + 0.5 - sprite.originX) * v.zoom,
  v.oy + (y + 0.5 - sprite.originY) * v.zoom,
];

/** Screen → sprite pixel (continuous). */
export const toSprite = (v: View, sprite: Sprite, sx: number, sy: number): [number, number] => [
  ((sx - v.ox) / v.zoom) * (v.mirror ? -1 : 1) + sprite.originX - 0.5,
  (sy - v.oy) / v.zoom + sprite.originY - 0.5,
];

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  pages: HTMLImageElement[],
  sprite: Sprite,
  frame: number,
  v: View,
  alpha = 1,
) {
  const r = sprite.frames[frame];
  const img = r && pages[r.page];
  if (!r || !img) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.mirror ? -v.zoom : v.zoom, v.zoom);
  ctx.drawImage(img, r.x, r.y, r.w, r.h, -sprite.originX, -sprite.originY, r.w, r.h);
  ctx.restore();
}

export function drawGrid(ctx: CanvasRenderingContext2D, sprite: Sprite, v: View) {
  ctx.save();
  ctx.lineWidth = 1;
  for (let g = 0; g <= Math.max(sprite.width, sprite.height); g += 10) {
    const major = g % 50 === 0;
    ctx.strokeStyle = major ? 'rgba(120,255,200,0.28)' : 'rgba(0,0,0,0.16)';
    if (g <= sprite.width) {
      const [x] = toScreen(v, sprite, g - 0.5, 0);
      const [, y0] = toScreen(v, sprite, 0, -0.5);
      const [, y1] = toScreen(v, sprite, 0, sprite.height - 0.5);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, y0);
      ctx.lineTo(Math.round(x) + 0.5, y1);
      ctx.stroke();
    }
    if (g <= sprite.height) {
      const [, y] = toScreen(v, sprite, 0, g - 0.5);
      const [x0] = toScreen(v, sprite, -0.5, 0);
      const [x1] = toScreen(v, sprite, sprite.width - 0.5, 0);
      ctx.beginPath();
      ctx.moveTo(x0, Math.round(y) + 0.5);
      ctx.lineTo(x1, Math.round(y) + 0.5);
      ctx.stroke();
    }
  }
  // sprite frame outline
  const [ax, ay] = toScreen(v, sprite, -0.5, -0.5);
  const [bx, by] = toScreen(v, sprite, sprite.width - 0.5, sprite.height - 0.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(Math.min(ax, bx), ay, Math.abs(bx - ax), by - ay);
  ctx.restore();
}

/** Box relative to the sprite origin (gameplay space). */
export function drawBox(
  ctx: CanvasRenderingContext2D,
  box: Box,
  v: View,
  stroke: string,
  fill: string,
  label?: string,
) {
  const x0 = v.ox + (v.mirror ? -1 : 1) * box.left * v.zoom;
  const x1 = v.ox + (v.mirror ? -1 : 1) * (box.right + 1) * v.zoom;
  const y0 = v.oy + box.top * v.zoom,
    y1 = v.oy + (box.bottom + 1) * v.zoom;
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.fillRect(Math.min(x0, x1), y0, Math.abs(x1 - x0), y1 - y0);
  ctx.strokeRect(Math.min(x0, x1), y0, Math.abs(x1 - x0), y1 - y0);
  if (label) {
    ctx.fillStyle = stroke;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(label, Math.min(x0, x1) + 4, y0 - 5);
  }
  ctx.restore();
}

export function drawOrigin(ctx: CanvasRenderingContext2D, v: View, width: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, Math.round(v.oy) + 0.5);
  ctx.lineTo(width, Math.round(v.oy) + 0.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.moveTo(v.ox - 7, v.oy);
  ctx.lineTo(v.ox + 7, v.oy);
  ctx.moveTo(v.ox, v.oy - 7);
  ctx.lineTo(v.ox, v.oy + 7);
  ctx.stroke();
  ctx.restore();
}

/** Maps a sprite pixel (top-left = 0,0) to the screen, and gives the on-screen size of one pixel. */
export interface Projector {
  point: (x: number, y: number) => [number, number];
  /** Screen px per sprite px (line widths, joint dots). */
  zoom: number;
  /** Signed scale and rotation (radians, screen) applied to circle joints. */
  sx?: number;
  sy?: number;
  angle?: number;
}

export const viewProjector = (v: View, sprite: Sprite): Projector => ({
  point: (x, y) => toScreen(v, sprite, x, y),
  zoom: v.zoom,
});

export interface SkeletonStyle {
  alpha?: number;
  /** Override every colour (onion-skin ghosts). */
  tint?: string;
  labels?: boolean;
  meta?: FrameMeta;
  highlight?: string | null;
  joints?: boolean;
}

export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  skeleton: SkeletonDef,
  pose: Pose,
  proj: Projector,
  style: SkeletonStyle = {},
) {
  const side = new Map(skeleton.joints.map((j) => [j.id, j.side]));
  const inferred = new Set(style.meta?.inferred ?? []);
  const colour = (id: string) => style.tint ?? sideColor[side.get(id) ?? 'center'];
  const at = (id: string) => {
    const p = pose[id];
    return p ? proj.point(p[0], p[1]) : undefined;
  };
  const lw = Math.max(1.5, proj.zoom * 0.7);
  ctx.save();
  ctx.globalAlpha = style.alpha ?? 1;
  ctx.lineCap = 'round';
  // far side first so the near side draws on top, as the camera would see it
  const order = (id: string) => (side.get(id) === 'far' ? 0 : side.get(id) === 'center' ? 1 : 2);
  const bones = [...skeleton.bones].sort((a, b) => order(a[1]) - order(b[1]));
  for (const [a, b] of bones) {
    const p = at(a),
      q = at(b);
    if (!p || !q) continue;
    const guess = inferred.has(a) || inferred.has(b);
    ctx.setLineDash(guess ? [lw * 2, lw * 2] : []);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = lw + 2;
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineTo(...q);
    ctx.stroke();
    ctx.strokeStyle = colour(b);
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineTo(...q);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const [id, r] of Object.entries(skeleton.circles ?? {})) {
    const p = at(id);
    if (!p) continue;
    const [sx, sy] = style.meta?.scale?.[id] ?? [1, 1];
    ctx.strokeStyle = colour(id);
    ctx.globalAlpha = (style.alpha ?? 1) * 0.55;
    ctx.lineWidth = Math.max(1, lw * 0.6);
    ctx.beginPath();
    const rx = r * sx * proj.zoom * Math.abs(proj.sx ?? 1),
      ry = r * sy * proj.zoom * Math.abs(proj.sy ?? 1);
    ctx.ellipse(p[0], p[1], rx, ry, proj.angle ?? 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = style.alpha ?? 1;
  }
  if (style.joints !== false) {
    const radius = Math.max(2.5, proj.zoom * 1.5);
    for (const j of skeleton.joints) {
      const p = at(j.id);
      if (!p) continue;
      const hot = style.highlight === j.id;
      ctx.beginPath();
      ctx.arc(p[0], p[1], hot ? radius + 2.5 : radius, 0, Math.PI * 2);
      if (inferred.has(j.id)) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fill();
        ctx.strokeStyle = colour(j.id);
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = colour(j.id);
        ctx.fill();
        ctx.strokeStyle = hot ? '#fff' : 'rgba(0,0,0,0.85)';
        ctx.lineWidth = hot ? 2 : 1.25;
        ctx.stroke();
      }
    }
  }
  if (style.labels) {
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    for (const j of skeleton.joints) {
      const p = at(j.id);
      if (!p) continue;
      const text = j.id;
      const w = ctx.measureText(text).width;
      const x = p[0] + 8,
        y = p[1] - 8;
      ctx.fillStyle = 'rgba(10,12,16,0.78)';
      ctx.fillRect(x - 3, y - 7, w + 6, 14);
      ctx.fillStyle = colour(j.id);
      ctx.fillText(text, x, y);
    }
  }
  ctx.restore();
}
