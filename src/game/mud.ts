// Procedural grass-masked Bean ground splash particle system (DESIGN.md, RENDERING.md).
//
// Replaces the static 2D `s_bean_mud` sprite with a deterministic, stateless particle splash that
// paints ONLY the painted Stage's grass blades and hanging grass tufts (never air/sky/bushes above
// and never orange-red soil or its shadow below).
//
// Two-pass rendering into a compact grass-band target (`BAND_TOP..BAND_BOTTOM`):
//   1. Accumulate deterministic liquid ink particles (impact splats, upright grass-blade spray,
//      gravity drips along hanging tufts, and outer satellite beads) as an additive metaball
//      density field so touching blobs and drips fuse smoothly with concave liquid necks.
//   2. Composite the fused 3D-domed ink surface onto `worldTarget`, shaded with the Stage's
//      upper-right sun in the Bean's charcoal-black ink palette (`cast-bean-ink.ts`), modulated
//      subtly by the painted grass's tuft creases, strictly clipped by `grassBladeMask`, and
//      faded uniformly by the frozen engine's `actor.alpha` (`alphaLoss = 0.005`).
import * as THREE from 'three';
import { clamp, HEIGHT, VIEW_WIDTH } from './assets';
import type { Actor, Game } from './engine';
import { stage } from './stage';

export type MudActorInput = Pick<
  Actor,
  'id' | 'sprite' | 'x' | 'y' | 'sx' | 'sy' | 'frame' | 'alpha' | 'color'
>;

export type MudParticleKind = 'splat' | 'spray' | 'drip' | 'drop';

export interface MudParticle {
  /** Screen-space X center in game pixels. */
  x: number;
  /** Screen-space Y center in game pixels. */
  y: number;
  /** Semi-axis along local X (width for drips) in game pixels. */
  rx: number;
  /** Semi-axis along local Y (length for drips) in game pixels. */
  ry: number;
  /** Rotation in radians in screen space (+X right, +Y down). */
  rot: number;
  /** Metaball field strength weight. */
  weight: number;
  /** 0 = organic rounded blob/splat, 1 = tapered liquid drip/streak. */
  shape: 0 | 1;
  /** Deterministic per-particle seed in [0, 1) for subtle organic silhouette wobble. */
  seed: number;
  /** Semantic particle tier for tests and tuning. */
  kind: MudParticleKind;
}

export const MUD_SPRITE = 's_bean_mud';

export function isMudSprite(sprite: string): boolean {
  return sprite === MUD_SPRITE;
}

/** Vertical band covering all standing grass blades and hanging grass tufts in ground.webp (game px). */
export const MUD_BAND_TOP = 360;
export const MUD_BAND_BOTTOM = 408;
const BAND_HEIGHT = MUD_BAND_BOTTOM - MUD_BAND_TOP;

const PARTICLES_PER_ACTOR = 52;
const MAX_PARTICLES = 128;
const QUAD_PAD = 1.28;
const OFFSCREEN_MARGIN = 180;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 32-bit Murmur3-style integer hash for deterministic per-particle variation. */
function hash32(x: number): number {
  let h = x | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function rand01(actorId: number, index: number, channel: number): number {
  const mixed = hash32(
    Math.imul(actorId + 1, 0x9e3779b1) ^
      Math.imul(index + 1, 0x85ebca77) ^
      Math.imul(channel + 1, 0xc2b2ae3d),
  );
  return mixed / 4294967296;
}

/**
 * Classifies a pixel of `public/assets/stage/ground.webp` (sRGB `[0, 1]` RGBA at `gameY`) as grass
 * blade / hanging grass tuft (`1`) vs air/sky/bushes (`0`) or orange-red soil / soil shadow (`0`).
 * Mirrors the GLSL mask in `mudCompositeFragmentShader` so unit tests verify the exact classifier.
 */
export function grassBladeMask(r: number, g: number, b: number, a: number, gameY: number): number {
  if (a <= 0.01 || gameY >= 406) return 0;
  // Standing grass blades along the top fringe (gy ≈ 361..373.5): texture alpha isolates each blade.
  const topBlade = 1 - smoothstep(372.5, 374.0, gameY);
  // Upper hanging grass tuft interior (gy < 391): strictly above soil everywhere in ground.webp,
  // keeping dark olive crease lines between hanging tufts inside the mask.
  const upperTuft = 1 - smoothstep(389.5, 391.5, gameY);
  // Lower hanging grass tuft lobes (gy ≈ 391..405): yellow-green grass (g/r ≈ 0.72..1.05, g - b > 0.08)
  // separates cleanly from orange-red soil and dark red-brown soil shadow (g/r ≈ 0.18..0.50).
  const gr = g / Math.max(r, 0.004);
  const chroma = smoothstep(0.56, 0.7, gr) * smoothstep(0.03, 0.08, g - b);
  const yCut = 1 - smoothstep(404.5, 406.0, gameY);
  return a * Math.max(topBlade, Math.max(upperTuft, chroma)) * yCut;
}

/**
 * Pure, stateless particle emitter for one `s_bean_mud` actor. Appends active ink splash particles
 * to `out`. Depends only on `actor` and `viewX` (never wall-clock time or Math.random).
 */
export function emitMudActor(actor: MudActorInput, viewX: number, out: MudParticle[]): void {
  if (!isMudSprite(actor.sprite)) return;
  if (actor.alpha <= 0 || actor.sx === 0 || actor.sy === 0) return;

  const frame = clamp(actor.frame, 0, 10);
  const dir = actor.sx < 0 ? -1 : 1;
  const absSx = Math.abs(actor.sx);
  const absSy = Math.abs(actor.sy);
  const originX = (actor.x | 0) - viewX;
  const originY = actor.y;

  // Approximate bean impact point just above the grass where the ink spray originates.
  const launchLocalX = -10;
  const launchY = originY - 22 * absSy;

  for (let i = 0; i < PARTICLES_PER_ACTOR; i++) {
    const u0 = rand01(actor.id, i, 0);
    const u1 = rand01(actor.id, i, 1);
    const u2 = rand01(actor.id, i, 2);
    const u3 = rand01(actor.id, i, 3);
    const u4 = rand01(actor.id, i, 4);
    const u5 = rand01(actor.id, i, 5);
    const u6 = rand01(actor.id, i, 6);

    if (i < 10) {
      // Tier 0: Core impact ink pools along the upper grass edge & blade roots.
      // Early core pools (frames 0..2) stay tight around [-82, -20] matching Original frames 0..2;
      // flank pools arrive on frames 2.5..5.5 as the burst widens.
      const k = i;
      const isFlank = k >= 6;
      const targetLocalX = isFlank
        ? k % 2 === 0
          ? lerp(-102, -78, u0)
          : lerp(-22, 2, u0)
        : lerp(-80, -22, (k + 0.15 + u0 * 0.7) / 6);
      const targetY = originY + lerp(-6.5, 2.5, u1) * absSy;
      const tLaunch = isFlank ? lerp(2.2, 4.8, u2) : k < 4 ? 0 : lerp(0.4, 1.8, u2);
      const flightDur = k < 4 ? 0.55 : lerp(0.5, 1.0, u3);
      if (frame < tLaunch) continue;

      const tLand = tLaunch + flightDur;
      let localX: number;
      let py: number;
      let rx: number;
      let ry: number;
      const peakRx = lerp(5.4, 9.8, u4) * absSx;
      const peakRy = lerp(3.4, 5.6, u5) * absSy;

      if (frame < tLand) {
        const p = smoothstep(tLaunch, tLand, frame);
        localX = lerp(launchLocalX * 0.2 + targetLocalX * 0.8, targetLocalX, p);
        py = lerp(targetY - 4.5 * absSy, targetY, p);
        const pop = lerp(k < 4 ? 0.62 : 0.45, 0.94, p);
        rx = peakRx * pop;
        ry = peakRy * pop;
      } else {
        const settle = smoothstep(tLand, tLand + 1.4, frame);
        localX = targetLocalX - settle * lerp(0.4, 1.8, u2);
        py = targetY + settle * lerp(0.5, 2.0, u3) * absSy;
        const spread = lerp(0.94, 1.05, settle);
        rx = peakRx * spread;
        ry = peakRy * lerp(0.94, 1.04, settle);
      }

      out.push({
        x: originX + localX * dir * absSx,
        y: py,
        rx,
        ry,
        rot: lerp(-0.2, 0.2, u6) * dir,
        weight: lerp(0.92, 1.12, u5),
        shape: 0,
        seed: u6,
        kind: 'splat',
      });
    } else if (i < 24) {
      // Tier 1: Upright grass-blade spray bursts coating the standing grass fringe (gy ≈ 363..374).
      const k = i - 10;
      const frac = (k + 0.1 + u0 * 0.8) / 14;
      const targetLocalX = lerp(-104, 4, frac);
      const targetY = originY + lerp(-15.5, -6.8, u1) * absSy;
      const distFromCore = Math.abs(targetLocalX + 50) / 56;
      const tLaunch = lerp(0.0, 3.6, clamp(distFromCore * 0.76 + u2 * 0.24, 0, 1));
      const flightDur = lerp(0.45, 1.15, u3);
      if (frame < tLaunch) continue;

      const tLand = tLaunch + flightDur;
      const peakRx = lerp(3.2, 6.2, u4) * absSx;
      const peakRy = lerp(3.4, 6.2, u5) * absSy;
      let localX: number;
      let py: number;
      let rx: number;
      let ry: number;
      let rot: number;

      if (frame < tLand) {
        const p = (frame - tLaunch) / flightDur;
        const ease = 1 - (1 - p) * (1 - p);
        localX = lerp(launchLocalX * 0.45 + targetLocalX * 0.55, targetLocalX, ease);
        const arcLift = Math.sin(p * Math.PI) * lerp(2.5, 6.0, u4) * absSy;
        py = lerp(launchY, targetY, p * p) - arcLift;
        const pop = lerp(0.5, 0.96, smoothstep(0, 0.75, p));
        rx = peakRx * pop * 1.15;
        ry = peakRy * pop * 0.8;
        const vx = (targetLocalX - launchLocalX) * dir;
        const vy = targetY - launchY;
        rot = Math.atan2(vy, vx);
      } else {
        const settle = smoothstep(tLand, tLand + 1.0, frame);
        localX = targetLocalX;
        py = targetY + settle * lerp(0.3, 1.4, u2) * absSy;
        rx = peakRx * lerp(0.96, 1.04, settle);
        ry = peakRy * lerp(0.94, 1.04, settle);
        rot = lerp(-0.3, 0.25, u6) * dir;
      }

      out.push({
        x: originX + localX * dir * absSx,
        y: py,
        rx,
        ry,
        rot,
        weight: lerp(0.84, 1.02, u4),
        shape: 0,
        seed: u6,
        kind: 'spray',
      });
    } else if (i < 39) {
      // Tier 2: Slender liquid drips & diagonal splash streaks running down the hanging grass tufts.
      const k = i - 24;
      const isOuter = k >= 9;
      const targetLocalX = isOuter
        ? k % 2 === 0
          ? lerp(-108, -80, u0)
          : lerp(-18, 4, u0)
        : lerp(-82, -20, (k + 0.15 + u0 * 0.7) / 9);
      const tLaunch = isOuter ? lerp(2.8, 5.8, u1) : lerp(0.15, 2.6, u1);
      if (frame < tLaunch) continue;

      const dripDur = lerp(2.0, 3.9, u2);
      const prog = smoothstep(tLaunch, tLaunch + dripDur, frame);
      const startY = originY + lerp(-5.0, 1.5, u3) * absSy;
      const maxDrop = lerp(9.0, 21.5, u4) * absSy;
      const dropLen = lerp(2.2, maxDrop, prog);

      // Half the streaks slant slightly backward away from the hit (matching Original diagonal streaks);
      // the rest run nearly straight down with gravity along the hanging grass tufts.
      const diagonal = k % 3 === 1;
      const leanLocalX = diagonal ? -lerp(3.5, 9.5, u5) * prog : lerp(-1.4, 1.4, u5) * prog;
      const midLocalX = targetLocalX + leanLocalX * 0.5;
      const midY = startY + dropLen * 0.5;

      const width = lerp(1.9, 3.3, u6) * absSx * lerp(0.75, 1.0, smoothstep(tLaunch, tLaunch + 0.9, frame));
      const halfLen = Math.max(width * 1.1, dropLen * 0.56);
      // Local +Y of the drip quad points along the downward flow direction (dx, dy).
      const flowDx = leanLocalX * dir * absSx;
      const flowDy = Math.max(dropLen, 1);
      const rot = Math.atan2(-flowDx, flowDy);

      out.push({
        x: originX + midLocalX * dir * absSx,
        y: midY,
        rx: width,
        ry: halfLen,
        rot,
        weight: lerp(0.88, 1.04, u4),
        shape: 1,
        seed: u5,
        kind: 'drip',
      });
    } else {
      // Tier 3: Detached satellite ink spatter droplets on flanks, blade fringe, and lower tufts.
      const k = i - 39;
      let targetLocalX: number;
      let targetY: number;
      let tLaunch: number;
      if (k < 5) {
        // Far back spatter cluster (frames 3..6.5, matching Original backBlob / farBackBlob).
        targetLocalX = lerp(-114, -84, (k + u0) / 5);
        targetY = originY + lerp(-9, 13, u1) * absSy;
        tLaunch = lerp(3.0, 6.2, (k + u2) / 5);
      } else if (k < 9) {
        // Front spatter droplets near the bean's landing origin (frames 2..5, frontBlob).
        targetLocalX = lerp(-14, 10, (k - 5 + u0) / 4);
        targetY = originY + lerp(-10, 10, u1) * absSy;
        tLaunch = lerp(2.0, 5.2, (k - 5 + u2) / 4);
      } else {
        // Fine lower-tuft spatter beads below the main band.
        targetLocalX = lerp(-86, -18, (k - 9 + u0) / 4);
        targetY = originY + lerp(7, 19, u1) * absSy;
        tLaunch = lerp(0.8, 4.2, u2);
      }
      if (frame < tLaunch) continue;

      const flightDur = lerp(0.5, 1.1, u3);
      const tLand = tLaunch + flightDur;
      const peakR = lerp(2.0, 3.8, u4);
      let localX: number;
      let py: number;
      let rx: number;
      let ry: number;

      if (frame < tLand) {
        const p = (frame - tLaunch) / flightDur;
        localX = lerp(targetLocalX * 0.72 + launchLocalX * 0.28, targetLocalX, p);
        py = lerp(targetY - 9 * absSy, targetY, p * p);
        const pop = lerp(0.5, 0.95, p);
        rx = peakR * absSx * pop;
        ry = peakR * absSy * pop;
      } else {
        const settle = smoothstep(tLand, tLand + 0.8, frame);
        localX = targetLocalX;
        py = targetY + settle * 0.7 * absSy;
        rx = peakR * absSx * lerp(0.95, 1.06, settle);
        ry = peakR * absSy * lerp(0.95, 0.92, settle);
      }

      out.push({
        x: originX + localX * dir * absSx,
        y: py,
        rx,
        ry,
        rot: lerp(-0.4, 0.4, u5) * dir,
        weight: lerp(0.84, 1.0, u6),
        shape: 0,
        seed: u6,
        kind: 'drop',
      });
    }
  }
}

// Pass 1: Accumulate per-particle liquid metaball density into the grass-band render target.
const fieldVertexShader = /* glsl */ `
attribute vec4 aUv;   // xy = local [-PAD, +PAD], z = shape (0 blob, 1 drip), w = seed
attribute float aWeight;
varying vec4 vUv;
varying float vWeight;
void main() {
  vUv = aUv;
  vWeight = aWeight;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fieldFragmentShader = /* glsl */ `
precision highp float;
varying vec4 vUv;
varying float vWeight;

void main() {
  vec2 p = vUv.xy;
  float shape = vUv.z;
  float seed = vUv.w;

  float r2;
  if (shape > 0.5) {
    // Tapered liquid drip / teardrop: slightly narrower top tail (p.y < 0), plump lower drop tip (p.y > 0).
    float ty = clamp(p.y * 0.5 + 0.5, 0.0, 1.0);
    float widthProfile = mix(0.56, 1.06, smoothstep(0.0, 0.78, ty));
    // Slight organic neck pinch midway down longer drips.
    widthProfile *= 1.0 - 0.14 * sin(ty * 3.14159265) * (0.4 + 0.6 * seed);
    vec2 q = vec2(p.x / max(widthProfile, 0.25), p.y);
    r2 = dot(q, q);
  } else {
    // Organic slightly asymmetric ink splat/bead (avoids sterile geometric circles).
    float ang = atan(p.y, p.x);
    float phase = seed * 6.2831853;
    float wobble = 1.0 + 0.11 * sin(ang * 3.0 + phase) + 0.06 * cos(ang * 2.0 - phase * 1.7);
    vec2 q = p / max(wobble, 0.7);
    r2 = dot(q, q);
  }

  if (r2 >= 1.0) discard;
  float d = 1.0 - r2;
  // Scale by 0.25 so even 8-bit fallback handles up to 4 overlapping drops before saturation.
  float density = d * d * vWeight * 0.25;
  gl_FragColor = vec4(density, density, 0.0, 1.0);
}
`;

// Pass 2: Shade the merged metaball ink field with 3D upper-right sun highlights and mask strictly
// to the painted Stage's grass blades and hanging grass tufts.
const compositeVertexShader = /* glsl */ `
varying vec2 vPos;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const compositeFragmentShader = /* glsl */ `
precision highp float;

uniform sampler2D uField;
uniform sampler2D uGround;
uniform vec4 uGroundRect; // viewX, groundY, groundW, groundH
uniform vec4 uBandRect;   // viewWidth, bandTop, bandHeight, hasGround
uniform vec2 uTexel;      // 1 / bandTargetWidth, 1 / bandTargetHeight
uniform vec4 uTint;       // rgb tint, a = actor.alpha

varying vec2 vPos;

const float ISO = 0.28;

float grassMask(vec4 gnd, float gameY) {
  if (gnd.a <= 0.01 || gameY >= 406.0) return 0.0;
  float topBlade = 1.0 - smoothstep(372.5, 374.0, gameY);
  float upperTuft = 1.0 - smoothstep(389.5, 391.5, gameY);
  float gr = gnd.g / max(gnd.r, 0.004);
  float chroma = smoothstep(0.56, 0.70, gr) * smoothstep(0.03, 0.08, gnd.g - gnd.b);
  float yCut = 1.0 - smoothstep(404.5, 406.0, gameY);
  return gnd.a * max(topBlade, max(upperTuft, chroma)) * yCut;
}

float domeHeight(float fieldVal) {
  float above = max(fieldVal - ISO, 0.0);
  return 1.0 - exp(-2.8 * above);
}

void main() {
  vec2 bandUv = vec2(
    vPos.x / max(uBandRect.x, 1.0),
    1.0 - (vPos.y - uBandRect.y) / max(uBandRect.z, 1.0)
  );
  float f = texture2D(uField, bandUv).r * 4.0;
  if (f <= 0.10) discard;

  float mask = 1.0;
  float grassLum = 0.65;
  if (uBandRect.w > 0.5) {
    vec2 gUv = vec2(
      (vPos.x + uGroundRect.x) / uGroundRect.z,
      1.0 - (vPos.y - uGroundRect.y) / uGroundRect.w
    );
    float inside = step(0.0, gUv.x) * step(gUv.x, 1.0) * step(0.0, gUv.y) * step(gUv.y, 1.0);
    vec4 gnd = texture2D(uGround, gUv);
    mask = grassMask(gnd, vPos.y) * inside;
    if (mask <= 0.01) discard;
    grassLum = dot(gnd.rgb, vec3(0.299, 0.587, 0.114));
  }

  // Central-difference field gradient for scale-independent AA and smooth 3D liquid meniscus normals.
  vec2 dUv = uTexel * 1.35;
  float fx1 = texture2D(uField, bandUv + vec2(dUv.x, 0.0)).r * 4.0;
  float fx0 = texture2D(uField, bandUv - vec2(dUv.x, 0.0)).r * 4.0;
  float fy1 = texture2D(uField, bandUv + vec2(0.0, dUv.y)).r * 4.0;
  float fy0 = texture2D(uField, bandUv - vec2(0.0, dUv.y)).r * 4.0;

  // bandUv.y increases upward (-Y in screen coords), so +Y screen derivative is -(fy1 - fy0).
  vec2 gradF = vec2(fx1 - fx0, -(fy1 - fy0)) / (2.0 * 1.35);
  float gradLen = max(length(gradF), 0.018);
  float distPx = (f - ISO) / gradLen;
  float cov = smoothstep(-0.75, 0.75, distPx);
  if (cov <= 0.004) discard;

  float hx = (domeHeight(fx1) - domeHeight(fx0)) * 0.5;
  float hy = -(domeHeight(fy1) - domeHeight(fy0)) * 0.5;
  vec3 N = normalize(vec3(-hx * 2.4, -hy * 2.4, 1.0));

  // Upper-right Stage sun (+X right, -Y up in screen coords, +Z toward viewer).
  const vec3 L = normalize(vec3(0.55, -0.68, 0.48));
  const vec3 V = vec3(0.0, 0.0, 1.0);
  const vec3 H = normalize(L + V);

  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float ndh = clamp(dot(N, H), 0.0, 1.0);

  // Rich satin-glossy charcoal-black Bean ink palette (matching cast-bean-ink.ts & 03-objects/mud.webp):
  // deep warm charcoal shadow, velvety charcoal body, restrained sunlit lift, crisp warm glint.
  const vec3 colDeep  = vec3(0.050, 0.047, 0.036); // #0d0c09 deep ink shadow
  const vec3 colBody  = vec3(0.098, 0.092, 0.072); // #191712 charcoal-black Bean ink body
  const vec3 colSheen = vec3(0.155, 0.144, 0.112); // #27251c sunlit warm charcoal sheen
  const vec3 colSpec  = vec3(0.76,  0.71,  0.58);  // #c2b594 warm sunlit wet highlight

  vec3 col = mix(colDeep, colBody, smoothstep(0.12, 0.65, ndl));
  col = mix(col, colSheen, smoothstep(0.68, 0.96, ndl) * 0.36);

  // Painted-grass tuft modulation so individual hanging grass leaves and olive creases read naturally
  // through the liquid ink coating rather than pasting a flat decal on top.
  float tuftForm = mix(0.45, 1.05, smoothstep(0.16, 0.74, grassLum));
  col *= tuftForm;

  // Tight glossy specular glint along upper-right curved meniscus ridges (damped inside dark tuft creases).
  float specCrease = smoothstep(0.28, 0.62, grassLum);
  float specTight = pow(max(ndh, 0.0), 48.0) * 0.46;
  float specBroad = pow(max(ndh, 0.0), 14.0) * 0.05;
  float spec = clamp((specTight + specBroad) * specCrease, 0.0, 0.50);
  col = mix(col, colSpec, spec);

  // Subtle warm sunlit rim on upright standing grass blades (gy < 373.5) so stained blades read cleanly
  // against the near bushes behind them.
  float isTopBlade = 1.0 - smoothstep(371.5, 374.0, vPos.y);
  float bladeRim = isTopBlade * smoothstep(0.22, 0.85, ndl) * 0.04;
  col += vec3(0.85, 0.76, 0.54) * bladeRim;

  // Keep ink rich near the core while letting the outer 1px anti-aliased edge blend cleanly.
  float alpha = cov * mask * uTint.a;
  gl_FragColor = vec4(col * uTint.rgb, alpha);
}
`;

export class MudSplashRenderer {
  private fieldScene = new THREE.Scene();
  private fieldCamera = new THREE.OrthographicCamera(0, VIEW_WIDTH, MUD_BAND_TOP, MUD_BAND_BOTTOM, 0.1, 100);
  private fieldGeometry = new THREE.BufferGeometry();
  private fieldMaterial: THREE.ShaderMaterial;
  private fieldMesh: THREE.Mesh;

  private positions = new Float32Array(MAX_PARTICLES * 4 * 3);
  private uvs = new Float32Array(MAX_PARTICLES * 4 * 4);
  private weights = new Float32Array(MAX_PARTICLES * 4);

  private bandTarget: THREE.WebGLRenderTarget | null = null;
  private compositeScene = new THREE.Scene();
  private compositeGeometry = new THREE.PlaneGeometry(1, 1);
  private compositeMaterial: THREE.ShaderMaterial;
  private compositeMesh: THREE.Mesh;

  private groundRect = new THREE.Vector4(
    0,
    stage.layers.ground!.y,
    stage.layers.ground!.w,
    stage.layers.ground!.h,
  );
  private bandRect = new THREE.Vector4(VIEW_WIDTH, MUD_BAND_TOP, BAND_HEIGHT, 0);
  private texel = new THREE.Vector2(1 / VIEW_WIDTH, 1 / BAND_HEIGHT);
  private tint = new THREE.Vector4(1, 1, 1, 1);
  private staging: MudParticle[] = [];

  constructor(groundTexture?: THREE.Texture) {
    this.fieldCamera.position.z = 10;

    const indices = new Uint16Array(MAX_PARTICLES * 6);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const v = i * 4;
      const o = i * 6;
      indices[o] = v;
      indices[o + 1] = v + 1;
      indices[o + 2] = v + 2;
      indices[o + 3] = v + 2;
      indices[o + 4] = v + 1;
      indices[o + 5] = v + 3;
    }
    this.fieldGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    for (const [name, data, itemSize] of [
      ['position', this.positions, 3],
      ['aUv', this.uvs, 4],
      ['aWeight', this.weights, 1],
    ] as const) {
      this.fieldGeometry.setAttribute(
        name,
        new THREE.BufferAttribute(data, itemSize).setUsage(THREE.DynamicDrawUsage),
      );
    }

    this.fieldMaterial = new THREE.ShaderMaterial({
      vertexShader: fieldVertexShader,
      fragmentShader: fieldFragmentShader,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.fieldMesh = new THREE.Mesh(this.fieldGeometry, this.fieldMaterial);
    this.fieldMesh.frustumCulled = false;
    this.fieldScene.add(this.fieldMesh);

    this.bandRect.w = groundTexture ? 1 : 0;
    this.compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: compositeVertexShader,
      fragmentShader: compositeFragmentShader,
      uniforms: {
        uField: { value: null },
        uGround: { value: groundTexture ?? null },
        uGroundRect: { value: this.groundRect },
        uBandRect: { value: this.bandRect },
        uTexel: { value: this.texel },
        uTint: { value: this.tint },
      },
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.compositeMesh = new THREE.Mesh(this.compositeGeometry, this.compositeMaterial);
    this.compositeMesh.frustumCulled = false;
    this.compositeScene.add(this.compositeMesh);
  }

  private ensureTarget(gl: THREE.WebGLRenderer, worldWidth: number, worldHeight: number) {
    const bandPxH = Math.max(16, Math.round((worldHeight * BAND_HEIGHT) / HEIGHT));
    if (!this.bandTarget) {
      const supportsHalfFloat =
        gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
      this.bandTarget = new THREE.WebGLRenderTarget(worldWidth, bandPxH, {
        type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
      });
      this.compositeMaterial.uniforms.uField!.value = this.bandTarget.texture;
    } else if (this.bandTarget.width !== worldWidth || this.bandTarget.height !== bandPxH) {
      this.bandTarget.setSize(worldWidth, bandPxH);
    }
    this.texel.set(1 / this.bandTarget.width, 1 / this.bandTarget.height);
  }

  private uploadParticles(particles: MudParticle[]): number {
    const count = Math.min(particles.length, MAX_PARTICLES);
    for (let i = 0; i < count; i++) {
      const p = particles[i]!;
      const c = Math.cos(p.rot);
      const s = Math.sin(p.rot);
      const hw = p.rx * QUAD_PAD;
      const hh = p.ry * QUAD_PAD;
      const vBase = i * 4;
      const pOff = vBase * 3;
      const uOff = vBase * 4;

      // Corners: 0 = (-1,-1), 1 = (+1,-1), 2 = (-1,+1), 3 = (+1,+1)
      const corners = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const;
      for (let k = 0; k < 4; k++) {
        const [cx, cy] = corners[k]!;
        const lx = cx * hw;
        const ly = cy * hh;
        const wx = p.x + lx * c - ly * s;
        const wy = p.y + lx * s + ly * c;
        const po = pOff + k * 3;
        this.positions[po] = wx;
        this.positions[po + 1] = wy;
        this.positions[po + 2] = 0;

        const uo = uOff + k * 4;
        this.uvs[uo] = cx * QUAD_PAD;
        this.uvs[uo + 1] = cy * QUAD_PAD;
        this.uvs[uo + 2] = p.shape;
        this.uvs[uo + 3] = p.seed;

        this.weights[vBase + k] = p.weight;
      }
    }

    const vertCount = count * 4;
    this.fieldGeometry.setDrawRange(0, count * 6);
    for (const attr of Object.values(this.fieldGeometry.attributes)) {
      const buf = attr as THREE.BufferAttribute;
      buf.clearUpdateRanges();
      buf.addUpdateRange(0, vertCount * buf.itemSize);
      buf.needsUpdate = true;
    }
    return count;
  }

  /**
   * Renders all visible `s_bean_mud` actors onto the painted grass blades in `worldTarget`.
   * Called after `groundScene` and `ShadowRenderer.render` when `GameRenderer.sprites` is `false`.
   */
  render(
    gl: THREE.WebGLRenderer,
    g: Game,
    camera: THREE.OrthographicCamera,
    worldTarget: THREE.WebGLRenderTarget,
  ): void {
    let any = false;
    for (const e of g.actors) {
      if (!e.visible || !e.alive || !isMudSprite(e.sprite)) continue;
      if (e.alpha <= 0 || e.sx === 0 || e.sy === 0) continue;
      const sx = (e.x | 0) - g.viewX;
      if (sx < -OFFSCREEN_MARGIN || sx > g.width + OFFSCREEN_MARGIN) continue;

      this.staging.length = 0;
      emitMudActor(e, g.viewX, this.staging);
      if (this.staging.length === 0) continue;

      if (!any) {
        any = true;
        this.ensureTarget(gl, worldTarget.width, worldTarget.height);
        this.fieldCamera.right = g.width;
        this.fieldCamera.updateProjectionMatrix();
        this.groundRect.x = g.viewX;
        this.bandRect.x = g.width;
        this.compositeMesh.position.set(g.width * 0.5, MUD_BAND_TOP + BAND_HEIGHT * 0.5, 0);
        this.compositeMesh.scale.set(g.width, BAND_HEIGHT, 1);
      }

      this.uploadParticles(this.staging);

      // Pass 1: accumulate this actor's metaball ink field into the compact grass-band target.
      gl.setRenderTarget(this.bandTarget);
      gl.setClearColor(0x000000, 0);
      gl.clear(true, false, false);
      gl.render(this.fieldScene, this.fieldCamera);

      // Pass 2: shade the fused 3D ink surface, mask strictly to grass blades, and composite with actor.alpha.
      const r = ((e.color >> 16) & 255) / 255;
      const gr = ((e.color >> 8) & 255) / 255;
      const b = (e.color & 255) / 255;
      this.tint.set(r, gr, b, clamp(e.alpha, 0, 1));
      gl.setRenderTarget(worldTarget);
      gl.render(this.compositeScene, camera);
    }
  }

  dispose(): void {
    this.bandTarget?.dispose();
    this.bandTarget = null;
    this.fieldGeometry.dispose();
    this.fieldMaterial.dispose();
    this.compositeGeometry.dispose();
    this.compositeMaterial.dispose();
  }
}
