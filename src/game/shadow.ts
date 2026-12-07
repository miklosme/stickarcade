// Soft contact shadows on the ground under the Cast (DESIGN.md "Light").
//
// Drawn onto the top surface of the painted ground strip (y = 372..382) in a single multiplicative
// pass right after `groundScene`, so:
//   - the grass blades above y = 372 stay bright in front of the Cast's feet;
//   - the Cast's bodies/legs and the bushes behind them are never darkened;
//   - the hanging grass lip below y = 382 and the soil stay untouched;
//   - overlapping shadows combine smoothly via `max` without crushing to black;
//   - the shadow keeps a cool deep-green hue on the yellow-green grass, never black or grey;
//   - `GameRenderer.sprites = true` skips this pass completely, keeping 2D frames pixel-identical.
import * as THREE from 'three';
import { clamp, GROUND } from './assets';
import type { CastLibrary } from './cast';
import type { Actor, Game } from './engine';

export interface ContactShadow {
  /** Center X in screen game pixels (moves with camera and screen shake). */
  cx: number;
  /** Center Y in screen game pixels (on the top surface of the grass band). */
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
/** Vertical band on the top grass surface where contact shadows sit (game px). */
const BAND_TOP = 371.0;
const BAND_BOTTOM = 380.5;
const SHADOW_Y = 375.6;
const BASE_RY = 3.9;

/** Sun is up and to the right: contact shadows lean slightly left (game px). */
const SUN_LEAN_X = -3.5;
/** Height above GROUND at which an airborne actor's shadow fades to zero (game px). */
const MAX_HEIGHT = 165;
/** Deep cool-olive multiplier on yellow-green grass (DESIGN.md: shadows keep their colour). */
const SHADOW_TINT = new THREE.Vector3(0.46, 0.56, 0.38);

const NON_LOOPING = new Set([
  's_stickman_die',
  's_skeleton_die',
  's_oct_die',
  's_oct_create',
  's_bean_die',
  's_sheep_dead',
]);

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
varying vec2 vPos;

void main() {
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

/** Reads an actor's joint in model space, linearly blended on fractional frames. */
function sampleJoints(
  poses: { joints: Record<string, THREE.Vector3> }[],
  sprite: string,
  frame: number,
): Record<string, [number, number]> {
  const count = poses.length;
  const pos = Math.max(0, frame) % count;
  const f0 = Math.floor(pos) % count;
  const frac = pos - Math.floor(pos);
  const f1 = NON_LOOPING.has(sprite) ? Math.min(count - 1, f0 + 1) : (f0 + 1) % count;
  const j0 = poses[f0]!.joints;
  const j1 = poses[f1]!.joints;
  const out: Record<string, [number, number]> = {};
  for (const id of Object.keys(j0)) {
    const a = j0[id]!;
    const b = frac > 1e-4 ? j1[id] : undefined;
    out[id] = b ? [a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac] : [a.x, a.y];
  }
  return out;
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
  const halfWidth = ((maxX - minX) * 0.5) * shrink;
  const cx = (minX + maxX) * 0.5 + lean;
  const rx = Math.max(8, edgeSoftness * shrink);
  const flatSpan = Math.max(0, halfWidth - rx * 0.55);
  const ry = BASE_RY * (0.85 + 0.15 * shrink);
  out.push({ cx, cy: SHADOW_Y, rx, ry, flatSpan, strength });
}

function collectCrateShadow(
  joints: Record<string, [number, number]>,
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
    const j = joints[id];
    if (j) pts.push(toScreen(j[0], j[1], drawX, drawY, sx, sy, cos, sin));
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
  // Bottom corners near the lowest point define the contact base; when tipped on one corner,
  // blend toward a narrower footprint around that corner instead of the full diagonal.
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
  const minX = lowWidth > 30 ? lowMinX - 2 : Math.min(lowMinX, center - 24);
  const maxX = lowWidth > 30 ? lowMaxX + 2 : Math.max(lowMaxX, center + 24);
  makeShadow(minX, maxX, height, 0.72, alpha, 15, out);
}

function collectBipedShadow(
  modelId: string,
  sprite: string,
  joints: Record<string, [number, number]>,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  const isDeath = sprite.endsWith('_die');
  const screen = (id: string): [number, number] | null => {
    const j = joints[id];
    return j ? toScreen(j[0], j[1], drawX, drawY, sx, sy, cos, sin) : null;
  };

  if (isDeath) {
    // Fallen body or scattered bones: span all pieces still near/above the ground.
    let minX = Infinity;
    let maxX = -Infinity;
    let lowestY = -Infinity;
    for (const id of Object.keys(joints)) {
      const p = screen(id);
      if (!p) continue;
      // Ignore bones that have already sunk below the ground in s_skeleton_die.
      if (p[1] > GROUND + 5) continue;
      if (p[1] > lowestY) lowestY = p[1];
      if (GROUND - p[1] <= 55) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
      }
    }
    if (minX <= maxX) {
      const height = Math.max(0, GROUND - lowestY);
      makeShadow(minX - 6, maxX + 6, height, 0.55, alpha, 14, out);
    }
    return;
  }

  const contacts: { x: number; h: number; pad: number }[] = [];
  for (const id of ['nearFoot', 'farFoot']) {
    const p = screen(id);
    if (p) contacts.push({ x: p[0], h: Math.max(0, GROUND - p[1]), pad: 10 });
  }
  if (modelId === 'models/skeleton') {
    const shieldTip = screen('shieldTip');
    if (shieldTip) {
      const h = Math.max(0, GROUND - shieldTip[1]);
      if (h < 35) contacts.push({ x: shieldTip[0], h, pad: 12 });
    }
  }
  if (!contacts.length) return;

  // Separate grounded/low contacts from high kicked feet.
  const low = contacts.filter((c) => c.h <= 34);
  if (low.length) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minH = Infinity;
    for (const c of low) {
      minX = Math.min(minX, c.x - c.pad);
      maxX = Math.max(maxX, c.x + c.pad);
      minH = Math.min(minH, c.h);
    }
    const baseStrength = modelId === 'models/skeleton' ? 0.64 : 0.60;
    const spread = maxX - minX;
    if (spread > 48 && low.length >= 2) {
      // Wide stride: one soft shadow spanning the stride, reinforced under any planted foot.
      makeShadow(minX + 4, maxX - 4, minH + 10, baseStrength * 0.68, alpha, 16, out);
      for (const c of low) {
        if (c.h <= 10) makeShadow(c.x - 13, c.x + 13, c.h, baseStrength, alpha, 13, out);
      }
    } else {
      makeShadow(minX, maxX, minH, baseStrength, alpha, 14, out);
    }
  } else {
    let minX = Infinity;
    let maxX = -Infinity;
    let minH = Infinity;
    for (const c of contacts) {
      minX = Math.min(minX, c.x - c.pad);
      maxX = Math.max(maxX, c.x + c.pad);
      minH = Math.min(minH, c.h);
    }
    makeShadow(minX, maxX, minH, 0.58, alpha, 14, out);
  }
}

function collectOctopusShadow(
  joints: Record<string, [number, number]>,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  const back = joints.back;
  const front = joints.front;
  const base = joints.base;
  const crown = joints.crown;
  if (!back || !front || !base) return;
  const emerged = crown ? crown[1] - base[1] : 40;
  if (emerged <= 2) return;
  const pBack = toScreen(back[0], base[1], drawX, drawY, sx, sy, cos, sin);
  const pFront = toScreen(front[0], base[1], drawX, drawY, sx, sy, cos, sin);
  let minX = Math.min(pBack[0], pFront[0]);
  let maxX = Math.max(pBack[0], pFront[0]);
  const baseScreen = toScreen(base[0], base[1], drawX, drawY, sx, sy, cos, sin);
  const height = Math.max(0, GROUND - baseScreen[1]);
  // Fade in smoothly as the octopus rises out of the ground (s_oct_create).
  const emergeFactor = clamp(emerged / 24, 0, 1);
  makeShadow(minX - 2, maxX + 2, height, 0.68 * emergeFactor, alpha, 15, out);
}

function collectBeanShadow(
  sprite: string,
  frame: number,
  joints: Record<string, [number, number]>,
  drawX: number,
  drawY: number,
  sx: number,
  sy: number,
  cos: number,
  sin: number,
  alpha: number,
  out: ContactShadow[],
) {
  if (sprite === 's_bean_die') {
    // Procedural ink splash dissolves by frame 15 (see src/anim/bean.ts).
    const u = clamp((frame - 6) / 9, 0, 1);
    const dissolve = 1 - u * u * (3 - 2 * u);
    if (dissolve <= 0.02) return;
    const lower = joints.lowerCut ?? [0, 10];
    const p = toScreen(lower[0], 0, drawX, drawY, sx, sy, cos, sin);
    const halfW = 16 * dissolve;
    makeShadow(p[0] - halfW, p[0] + halfW, 0, 0.56 * dissolve, alpha, 12, out);
    return;
  }
  const back = joints.back;
  const front = joints.front;
  if (!back || !front) return;
  const pBack = toScreen(back[0], back[1], drawX, drawY, sx, sy, cos, sin);
  const pFront = toScreen(front[0], front[1], drawX, drawY, sx, sy, cos, sin);
  const minX = Math.min(pBack[0], pFront[0]);
  const maxX = Math.max(pBack[0], pFront[0]);
  // Lowest foot or base gives the bean's small hop height during s_bean_run.
  let maxY = -Infinity;
  for (const id of ['nearFoot', 'farFoot', 'base']) {
    const j = joints[id];
    if (j) {
      const p = toScreen(j[0], j[1], drawX, drawY, sx, sy, cos, sin);
      if (p[1] > maxY) maxY = p[1];
    }
  }
  const height = maxY > -Infinity ? Math.max(0, GROUND - maxY) : 0;
  makeShadow(minX - 2, maxX + 2, height, 0.62, alpha, 12, out);
}

function collectSheepShadow(
  sprite: string,
  joints: Record<string, [number, number]>,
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
    // Grounded dead sheep (burst) or bouncing sheepball (effects, live-*).
    const body = joints.body ?? [0, -10];
    const p = toScreen(body[0], body[1], drawX, drawY, sx, sy, cos, sin);
    const radius = 24 * Math.abs(sy);
    const height = Math.max(0, GROUND - (p[1] + radius));
    const halfW = 28 * Math.abs(sx);
    makeShadow(p[0] - halfW, p[0] + halfW, height, 0.64, alpha, 14, out);
    return;
  }
  const hoofIds = ['nearBackHoof', 'farBackHoof', 'nearFrontHoof', 'farFrontHoof'] as const;
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of hoofIds) {
    const j = joints[id];
    if (!j) continue;
    const p = toScreen(j[0], j[1], drawX, drawY, sx, sy, cos, sin);
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  if (minX > maxX) return;
  const height = Math.max(0, GROUND - maxY);
  makeShadow(minX - 4, maxX + 4, height, 0.62, alpha, 15, out);
}

function collectActorShadow(
  e: Actor,
  g: Game,
  library: CastLibrary,
  out: ContactShadow[],
) {
  if (!e.visible || !e.alive || e.alpha <= 0 || e.sx === 0 || e.sy === 0 || !e.sprite) return;
  const drawX = (e.x | 0) - g.viewX;
  // Cull actors far off-screen.
  if (drawX < -160 || drawX > g.width + 160) return;

  // Saw wheel: rolls/bounces on the ground (radius 45, engine.ts).
  if (e.kind === 'wheel') {
    const radius = 45 * Math.abs(e.sy);
    const height = Math.max(0, GROUND - (e.y + radius));
    const halfW = 28 * Math.abs(e.sx);
    makeShadow(drawX - halfW, drawX + halfW, height, 0.66, e.alpha, 15, out);
    return;
  }

  const entry = library.bySprite.get(e.sprite);
  if (!entry) return;

  const { model, anim } = entry;
  const joints = sampleJoints(anim.poses, e.sprite, e.frame);
  const rad = (e.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  switch (model.id) {
    case 'models/crate':
      collectCrateShadow(joints, drawX, e.y, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/stickman':
    case 'models/skeleton':
      collectBipedShadow(model.id, e.sprite, joints, drawX, e.y, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/octopus':
      collectOctopusShadow(joints, drawX, e.y, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/bean':
      collectBeanShadow(e.sprite, e.frame, joints, drawX, e.y, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
    case 'models/sheep':
      collectSheepShadow(e.sprite, joints, drawX, e.y, e.sx, e.sy, cos, sin, e.alpha, out);
      break;
  }
}

/** Collects all ground contact shadows for the current game frame. */
export function collectShadows(g: Game, library: CastLibrary): ContactShadow[] {
  const out: ContactShadow[] = [];
  for (const e of g.actors) {
    if (e.kind === 'skull' || e.kind === 'mud' || e.kind === 'float') continue;
    collectActorShadow(e, g, library, out);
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

  constructor() {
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
  ) {
    const shadows = collectShadows(g, library);
    const count = Math.min(shadows.length, MAX_SHADOWS);
    if (count === 0) return;

    for (let i = 0; i < count; i++) {
      const s = shadows[i]!;
      this.posUniforms[i]!.set(s.cx, s.cy, s.rx, s.ry);
      this.optUniforms[i]!.set(s.strength, s.flatSpan, 0, 0);
    }
    this.material.uniforms.uCount!.value = count;
    const bandHeight = BAND_BOTTOM - BAND_TOP;
    this.mesh.position.set(g.width * 0.5, BAND_TOP + bandHeight * 0.5, 0);
    this.mesh.scale.set(g.width, bandHeight, 1);
    gl.render(this.scene, camera);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
