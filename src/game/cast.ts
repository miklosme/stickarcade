// 3D Cast rendering for the game: poses the Blender models from their baked rig clips, lights them
// from the Stage's upper-right sun, renders each visible actor into an anti-aliased HDR target with
// depth testing, and composites it onto the game's world target with NeutralToneMapping and sRGB
// encoding.
//
// Plain-Bun safe: no Vite APIs (import.meta.glob, ?url) or GLB loading here. Browser code loads the
// GLBs in src/game/cast-load.ts and hands the resulting CastLibrary to GameRenderer.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { steppedClipTime, type BakedAnimation } from '../anim/clip';
import type { RigSpec } from '../anim/solve';
import { clamp, HEIGHT, VIEW_WIDTH } from './assets';
import type { Actor } from './engine';

export interface PreparedModel {
  id: string;
  template: THREE.Group;
  spec: RigSpec;
  clips: Map<string, BakedAnimation>;
  groundClip: boolean;
  matrixNodes: string[];
}

export interface CastLibrary {
  models: Map<string, PreparedModel>;
  bySprite: Map<string, { model: PreparedModel; anim: BakedAnimation }>;
  dispose(): void;
}

export interface CastDraw {
  /** Actor that owns this pooled instance, or null for synthetic draws (bonus ghost). */
  actor: Actor | null;
  /** Actor whose animation loop count this draw follows (equals `actor`, or `game.player` for the ghost). */
  loopSource: Actor | null;
  sprite: string;
  frame: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  angle: number;
  color: number;
  alpha: number;
  ghost?: boolean;
}

interface RimUniforms {
  uRimSunColor: { value: THREE.Vector3 };
  uRimSkyColor: { value: THREE.Vector3 };
  uRimParams: { value: THREE.Vector4 };
}

interface MaterialSlot {
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  baseRoughness: number;
  materialName: string;
  isStickmanEye: boolean;
  rimUniforms: RimUniforms;
  baseRimScale: number;
}

interface ModelInstance {
  model: PreparedModel;
  wrapper: THREE.Group;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  activeSprite: string | null;
  activeAction: THREE.AnimationAction | null;
  clipPlane: THREE.Plane;
  materials: MaterialSlot[];
  appliedColor: number;
  appliedGhost: boolean;
}

const STICKMAN_ID = 'models/stickman';
const SHIELD_BODY_COLOR = new THREE.Color(0xf4f6fa);
const SHIELD_FACE_COLOR = new THREE.Color(0xffffff);
const SHIELD_EMISSIVE = new THREE.Color(0x555c68);
const GHOST_EMISSIVE = new THREE.Color(0x550808);
const TEMP_COLOR = new THREE.Color();
const TEMP_NORMAL = new THREE.Vector3();
const TEMP_POINT = new THREE.Vector3();

const compositeVertex = `
varying vec2 at;
void main() {
  at = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Exact Three.js NeutralToneMapping and sRGBTransferOETF, applied after un-premultiplying the
// MSAA-resolved linear HDR buffer so silhouette edges stay clean with zero dark halo.
const compositeFragment = `
uniform sampler2D map;
uniform float opacity;
uniform float exposure;
varying vec2 at;

vec3 neutralToneMapping(vec3 color) {
  const float StartCompression = 0.8 - 0.04;
  const float Desaturation = 0.15;
  color *= exposure;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < StartCompression) return color;
  float d = 1.0 - StartCompression;
  float newPeak = 1.0 - d * d / (peak + d - StartCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

vec3 linearToSRGB(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(
    pow(c, vec3(0.41666)) * 1.055 - vec3(0.055),
    c * 12.92,
    vec3(lessThanEqual(c, vec3(0.0031308)))
  );
}

void main() {
  vec4 tex = texture2D(map, at);
  if (tex.a <= 0.0005) discard;
  vec3 linear = tex.rgb / tex.a;
  vec3 srgb = linearToSRGB(clamp(neutralToneMapping(linear), 0.0, 1.0));
  gl_FragColor = vec4(srgb, tex.a * opacity);
}
`;

/**
 * Environment map for the game's Stage: pale blue sky over warm terracotta ground, a large soft
 * warm sun panel at upper-right-front (giving glossy jelly and steel one broad highlight), a warm
 * grazing rim panel at upper-right-back (for the sun-side rim on dark rubber), and a soft cool sky
 * rim strip behind the shadow side.
 */
function createStageEnvironment() {
  const scene = new THREE.Scene();
  const sky = new THREE.SphereGeometry(40, 32, 16);
  const colors: number[] = [];
  const top = new THREE.Color(0.28, 0.48, 0.74);
  const horizon = new THREE.Color(0.54, 0.65, 0.72);
  const ground = new THREE.Color(0.08, 0.11, 0.16);
  const c = new THREE.Color();
  const y = sky.attributes.position!;
  for (let i = 0; i < y.count; i++) {
    const h = y.getY(i) / 40;
    if (h >= 0) c.lerpColors(horizon, top, Math.pow(h, 0.65));
    else c.lerpColors(horizon, ground, Math.pow(-h, 0.35));
    colors.push(c.r, c.g, c.b);
  }
  sky.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

  const panel = (w: number, h: number, at: [number, number, number], color: THREE.Color) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  // Upper-right-front warm sun panel (gives glossy jelly and steel one crisp highlight).
  panel(18, 16, [15, 22, 19], new THREE.Color(1, 0.94, 0.80).multiplyScalar(7.5));
  // Upper-right-back warm sun-side rim panel.
  panel(18, 22, [16, 22, -16], new THREE.Color(1, 0.90, 0.72).multiplyScalar(5.0));
  // Upper-left-back pale cyan-sky crown panel (separates glossy jelly & steel on the shadow side).
  panel(18, 20, [-15, 22, -14], new THREE.Color(0.70, 0.92, 1.0).multiplyScalar(3.6));
  return scene;
}

const CAST_RIM_VERTEX_GLSL = /* glsl */ `
uniform vec3 uRimSunColor;
uniform vec3 uRimSkyColor;
uniform vec4 uRimParams;
`;

const CAST_RIM_FRAGMENT_GLSL = /* glsl */ `
{
  float castNdv = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
  float castFresnel = pow( 1.0 - castNdv, uRimParams.x );
  float castSunMask = smoothstep( uRimParams.y, 0.80, dot( geometryNormal, normalize( vec3( 0.42, 0.86, 0.28 ) ) ) );
  float castSkyMask = smoothstep( uRimParams.z, 0.76, dot( geometryNormal, normalize( vec3( -0.62, 0.75, 0.22 ) ) ) );
  outgoingLight += ( uRimSunColor * castSunMask + uRimSkyColor * castSkyMask ) * castFresnel * uRimParams.w;
}
#include <opaque_fragment>
`;

/**
 * Tunes GLB material response for the game's stage lighting and attaches the screen-space
 * (world-oriented) sun/sky Fresnel rim shader so the sun stays up-and-right for both facings.
 */
function prepareCastMaterial(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  modelId: string,
  isStickmanEye: boolean,
): { rimUniforms: RimUniforms; baseRimScale: number } {
  let sunColor = new THREE.Vector3(0.18, 0.14, 0.08);
  let skyColor = new THREE.Vector3(0.0, 0.0, 0.0);
  let fresnelPow = 2.6;
  let sunBias = 0.15;
  let skyBias = 0.4;
  let baseRimScale = 1.0;

  if (isStickmanEye || mat.name === 'pupil') {
    baseRimScale = 0.0;
    mat.envMapIntensity = 0.25;
  } else if (mat.name === 'rubber' || mat.name === 'grip') {
    // Charcoal-black rubber: core stays black while sun-side grazing edge catches a bright warm rim
    // and the upper-left curve catches a softer cool sky sheen.
    mat.envMapIntensity = 0.45;
    sunColor.set(1.16, 1.00, 0.72);
    skyColor.set(0.12, 0.21, 0.30);
    fresnelPow = 1.95;
    sunBias = 0.0;
    skyBias = 0.08;
  } else if (mat.name === 'jelly') {
    // Glossy cerulean jelly: lift green/red slightly from the GLB's deep cobalt toward the sheet &
    // frame's sunlit cerulean, with a luminous pale cyan crown rim wrapping both left and right.
    mat.color.setRGB(0.020, 0.265, 0.620);
    mat.envMapIntensity = 1.05;
    sunColor.set(0.95, 1.15, 1.25);
    skyColor.set(0.82, 1.08, 1.22);
    fresnelPow = 1.85;
    sunBias = -0.10;
    skyBias = -0.05;
  } else if (mat.name === 'bone') {
    // Matte warm ivory bone: keep low diffuse IBL so the shadow side drops to a ~3:1 ratio.
    mat.envMapIntensity = 0.12;
    sunColor.set(0.24, 0.19, 0.10);
    fresnelPow = 2.8;
    sunBias = 0.20;
  } else if (mat.name === 'steelPanel') {
    // Recessed shield body: darker neutral gunmetal so the bright bevel pops against it.
    mat.color.r *= 1.00;
    mat.color.g *= 0.95;
    mat.color.b *= 0.84;
    mat.metalness = 0.38;
    mat.roughness = 0.45;
    mat.envMapIntensity = 0.85;
    sunColor.set(0.16, 0.14, 0.10);
    fresnelPow = 2.5;
    sunBias = 0.18;
  } else if (mat.name === 'steel') {
    // Shield bevel and sword blade: crisp semi-gloss steel with a bright warm sun-side bevel rim.
    mat.color.r *= 1.18;
    mat.color.g *= 1.12;
    mat.color.b *= 1.00;
    mat.metalness = 0.52;
    mat.roughness = 0.24;
    mat.envMapIntensity = 1.35;
    sunColor.set(0.92, 0.82, 0.60);
    skyColor.set(0.18, 0.24, 0.30);
    fresnelPow = 1.45;
    sunBias = -0.05;
    skyBias = 0.12;
  } else if (mat.name === 'steelDark') {
    mat.envMapIntensity = 0.85;
    sunColor.set(0.45, 0.38, 0.28);
    fresnelPow = 2.2;
    sunBias = 0.10;
  } else if (mat.name === 'wool' || mat.name === 'face' || mat.name === 'eyeWhite') {
    // Matte light surfaces: keep low diffuse IBL to preserve the 3:1 warm-lit / cool-shadow form.
    mat.envMapIntensity = 0.18;
    sunColor.set(0.20, 0.17, 0.10);
    fresnelPow = 2.8;
    sunBias = 0.20;
  } else if (modelId === 'models/crate') {
    mat.envMapIntensity = 0.24;
    sunColor.set(0.18, 0.14, 0.08);
    fresnelPow = 2.6;
    sunBias = 0.15;
  } else {
    mat.envMapIntensity = 0.35;
  }

  const rimUniforms: RimUniforms = {
    uRimSunColor: { value: sunColor },
    uRimSkyColor: { value: skyColor },
    uRimParams: { value: new THREE.Vector4(fresnelPow, sunBias, skyBias, baseRimScale) },
  };
  // A material may already carry a shader of its own (the crate's wood, src/game/cast-crate.ts):
  // the rim is added after it, not in its place.
  const own = mat.onBeforeCompile;
  const ownKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${ownKey.call(mat)}|cast-rim-v1`;
  mat.onBeforeCompile = (shader, renderer) => {
    own.call(mat, shader, renderer);
    shader.uniforms.uRimSunColor = rimUniforms.uRimSunColor;
    shader.uniforms.uRimSkyColor = rimUniforms.uRimSkyColor;
    shader.uniforms.uRimParams = rimUniforms.uRimParams;
    shader.fragmentShader =
      CAST_RIM_VERTEX_GLSL +
      shader.fragmentShader.replace('#include <opaque_fragment>', CAST_RIM_FRAGMENT_GLSL);
  };
  mat.needsUpdate = true;
  return { rimUniforms, baseRimScale };
}

function disposeObjectTree(object: THREE.Object3D, disposeGeometry: boolean) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (disposeGeometry && mesh.geometry) geometries.add(mesh.geometry);
    for (const m of [mesh.material].flat()) if (m) materials.add(m);
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
}

function cloneInstance(model: PreparedModel): ModelInstance {
  const wrapper = new THREE.Group();
  const root = SkeletonUtils.clone(model.template);
  wrapper.add(root);
  for (const name of model.matrixNodes) {
    const node = root.getObjectByName(name);
    if (node) node.matrixAutoUpdate = false;
  }
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const cloned = new Map<string, MaterialSlot>();
  const materials: MaterialSlot[] = [];

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false;
    if (!mesh.isMesh) return;
    const isStickmanEye = model.id === STICKMAN_ID && mesh.name === 'face_2';
    const remap = (src: THREE.Material): THREE.Material => {
      const key = `${src.uuid}:${isStickmanEye ? 'eye' : 'std'}`;
      const existing = cloned.get(key);
      if (existing) return existing.material;
      const mat = src.clone() as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
      if (model.groundClip) {
        mat.clippingPlanes = [clipPlane];
        mat.clipShadows = true;
      }
      const { rimUniforms, baseRimScale } = prepareCastMaterial(mat, model.id, isStickmanEye);
      const slot: MaterialSlot = {
        material: mat,
        baseColor: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
        baseEmissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
        baseEmissiveIntensity: mat.emissiveIntensity ?? 1,
        baseRoughness: mat.roughness ?? 0.5,
        materialName: mat.name,
        isStickmanEye,
        rimUniforms,
        baseRimScale,
      };
      cloned.set(key, slot);
      materials.push(slot);
      return mat;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(remap) : remap(mesh.material);
  });

  return {
    model,
    wrapper,
    root,
    mixer: new THREE.AnimationMixer(root),
    actions: new Map(),
    activeSprite: null,
    activeAction: null,
    clipPlane,
    materials,
    appliedColor: -1,
    appliedGhost: false,
  };
}

function applyAppearance(inst: ModelInstance, color: number, ghost: boolean) {
  if (inst.appliedColor === color && inst.appliedGhost === ghost) return;
  inst.appliedColor = color;
  inst.appliedGhost = ghost;

  const isStickman = inst.model.id === STICKMAN_ID;
  for (const slot of inst.materials) {
    const { material } = slot;
    if (!material.color) continue;
    if (ghost) {
      TEMP_COLOR.setHex(color);
      material.color.copy(TEMP_COLOR);
      if (material.emissive) {
        material.emissive.copy(GHOST_EMISSIVE);
        material.emissiveIntensity = 1;
      }
      slot.rimUniforms.uRimParams.value.w = 0;
      continue;
    }
    if (isStickman) {
      if (color === 0) {
        // Normal black stickman: use the model's authored materials untouched.
        material.color.copy(slot.baseColor);
        if (material.emissive) {
          material.emissive.copy(slot.baseEmissive);
          material.emissiveIntensity = slot.baseEmissiveIntensity;
        }
        slot.rimUniforms.uRimParams.value.w = slot.baseRimScale;
      } else if (color === 0xffffff) {
        // Shield state: reads as the Original's glowing white stickman, keeping dark eyes readable.
        if (slot.isStickmanEye) {
          material.color.copy(slot.baseColor);
          if (material.emissive) {
            material.emissive.copy(slot.baseEmissive);
            material.emissiveIntensity = slot.baseEmissiveIntensity;
          }
          slot.rimUniforms.uRimParams.value.w = 0;
        } else {
          material.color.copy(slot.materialName === 'face' ? SHIELD_FACE_COLOR : SHIELD_BODY_COLOR);
          if (material.emissive) {
            material.emissive.copy(SHIELD_EMISSIVE);
            material.emissiveIntensity = 1;
          }
          slot.rimUniforms.uRimParams.value.w = 0.15;
        }
      } else {
        TEMP_COLOR.setHex(color);
        material.color.copy(TEMP_COLOR);
        if (material.emissive) {
          material.emissive.copy(slot.baseEmissive);
          material.emissiveIntensity = slot.baseEmissiveIntensity;
        }
        slot.rimUniforms.uRimParams.value.w = slot.baseRimScale;
      }
    } else if (color === 0xffffff) {
      material.color.copy(slot.baseColor);
      if (material.emissive) {
        material.emissive.copy(slot.baseEmissive);
        material.emissiveIntensity = slot.baseEmissiveIntensity;
      }
      slot.rimUniforms.uRimParams.value.w = slot.baseRimScale;
    } else {
      TEMP_COLOR.setHex(color);
      material.color.copy(slot.baseColor).multiply(TEMP_COLOR);
      if (material.emissive) {
        material.emissive.copy(slot.baseEmissive);
        material.emissiveIntensity = slot.baseEmissiveIntensity;
      }
      slot.rimUniforms.uRimParams.value.w = slot.baseRimScale;
    }
  }
}

export class CastRenderer {
  private scene = new THREE.Scene();
  // +X right, +Y up, +Z toward camera: game (x, y) maps to 3D (x, -y, 0).
  private camera = new THREE.OrthographicCamera(0, VIEW_WIDTH, 0, -HEIGHT, 1, 600);
  private castTarget: THREE.WebGLRenderTarget | null = null;
  private env: THREE.Texture | null = null;
  private compositeScene = new THREE.Scene();
  private compositeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private compositeGeometry = new THREE.PlaneGeometry(2, 2);
  private compositeMaterial: THREE.ShaderMaterial;

  private bound = new Map<Actor, ModelInstance>();
  private free = new Map<string, ModelInstance[]>();
  private ghosts = new Map<string, ModelInstance>();
  private usedThisFrame = new Set<Actor>();
  private loops = new WeakMap<Actor, { sprite: string; frame: number; loop: number }>();

  constructor() {
    this.camera.position.set(0, 0, 300);

    // Lighting rig matching DESIGN.md "Light" and the two gameplay frames:
    // warm sun key up and to the right (+X, +Y, +Z), restrained cool sky/shadow hemisphere fill
    // (~3:1 light-to-shadow ratio), and per-material Fresnel rims in prepareCastMaterial.
    const hemi = new THREE.HemisphereLight(0xa8c8e8, 0x384556, 0.18);
    const key = new THREE.DirectionalLight(0xffe6b6, 3.15);
    key.position.set(340, 360, 150);
    this.scene.add(hemi, key);
    this.scene.environmentIntensity = 0.55;

    this.compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: compositeVertex,
      fragmentShader: compositeFragment,
      uniforms: {
        map: { value: null },
        opacity: { value: 1 },
        exposure: { value: 1 },
      },
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const quad = new THREE.Mesh(this.compositeGeometry, this.compositeMaterial);
    quad.frustumCulled = false;
    this.compositeScene.add(quad);
  }

  private ensureGpu(gl: THREE.WebGLRenderer, width: number, height: number) {
    if (!this.env) {
      const pmrem = new THREE.PMREMGenerator(gl);
      const source = createStageEnvironment();
      this.env = pmrem.fromScene(source, 0.05).texture;
      disposeObjectTree(source, true);
      pmrem.dispose();
      this.scene.environment = this.env;
    }
    if (!this.castTarget) {
      const supportsHalfFloat =
        gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
      const samples = gl.capabilities.isWebGL2 ? Math.min(4, gl.capabilities.maxSamples) : 0;
      this.castTarget = new THREE.WebGLRenderTarget(width, height, {
        type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
        samples,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
      });
      this.compositeMaterial.uniforms.map!.value = this.castTarget.texture;
    } else if (this.castTarget.width !== width || this.castTarget.height !== height) {
      this.castTarget.setSize(width, height);
    }
  }

  private loopOf(actor: Actor | null, sprite: string, pos: number): number {
    if (!actor) return 0;
    const prev = this.loops.get(actor);
    if (!prev || prev.sprite !== sprite) {
      this.loops.set(actor, { sprite, frame: pos, loop: 0 });
      return 0;
    }
    if (pos < prev.frame - 1e-6) prev.loop++;
    prev.frame = pos;
    return prev.loop;
  }

  private acquire(model: PreparedModel, actor: Actor | null, ghost: boolean): ModelInstance {
    if (ghost || !actor) {
      let inst = this.ghosts.get(model.id);
      if (!inst) {
        inst = cloneInstance(model);
        this.ghosts.set(model.id, inst);
      }
      return inst;
    }
    this.usedThisFrame.add(actor);
    const existing = this.bound.get(actor);
    if (existing) {
      if (existing.model.id === model.id) return existing;
      // Actor changed to a sprite belonging to a different model: recycle the old instance.
      this.recycle(existing);
      this.bound.delete(actor);
    }
    const bucket = this.free.get(model.id);
    const inst = bucket?.pop() ?? cloneInstance(model);
    this.bound.set(actor, inst);
    return inst;
  }

  private recycle(inst: ModelInstance) {
    let bucket = this.free.get(inst.model.id);
    if (!bucket) {
      bucket = [];
      this.free.set(inst.model.id, bucket);
    }
    bucket.push(inst);
  }

  beginFrame() {
    this.usedThisFrame.clear();
  }

  endFrame() {
    for (const [actor, inst] of this.bound) {
      if (!this.usedThisFrame.has(actor)) {
        this.bound.delete(actor);
        this.recycle(inst);
      }
    }
  }

  renderActor(
    gl: THREE.WebGLRenderer,
    library: CastLibrary,
    draw: CastDraw,
    logicalWidth: number,
    worldTarget: THREE.WebGLRenderTarget,
  ) {
    const entry = library.bySprite.get(draw.sprite);
    if (!entry) return;
    const alpha = clamp(draw.alpha, 0, 1);
    if (alpha <= 0 || draw.sx === 0 || draw.sy === 0) return;

    this.ensureGpu(gl, worldTarget.width, worldTarget.height);
    const target = this.castTarget!;

    const { model, anim } = entry;
    const inst = this.acquire(model, draw.actor, !!draw.ghost);

    // Sample the baked rig clip at the sprite's whole frame and loop count so 3D stays on the 2D pose.
    const pos = Math.max(0, draw.frame) % anim.count;
    const loop = this.loopOf(draw.loopSource, draw.sprite, pos);
    if (inst.activeSprite !== draw.sprite) {
      inst.activeAction?.stop();
      let action = inst.actions.get(draw.sprite);
      if (!action) {
        action = inst.mixer.clipAction(anim.clip);
        inst.actions.set(draw.sprite, action);
      }
      action.reset().play();
      inst.activeAction = action;
      inst.activeSprite = draw.sprite;
    }
    inst.activeAction!.time = steppedClipTime(anim, pos, loop);
    inst.mixer.update(0);

    // Place in 3D space (+X right, +Y up, +Z toward camera).
    const rad = (draw.angle * Math.PI) / 180;
    const zScale = (Math.abs(draw.sx) + Math.abs(draw.sy)) / 2;
    inst.wrapper.position.set(draw.x, -draw.y, 0);
    inst.wrapper.rotation.set(0, 0, rad);
    inst.wrapper.scale.set(draw.sx, draw.sy, zScale);
    inst.wrapper.updateMatrixWorld(true);

    // Move the ground clipping plane with the actor (used by the octopus).
    if (model.groundClip) {
      const s = Math.sign(draw.sy) || 1;
      TEMP_NORMAL.set(-Math.sin(rad) * s, Math.cos(rad) * s, 0);
      TEMP_POINT.set(draw.x, -draw.y, 0);
      inst.clipPlane.setFromNormalAndCoplanarPoint(TEMP_NORMAL, TEMP_POINT);
    }

    applyAppearance(inst, draw.color, !!draw.ghost);

    this.camera.right = logicalWidth;
    this.camera.updateProjectionMatrix();

    // Render this actor alone into the MSAA HDR target (exact self-occlusion, zero interpenetration).
    this.scene.add(inst.wrapper);
    gl.setRenderTarget(target);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, false);
    gl.render(this.scene, this.camera);
    this.scene.remove(inst.wrapper);

    // Composite onto worldTarget with NeutralToneMapping, linear -> sRGB, and actor alpha.
    this.compositeMaterial.uniforms.opacity!.value = alpha;
    gl.setRenderTarget(worldTarget);
    gl.render(this.compositeScene, this.compositeCamera);
  }

  dispose() {
    for (const inst of this.bound.values()) disposeObjectTree(inst.root, false);
    for (const bucket of this.free.values())
      for (const inst of bucket) disposeObjectTree(inst.root, false);
    for (const inst of this.ghosts.values()) disposeObjectTree(inst.root, false);
    this.bound.clear();
    this.free.clear();
    this.ghosts.clear();
    this.castTarget?.dispose();
    this.castTarget = null;
    this.env?.dispose();
    this.env = null;
    this.scene.environment = null;
    this.compositeGeometry.dispose();
    this.compositeMaterial.dispose();
  }
}
