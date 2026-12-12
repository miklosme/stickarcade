// Soft contact shadows on the ground under the Cast (DESIGN.md "Light").
//
// Drawn onto the grass blades right where each grounded object meets the grass (game y ≈ 368..373)
// in a single multiplicative pass right after `groundScene`, masked by the `ground` layer's alpha:
//   - only painted grass pixels are darkened (never the bushes, sky, or Cast legs in gaps);
//   - the bright yellow grass lip face (y >= 374) stays clean and un-barred, matching the concept
//     frames (`scene-action.webp`, `scene-crate-burst.webp`);
//   - poses are sampled on the same timeline as the Cast, so
//     shadows stay in lockstep with the 3D models and respect hidden/sunk parts (`scale ≈ 0`);
//   - overlapping shadows combine smoothly via `max` without crushing to black;
//   - the shadow keeps a cool-olive green hue on the yellow-green grass, never black or grey;
//   - `GameRenderer.sprites = true` skips this pass completely, keeping 2D frames pixel-identical.
import * as THREE from 'three';
import type { BakedAnimation } from '../anim/clip';
import { forEachSkeletonPiece } from '../anim/skeleton-debris';
import { beanDeathField } from '../anim/bean';
import type { SolvedPose } from '../anim/solve';
import { clamp, GROUND } from './assets';
import type { CastLibrary, PreparedModel } from './cast';
import type { Actor, Game } from './engine';
import { actorAngle, actorFrame, actorScreenX, actorY, castSprite, smoothPose } from './motion';
import { stage } from './stage';

export interface ContactShadow {
  /** Center X in screen game pixels (moves with camera and screen shake). */
  cx: number;
  /** Center Y in screen game pixels (inside the grass blades where feet meet the ground). */
  cy: number;
  /** Horizontal soft-edge radius (game px). */
  rx: number;
  /** Vertical half-height (game px). */
  ry: number;
  /** Half-length of the horizontal capsule flat core (0 = pure ellipse). */
  flatSpan: number;
  /** Peak shadow coverage in [0, 1]. */
  strength: number;
}

const MAX_SHADOWS = 32;
/** Vertical band spanning the grass blades where feet meet the ground (game px). */
const BAND_TOP = 366.5;
const BAND_BOTTOM = 374.0;
const SHADOW_Y = 369.8;
const BASE_RY = 2.8;

/** Sun is up and to the right: contact shadows lean slightly left (game px). */
const SUN_LEAN_X = -2.0;
/** Height above GROUND at which an airborne actor's shadow fades to zero (game px). */
const MAX_HEIGHT = 160;
/** Cool-olive multiplier on yellow-green grass (DESIGN.md: shadows keep their colour). */
const SHADOW_TINT = new THREE.Vector3(0.5, 0.62, 0.36);

/** Minimum per-axis scale for a solved part to count as visible (catches GONE / GONE_BONE / HIDDEN). */
const VISIBLE_SCALE = 0.05;

const vertexShader = `
varying vec2 vPos;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragmentShader = `
uniform int uCount;
uniform vec4 uPos[${MAX_SHADOWS}]; // cx, cy, rx, ry
uniform vec4 uOpt[${MAX_SHADOWS}]; // strength, flatSpan, 0, 0
uniform vec3 uTint;
uniform sampler2D uGround;
uniform vec4 uGroundRect; // viewX - groundX, groundY, groundW, groundH
uniform float uHasGround;
varying vec2 vPos;

void main() {
  float grassAlpha = 1.0;
  if (uHasGround > 0.5) {
    vec2 uv = vec2(
      (vPos.x + uGroundRect.x) / uGroundRect.z,
      1.0 - (vPos.y - uGroundRect.y) / uGroundRect.w
    );
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    grassAlpha = texture2D(uGround, uv).a * inside;
    if (grassAlpha <= 0.01) discard;
  }

  float cover = 0.0;
  for (int i = 0; i < ${MAX_SHADOWS}; i++) {
    if (i >= uCount) break;
    vec4 p = uPos[i];
    vec4 o = uOpt[i];
    float dx = max(abs(vPos.x - p.x) - o.y, 0.0) / max(p.z, 0.001);
    float dy = (vPos.y - p.y) / max(p.w, 0.001);
    float d2 = dx * dx + dy * dy;
    if (d2 < 1.0) {
      float falloff = 1.0 - d2;
      float s = falloff * falloff * o.x;
      cover = max(cover, s);
    }
  }

  // Smoothly fade the lower edge before the bright grass lip so wide shadows never end on a flat row.
  float lipFade = 1.0 - smoothstep(370.6, 373.4, vPos.y);
  cover *= grassAlpha * lipFade;
  vec3 mul = mix(vec3(1.0), uTint, cover);
  gl_FragColor = vec4(mul, 1.0);
}
`;

/** Transforms a model-space point (+X right, +Y up) to screen game pixels (+X right, +Y down). */
function toScreen(
  localX: number,
  localY: number,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
): [number, number] {
  const rx = localX * sx * cos - localY * sy * sin;
  const ry = localX * sx * sin + localY * sy * cos;
  return [drawX + rx, drawY - ry];
}

/** True when a solved part is actually drawn (not shrunk to GONE / GONE_BONE / HIDDEN). */
function isPartVisible(pose: SolvedPose, partName: string): boolean {
  const part = pose.parts[partName];
  if (!part) return false;
  return part.scale.x > VISIBLE_SCALE && part.scale.y > VISIBLE_SCALE && part.scale.z > VISIBLE_SCALE;
}

/** Smooth height fade & shrink as an actor leaves the ground. */
function airborneScale(height: number): { fade: number; shrink: number; lean: number } {
  if (height <= 0) return { fade: 1, shrink: 1, lean: SUN_LEAN_X };
  const t = clamp(height / MAX_HEIGHT, 0, 1);
  const inv = 1 - t;
  return {
    fade: inv * inv,
    shrink: 1 - 0.45 * t,
    lean: SUN_LEAN_X - 4 * t,
  };
}

function makeShadow(
  minX: number,
  maxX: number,
  height: number,
  baseStrength: number,
  alpha: number,
  edgeSoftness: number,
  out: ContactShadow[],
) {
  const { fade, shrink, lean } = airborneScale(height);
  const strength = baseStrength * fade * clamp(alpha, 0, 1);
  if (strength < 0.015) return;
  const halfWidth = (maxX - minX) * 0.5 * shrink;
  const cx = (minX + maxX) * 0.5 + lean;
  const rx = Math.max(6, edgeSoftness * shrink);
  const flatSpan = Math.max(0, halfWidth - rx * 0.55);
  const ry = BASE_RY * (0.85 + 0.15 * shrink);
  out.push({ cx, cy: SHADOW_Y, rx, ry, flatSpan, strength });
}

function collectCrateShadow(
  pose: SolvedPose,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  const ids = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const;
  const pts: [number, number][] = [];
  for (const id of ids) {
    const j = pose.joints[id];
    if (j) pts.push(toScreen(j.x, j.y, drawX, drawY, sx, sy, cos, sin));
  }
  if (pts.length < 4) return;
  let maxY = -Infinity;
  let fullMinX = Infinity;
  let fullMaxX = -Infinity;
  for (const [px, py] of pts) {
    if (py > maxY) maxY = py;
    if (px < fullMinX) fullMinX = px;
    if (px > fullMaxX) fullMaxX = px;
  }
  const height = Math.max(0, GROUND - maxY);
  let lowMinX = Infinity;
  let lowMaxX = -Infinity;
  for (const [px, py] of pts) {
    if (maxY - py <= 22) {
      if (px < lowMinX) lowMinX = px;
      if (px > lowMaxX) lowMaxX = px;
    }
  }
  const lowWidth = lowMaxX - lowMinX;
  const center = (fullMinX + fullMaxX) * 0.5;
  const flatOnGround = lowWidth > 30;
  const minX = flatOnGround ? lowMinX - 1 : Math.min(lowMinX, center - 18);
  const maxX = flatOnGround ? lowMaxX + 1 : Math.max(lowMaxX, center + 18);
  // A grounded 3D crate casts a soft contact shadow along its base in the grass blades;
  // a tilted/rolling crate overhangs slightly on its raised side.
  const baseStrength = flatOnGround ? 0.4 : 0.36;
  makeShadow(minX, maxX, height, baseStrength, alpha, 12, out);
}

interface PieceSpan {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Collects shadows for a biped death animation from only its visible solved parts, clustered by proximity. */
function collectBipedDeathShadow(
  model: PreparedModel,
  pose: SolvedPose,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  const spans: PieceSpan[] = [];
  const screen = (id: string): [number, number] | null => {
    const j = pose.joints[id];
    return j ? toScreen(j.x, j.y, drawX, drawY, sx, sy, cos, sin) : null;
  };

  if (!model.spec) return;
  // Visible bones (from -> to).
  for (const bone of model.spec.bones) {
    if (!isPartVisible(pose, bone.part)) continue;
    const a = screen(bone.from);
    const b = screen(bone.to);
    if (!a && !b) continue;
    const pts = a && b ? [a, b] : [(a ?? b)!];
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1]));
    const maxY = Math.max(...pts.map((p) => p[1]));
    // Skip pieces sunk below the grass or high above the ground.
    if (minY > GROUND - 6) continue;
    if (GROUND - maxY > 55) continue;
    spans.push({ minX, maxX, minY, maxY });
  }

  // Visible attachments (skull, shield, head, etc.).
  for (const att of model.spec.attach) {
    if (!isPartVisible(pose, att.part)) continue;
    const p = screen(att.joint);
    if (!p) continue;
    const radius = att.part === 'skull' || att.part === 'head' ? 14 : att.part === 'socket_shield' ? 14 : 6;
    const minY = p[1] - radius;
    const maxY = p[1] + radius;
    if (minY > GROUND - 6) continue;
    if (GROUND - maxY > 55) continue;
    spans.push({ minX: p[0] - radius * 0.7, maxX: p[0] + radius * 0.7, minY, maxY });
  }

  clusterShadows(spans, alpha, out);
}

function clusterShadows(spans: PieceSpan[], alpha: number, out: ContactShadow[]) {
  if (!spans.length) return;

  // Cluster pieces along X so scattered debris never bridges a wide shadow across empty grass.
  spans.sort((a, b) => a.minX - b.minX);
  const clusters: PieceSpan[] = [spans[0]!];
  for (let i = 1; i < spans.length; i++) {
    const cur = spans[i]!;
    const prev = clusters.at(-1)!;
    if (cur.minX <= prev.maxX + 26) {
      prev.maxX = Math.max(prev.maxX, cur.maxX);
      prev.minY = Math.min(prev.minY, cur.minY);
      prev.maxY = Math.max(prev.maxY, cur.maxY);
    } else {
      clusters.push({ ...cur });
    }
  }

  for (const c of clusters) {
    // Vertical prominence above GROUND: flat/nearly-sunk debris fades out instead of casting a dark bar.
    const aboveGround = GROUND - c.minY;
    const prominence = clamp((aboveGround - 8) / 28, 0, 1);
    if (prominence <= 0.05) continue;
    const height = Math.max(0, GROUND - c.maxY);
    makeShadow(c.minX - 3, c.maxX + 3, height, 0.52 * prominence, alpha, 9, out);
  }
}

function collectBipedShadow(
  model: PreparedModel,
  sprite: string,
  pose: SolvedPose,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  if (sprite.endsWith('_die')) {
    collectBipedDeathShadow(model, pose, drawX, drawY, sx, sy, cos, sin, alpha, out);
    return;
  }

  const screen = (id: string): [number, number] | null => {
    const j = pose.joints[id];
    return j ? toScreen(j.x, j.y, drawX, drawY, sx, sy, cos, sin) : null;
  };

  // Thin stick legs with a high pelvis occlude very little grass: emit a small, soft shadow
  // under each foot individually so thin legs never bridge a wide dark bar across empty grass.
  const footStrength = 0.32;
  for (const id of ['nearFoot', 'farFoot']) {
    const p = screen(id);
    if (!p) continue;
    const h = Math.max(0, GROUND - p[1]);
    makeShadow(p[0] - 4, p[0] + 4, h, footStrength, alpha, 8, out);
  }

  // Wide low-hanging gear (e.g., a shield or grounded blade) occludes a much broader patch of grass.
  const shieldTip = screen('shieldTip');
  if (shieldTip) {
    const h = Math.max(0, GROUND - shieldTip[1]);
    if (h < 35) {
      makeShadow(shieldTip[0] - 14, shieldTip[0] + 14, h, 0.84, alpha, 11, out);
    }
  }
  const swordTip = screen('swordTip');
  if (swordTip) {
    const h = Math.max(0, GROUND - swordTip[1]);
    if (h < 22) {
      makeShadow(swordTip[0] - 5, swordTip[0] + 5, h, 0.34, alpha, 8, out);
    }
  }
}

function collectOctopusShadow(
  pose: SolvedPose,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  const { back, front, base, crown } = pose.joints;
  if (!back || !front || !base) return;
  const emerged = crown ? crown.y - base.y : 40;
  // Fade smoothly to zero when sunk underground (s_oct_create) or melted flat (late s_oct_die).
  const emergeFactor = clamp((emerged - 8) / 26, 0, 1);
  if (emergeFactor <= 0.02) return;
  const pBack = toScreen(back.x, base.y, drawX, drawY, sx, sy, cos, sin);
  const pFront = toScreen(front.x, base.y, drawX, drawY, sx, sy, cos, sin);
  const minX = Math.min(pBack[0], pFront[0]);
  const maxX = Math.max(pBack[0], pFront[0]);
  const baseScreen = toScreen(base.x, base.y, drawX, drawY, sx, sy, cos, sin);
  const height = Math.max(0, GROUND - baseScreen[1]);
  // Wide solid dome sitting directly in the grass creates strong ambient occlusion at its base.
  makeShadow(minX - 1, maxX + 1, height, 0.6 * emergeFactor, alpha, 11, out);
}

function collectBeanShadow(
  sprite: string,
  frameIdx: number,
  pose: SolvedPose,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
  beanFlight?: number,
) {
  if (sprite === 's_bean_die') {
    // Emit soft contact shadows under the disintegrating ink blobs (clustered along X so
    // separated upper and lower ink masses each cast their own shadow without bridging empty grass).
    const field = beanDeathField(frameIdx, beanFlight);
    const spans: { minX: number; maxX: number; height: number; weight: number }[] = [];
    for (const b of field.blobs) {
      if (b.radius.x < 1.8 || b.radius.y < 0.8) continue;
      const p = toScreen(b.position.x, b.position.y, drawX, drawY, sx, sy, cos, sin);
      const bottomY = p[1] + b.radius.y * Math.abs(sy);
      const height = Math.max(0, GROUND - bottomY);
      if (height > 65) continue;
      const hw = b.radius.x * Math.abs(sx) * 0.92;
      const weight = clamp((b.radius.y - 0.8) / 8.0, 0.15, 1.0);
      spans.push({ minX: p[0] - hw, maxX: p[0] + hw, height, weight });
    }
    if (!spans.length) return;
    spans.sort((a, b) => a.minX - b.minX);
    const clusters = [{ ...spans[0]! }];
    for (let i = 1; i < spans.length; i++) {
      const cur = spans[i]!;
      const prev = clusters.at(-1)!;
      if (cur.minX <= prev.maxX + 10) {
        prev.maxX = Math.max(prev.maxX, cur.maxX);
        prev.height = Math.min(prev.height, cur.height);
        prev.weight = Math.max(prev.weight, cur.weight);
      } else {
        clusters.push({ ...cur });
      }
    }
    for (const c of clusters) {
      makeShadow(c.minX, c.maxX, c.height, 0.6 * c.weight, alpha, 8, out);
    }
    return;
  }

  const { back, front } = pose.joints;
  if (!back || !front) return;
  const pBack = toScreen(back.x, back.y, drawX, drawY, sx, sy, cos, sin);
  const pFront = toScreen(front.x, front.y, drawX, drawY, sx, sy, cos, sin);
  const minX = Math.min(pBack[0], pFront[0]);
  const maxX = Math.max(pBack[0], pFront[0]);
  let maxY = -Infinity;
  for (const id of ['nearFoot', 'farFoot', 'base']) {
    const j = pose.joints[id];
    if (j) {
      const p = toScreen(j.x, j.y, drawX, drawY, sx, sy, cos, sin);
      if (p[1] > maxY) maxY = p[1];
    }
  }
  const height = maxY > -Infinity ? Math.max(0, GROUND - maxY) : 0;
  // Compact dark body sitting right on the grass occludes strongly directly under its base.
  makeShadow(minX - 1, maxX + 1, height, 0.62, alpha, 9, out);
}

function collectSheepShadow(
  sprite: string,
  pose: SolvedPose,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  if (sprite === 's_sheep_dead') {
    const body = pose.joints.body;
    const p = toScreen(body?.x ?? 0, body?.y ?? -10, drawX, drawY, sx, sy, cos, sin);
    const radius = 24 * Math.abs(sy);
    const height = Math.max(0, GROUND - (p[1] + radius));
    const halfW = 18 * Math.abs(sx);
    // Bright white wool puff bounces abundant light onto the grass blades in front of it.
    makeShadow(p[0] - halfW, p[0] + halfW, height, 0.05, alpha, 12, out);
    return;
  }
  const hoofIds = ['nearBackHoof', 'farBackHoof', 'nearFrontHoof', 'farFrontHoof'] as const;
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of hoofIds) {
    const j = pose.joints[id];
    if (!j) continue;
    const p = toScreen(j.x, j.y, drawX, drawY, sx, sy, cos, sin);
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  if (minX > maxX) return;
  const height = Math.max(0, GROUND - maxY);
  // Thin hooves under a raised bright white fleece cast only a light, soft shadow.
  makeShadow(minX - 2, maxX + 2, height, 0.22, alpha, 10, out);
}

// Interpolate the contact landmarks between the same baked keys the mixer samples.
// Alternate loops swap near/far limbs, leaving the footprint unchanged.
function shadowPose(anim: BakedAnimation, frame: number): SolvedPose {
  const index = Math.floor(frame);
  const pose = anim.poses[index]!;
  if (Number.isInteger(frame) || !smoothPose(anim.name)) return pose;
  const keys = anim.curveJoints;
  const time = Math.min(frame, anim.clip.duration) * (keys ? (keys.length - 1) / anim.clip.duration : 1);
  const i = Math.floor(time);
  const a = keys ? keys[i]! : pose.joints;
  const b = keys ? keys[i + 1] : anim.poses[(i + 1) % anim.poses.length]?.joints;
  if (time === i || !b) return { ...pose, joints: a };
  const joints: SolvedPose['joints'] = {};
  for (const id in a) joints[id] = b[id] ? a[id]!.clone().lerp(b[id]!, time - i) : a[id]!;
  return { ...pose, joints };
}

function collectActorShadow(
  e: Actor,
  g: Game,
  library: CastLibrary,
  out: ContactShadow[],
  beanFlightOf?: (actor: Actor) => number | undefined,
) {
  if (!e.visible || !e.alive || e.alpha <= 0 || e.sx === 0 || e.sy === 0 || !e.sprite) return;
  const drawX = actorScreenX(g, e);
  const drawY = actorY(g, e);
  const cull = e.sprite === 's_bean_die' || e.sprite === 's_skeleton_die' ? 240 : 160;
  if (drawX < -cull || drawX > g.width + cull) return;

  // Saw wheel: thin circular disc touching the ground at its bottom tangent chord (radius 45, engine.ts).
  if (e.kind === 'wheel' || e.sprite === 's_powerup_wheel') {
    const radius = 45 * Math.abs(e.sy);
    const height = Math.max(0, GROUND - (drawY + radius));
    const halfW = 20 * Math.abs(e.sx);
    makeShadow(drawX - halfW, drawX + halfW, height, 0.6, e.alpha, 13, out);
    return;
  }

  const sprite = castSprite(e);
  const entry = library.bySprite.get(sprite);
  if (!entry || !entry.anim || !entry.model.spec) return;

  const { model, anim } = entry;
  const frame = Math.max(0, actorFrame(g, e, sprite)) % anim.count;
  const rad = (actorAngle(g, e) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  if (sprite === 's_skeleton_die') {
    const spans: PieceSpan[] = [];
    forEachSkeletonPiece(e.id, frame, (x, y, halfW, halfH) => {
      const [cx, cy] = toScreen(x, y, drawX, drawY, e.sx, e.sy, cos, sin);
      const w = halfW * Math.abs(e.sx);
      const h = halfH * Math.abs(e.sy);
      if (cy - h <= GROUND - 6 && cy + h >= GROUND - 55)
        spans.push({ minX: cx - w, maxX: cx + w, minY: cy - h, maxY: cy + h });
    });
    clusterShadows(spans, e.alpha, out);
    return;
  }
  const pose = shadowPose(anim, frame);
  switch (model.id) {
    case 'models/crate':
      collectCrateShadow(pose, drawX, drawY, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/stickman':
    case 'models/skeleton':
      collectBipedShadow(model, sprite, pose, drawX, drawY, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/octopus':
      collectOctopusShadow(pose, drawX, drawY, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/bean':
      collectBeanShadow(
        sprite,
        Math.floor(frame),
        pose,
        drawX,
        drawY,
        e.sx,
        e.sy,
        cos,
        sin,
        e.alpha,
        out,
        sprite === 's_bean_die' ? beanFlightOf?.(e) : undefined,
      );
      break;
    case 'models/sheep':
      collectSheepShadow(sprite, pose, drawX, drawY, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
  }
}

/** Collects all ground contact shadows for the current game frame. */
export function collectShadows(
  g: Game,
  library: CastLibrary,
  beanFlightOf?: (actor: Actor) => number | undefined,
): ContactShadow[] {
  const out: ContactShadow[] = [];
  for (const e of g.actors) {
    if (e.kind === 'skull' || e.kind === 'mud' || e.kind === 'float') continue;
    collectActorShadow(e, g, library, out, beanFlightOf);
    if (out.length >= MAX_SHADOWS) break;
  }
  return out;
}

export class ShadowRenderer {
  private scene = new THREE.Scene();
  private geometry = new THREE.PlaneGeometry(1, 1);
  private material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private posUniforms: THREE.Vector4[];
  private optUniforms: THREE.Vector4[];
  private groundRect = new THREE.Vector4(
    0,
    stage.layers.ground!.y,
    stage.layers.ground!.w,
    stage.layers.ground!.h,
  );

  constructor(groundTexture?: THREE.Texture) {
    this.posUniforms = Array.from({ length: MAX_SHADOWS }, () => new THREE.Vector4());
    this.optUniforms = Array.from({ length: MAX_SHADOWS }, () => new THREE.Vector4());
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uCount: { value: 0 },
        uPos: { value: this.posUniforms },
        uOpt: { value: this.optUniforms },
        uTint: { value: SHADOW_TINT },
        uGround: { value: groundTexture ?? null },
        uGroundRect: { value: this.groundRect },
        uHasGround: { value: groundTexture ? 1 : 0 },
      },
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  render(
    gl: THREE.WebGLRenderer,
    g: Game,
    library: CastLibrary,
    camera: THREE.OrthographicCamera,
    beanFlightOf?: (actor: Actor) => number | undefined,
  ) {
    const shadows = collectShadows(g, library, beanFlightOf);
    const count = Math.min(shadows.length, MAX_SHADOWS);
    if (count === 0) return;

    for (let i = 0; i < count; i++) {
      const s = shadows[i]!;
      this.posUniforms[i]!.set(s.cx, s.cy, s.rx, s.ry);
      this.optUniforms[i]!.set(s.strength, s.flatSpan, 0, 0);
    }
    this.groundRect.x = g.viewX - stage.layers.ground!.x;
    this.material.uniforms.uCount!.value = count;
    const bandHeight = BAND_BOTTOM - BAND_TOP;
    this.mesh.position.set(g.width * 0.5, BAND_TOP + bandHeight * 0.5, 0);
    this.mesh.scale.set(g.width, bandHeight, 1);
    gl.render(this.scene, camera);
  }

  /** Precompile the contact-shadow program into the currently bound world render target. */
  warmup(gl: THREE.WebGLRenderer, camera: THREE.OrthographicCamera): Promise<THREE.Object3D> {
    return gl.compileAsync(this.scene, camera);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
