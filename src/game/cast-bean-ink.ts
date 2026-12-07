// Procedural 3D metaball renderer for the Bean's death (`s_bean_die`) in CastRenderer.
//
// Reads the deterministic blob field from `beanDeathField(frame)` (src/anim/bean.ts) and
// raymarches a C2-smooth polynomial union (`smin`) of the ellipsoids in model space, clipped
// smoothly at the ground plane (y = 0). This gives true liquid ink merging, concave necking
// between the upper and lower spheres, organic pinch-off into beads, and glossy wet-ink highlights
// lit by the Stage's upper-right sun — matching CastRenderer's linear HDR + NeutralToneMapping pass.
import * as THREE from 'three';
import { beanDeathField, INK_BLOBS } from '../anim/bean';

const MAX_BLOBS = INK_BLOBS;
/**
 * Model units kept around the ink for its anti-aliased edge. The shader's distance estimate runs
 * short beside flat puddles: along the quad's border it reads as little as 2.76 (frame 8) where
 * the margin is 4.6. The shader caps the edge's width (`MAX_PX_SIZE` × 0.9) below that, so the
 * quad covers the edge at any framebuffer scale.
 */
const EDGE_MARGIN = 4;
/** Largest pixel footprint, in model units, that the shader widens the edge for. */
const MAX_PX_SIZE = 2.5;

const inkVertexShader = /* glsl */ `
uniform vec4 uRect; // xy = lower left corner, zw = size, in model space
varying vec2 vLocalPos;
void main() {
  // The quad is a unit square stretched over this frame's ink, so no pixel outside it is shaded.
  vLocalPos = uRect.xy + (position.xy + 0.5) * uRect.zw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vLocalPos, 0.0, 1.0);
}
`;

const inkFragmentShader = /* glsl */ `
precision highp float;

uniform int uCount;
uniform int uTierSplit;
uniform vec4 uBlobPos[${MAX_BLOBS}]; // xyz = center, w = cos(angle)
uniform vec4 uBlobRad[${MAX_BLOBS}]; // xyz = semi-axes, w = sin(angle)
uniform vec4 uBlend;                 // x = mainBlend, y = dropBlend, z = budBlend, w = roughness
uniform mat3 uNormalMat;
uniform vec3 uTint;

varying vec2 vLocalPos;

// Cubic polynomial smooth minimum (C2-continuous normals, exact outside blend zone).
float smin(float a, float b, float k) {
  if (k <= 0.001) return min(a, b);
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k * (1.0 / 6.0);
}

// Smooth maximum (for a soft rounded liquid meniscus where ink touches the ground y = 0).
float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

// Signed distance to a Z-rotated ellipsoid (IQ gradient-normalized approximation).
float sdBlob(vec3 p, vec4 posCos, vec4 radSin) {
  vec3 q = p - posCos.xyz;
  float c = posCos.w;
  float s = radSin.w;
  vec3 local = vec3(c * q.x + s * q.y, -s * q.x + c * q.y, q.z);
  vec3 r = radSin.xyz;
  float k0 = length(local / r);
  if (k0 < 1e-4) return -min(r.x, min(r.y, r.z));
  float k1 = length(local / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

float mapInk(vec3 p) {
  float dMain = 1e5;
  float dDrop = 1e5;
  for (int i = 0; i < ${MAX_BLOBS}; i++) {
    if (i >= uCount) break;
    float d = sdBlob(p, uBlobPos[i], uBlobRad[i]);
    if (i < uTierSplit) {
      dMain = smin(dMain, d, uBlend.x);
    } else {
      dDrop = smin(dDrop, d, uBlend.y);
    }
  }
  float d = dMain;
  if (uTierSplit < uCount) {
    d = smin(dMain, dDrop, uBlend.z);
  }
  // Never poke below the grass root line (y = 5.8); soften contact into a liquid meniscus.
  return smax(d, 5.8 - p.y, 0.85);
}

vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.08, -0.08);
  vec3 g =
    e.xyy * mapInk(p + e.xyy) +
    e.yyx * mapInk(p + e.yyx) +
    e.yxy * mapInk(p + e.yxy) +
    e.xxx * mapInk(p + e.xxx);
  // On a saddle between two necking blobs the gradient can vanish: face the camera there.
  float len = length(g);
  return len > 1e-5 ? g / len : vec3(0.0, 0.0, 1.0);
}

float ggxD(float ndh, float a2) {
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265 * d * d, 1e-5);
}

float ggxG1(float ndx, float k) {
  return ndx / max(ndx * (1.0 - k) + k, 1e-5);
}

void main() {
  if (uCount <= 0) discard;

  float pxSize = clamp(max(fwidth(vLocalPos.x), fwidth(vLocalPos.y)), 0.25, ${MAX_PX_SIZE.toFixed(1)});

  // Fast 2D XY bounding reject so empty quad pixels exit immediately.
  float xyBound = 1e5;
  for (int i = 0; i < ${MAX_BLOBS}; i++) {
    if (i >= uCount) break;
    float maxR = max(uBlobRad[i].x, uBlobRad[i].y);
    xyBound = min(xyBound, length(vLocalPos - uBlobPos[i].xy) - maxR);
  }
  if (xyBound > max(uBlend.x, uBlend.z) * 0.55 + pxSize * 2.0) discard;

  // Orthographic ray along -Z in model space.
  float zStart = 28.0;
  float t = 0.0;
  float minD = 1e5;
  float minT = 0.0;
  bool hit = false;

  for (int march = 0; march < 44; march++) {
    vec3 p = vec3(vLocalPos, zStart - t);
    float d = mapInk(p);
    if (d < minD) {
      minD = d;
      minT = t;
    }
    if (d < 0.015) {
      hit = true;
      break;
    }
    t += max(d * 0.85, 0.08);
    if (t > 56.0) break;
  }

  float alpha = 1.0;
  float hitT = t;
  if (!hit) {
    float aaWidth = pxSize * 0.9;
    if (minD > aaWidth) discard;
    alpha = 1.0 - smoothstep(0.0, aaWidth, minD);
    hitT = minT;
  }

  vec3 hitPos = vec3(vLocalPos, zStart - hitT);
  vec3 nLocal = calcNormal(hitPos);
  vec3 N = normalize(uNormalMat * nLocal);
  vec3 V = vec3(0.0, 0.0, 1.0);

  // Match CastRenderer's lighting rig (src/game/cast.ts):
  // - Warm sun key up and to the right: DirectionalLight(0xffe9c2, 2.32) at (220, 380, 300)
  // - Hemisphere fill: sky 0xd8e8f4, ground 0x7c7b72, intensity 0.50
  // - Crisp wet-ink specular + subtle stage-sky IBL + models/bean warm sun Fresnel rim
  vec3 L = normalize(vec3(220.0, 380.0, 300.0));
  vec3 H = normalize(L + V);
  float ndl = max(dot(N, L), 0.0);
  float ndv = clamp(dot(N, V), 0.001, 1.0);
  float ndh = max(dot(N, H), 0.0);
  float vdh = clamp(dot(V, H), 0.0, 1.0);

  // Charcoal-black liquid ink core (matches models/bean rubber albedo).
  vec3 albedo = vec3(0.011, 0.011, 0.010) * uTint;
  // Linear RGB of 0xffe9c2 * 2.32
  vec3 sunCol = vec3(1.0, 0.815, 0.541) * 2.32;
  // Linear RGB of sky (0xd8e8f4) and ground (0x7c7b72)
  vec3 skyCol = vec3(0.687, 0.807, 0.905);
  vec3 gndCol = vec3(0.201, 0.198, 0.168);

  vec3 diffuse = (albedo / 3.14159265) * sunCol * ndl;
  diffuse += albedo * mix(gndCol, skyCol, N.y * 0.5 + 0.5) * 0.50;

  // Wet ink GGX specular + subtle clearcoat glint so drops read as dense glossy India ink
  // (matching the living bean's charcoal-black core without looking like bright glass marbles).
  float rough = clamp(uBlend.w, 0.14, 0.45);
  float a = rough * rough;
  float a2 = a * a;
  float k = ((rough + 1.0) * (rough + 1.0)) * 0.125;
  float F0 = 0.045;
  float F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
  float spec = (ggxD(ndh, a2) * ggxG1(ndl, k) * ggxG1(ndv, k) * F) / max(4.0 * ndl * ndv, 1e-4);
  vec3 specular = sunCol * spec * ndl * 0.56;

  // Soft wet-ink glint aligned with the sun disc.
  float coatA = 0.075;
  float coatSpec = ggxD(ndh, coatA * coatA) * 0.032 * ndl;
  specular += sunCol * coatSpec * 0.24;

  // Soft stage environment reflection along R (sky gradient + upper-right warm sun disc).
  vec3 R = reflect(-V, N);
  vec3 env = R.y >= 0.0
    ? mix(vec3(0.70, 0.73, 0.70), vec3(0.26, 0.44, 0.72), pow(clamp(R.y, 0.0, 1.0), 0.55))
    : mix(vec3(0.70, 0.73, 0.70), vec3(0.22, 0.19, 0.13), pow(clamp(-R.y, 0.0, 1.0), 0.45));
  float sunDot = dot(R, L);
  env += vec3(1.0, 0.94, 0.80) * smoothstep(0.92, 0.992, sunDot) * 1.1;
  float envF = F0 + (1.0 - F0) * pow(1.0 - ndv, 4.2);
  vec3 ibl = env * envF * 0.20;

  // Damp grazing sky/rim reflection on flattened puddles sitting low on the grass line
  // (same flat-puddle treatment as jelly in cast.ts so flat ink stays rich black, not silver-grey).
  float flatPuddle = (1.0 - smoothstep(7.2, 11.5, hitPos.y)) * smoothstep(0.62, 0.92, N.y);
  float flatDamp = 1.0 - 0.72 * flatPuddle;

  // World-oriented warm sun Fresnel rim (identical parameters to models/bean in cast.ts).
  float rimFresnel = pow(1.0 - ndv, 2.9);
  float sunMask = smoothstep(0.14, 0.80, dot(N, normalize(vec3(0.42, 0.86, 0.28))));
  vec3 rim = vec3(0.85, 0.72, 0.46) * sunMask * rimFresnel * flatDamp;

  vec3 color = diffuse + specular * mix(1.0, 0.65, flatPuddle) + ibl * flatDamp + rim;
  gl_FragColor = vec4(color, alpha);
}
`;

export class BeanInkRenderer {
  readonly wrapper = new THREE.Group();
  private mesh: THREE.Mesh;
  private geometry: THREE.PlaneGeometry;
  private material: THREE.ShaderMaterial;
  private blobPos: THREE.Vector4[];
  private blobRad: THREE.Vector4[];
  private blendUniform = new THREE.Vector4();
  private normalMat = new THREE.Matrix3();
  private tintColor = new THREE.Color(0xffffff);
  private rect = new THREE.Vector4();

  constructor() {
    this.blobPos = Array.from({ length: MAX_BLOBS }, () => new THREE.Vector4());
    this.blobRad = Array.from({ length: MAX_BLOBS }, () => new THREE.Vector4());
    // A unit square: `uRect` stretches it over the ink of the frame being drawn.
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.material = new THREE.ShaderMaterial({
      vertexShader: inkVertexShader,
      fragmentShader: inkFragmentShader,
      uniforms: {
        uCount: { value: 0 },
        uTierSplit: { value: 0 },
        uBlobPos: { value: this.blobPos },
        uBlobRad: { value: this.blobRad },
        uBlend: { value: this.blendUniform },
        uNormalMat: { value: this.normalMat },
        uTint: { value: this.tintColor },
        uRect: { value: this.rect },
      },
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.wrapper.add(this.mesh);
  }

  /**
   * Updates the shader uniforms and world transform for one stepped frame of `s_bean_die`.
   * Returns false when all ink has vanished (nothing to render).
   */
  prepare(
    frame: number,
    x: number,
    y: number,
    sx: number,
    sy: number,
    angleDeg: number,
    colorHex: number,
  ): boolean {
    const field = beanDeathField(frame);
    // The shader blends the first `uTierSplit` blobs as the body and the rest as drops, so pack
    // tier 0 first. The quad is fitted to what is packed.
    let idx = 0;
    let tier0 = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const tier of [0, 1] as const) {
      for (const b of field.blobs) {
        if (b.tier !== tier || b.radius.x <= 0.1 || b.radius.y <= 0.1 || b.radius.z <= 0.1) continue;
        this.blobPos[idx]!.set(b.position.x, b.position.y, b.position.z, Math.cos(b.angle));
        this.blobRad[idx]!.set(b.radius.x, b.radius.y, b.radius.z, Math.sin(b.angle));
        idx++;
        const reach = Math.max(b.radius.x, b.radius.y);
        minX = Math.min(minX, b.position.x - reach);
        maxX = Math.max(maxX, b.position.x + reach);
        minY = Math.min(minY, b.position.y - reach);
        maxY = Math.max(maxY, b.position.y + reach);
      }
      if (tier === 0) tier0 = idx;
    }
    const count = idx;
    if (count === 0) return false;
    // Room for the smooth union's swell between blobs and for the anti-aliased edge.
    const margin = Math.max(field.mainBlend, field.budBlend) * 0.55 + EDGE_MARGIN;
    this.rect.set(minX - margin, minY - margin, maxX - minX + 2 * margin, maxY - minY + 2 * margin);

    this.material.uniforms.uCount!.value = count;
    this.material.uniforms.uTierSplit!.value = tier0;
    this.blendUniform.set(field.mainBlend, field.dropBlend, field.budBlend, field.roughness);

    if (colorHex === 0xffffff) this.tintColor.setRGB(1, 1, 1);
    else this.tintColor.setHex(colorHex);

    const rad = (angleDeg * Math.PI) / 180;
    const zScale = (Math.abs(sx) + Math.abs(sy)) / 2;
    this.wrapper.position.set(x, -y, 0);
    this.wrapper.rotation.set(0, 0, rad);
    this.wrapper.scale.set(sx, sy, zScale);
    this.wrapper.updateMatrixWorld(true);
    this.normalMat.getNormalMatrix(this.wrapper.matrixWorld);
    return true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
