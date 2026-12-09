// The light system's passes over the finished world picture (RENDERING.md, "The light system"):
//
//   1. the occluder mask: the shapes of the Stage's layers that stand in front of the sky, drawn
//      small, white where the sky shows;
//   2. the light shafts: the sun's brightness, as far as the mask lets it through, smeared along
//      the lines that leave the sun. They are light in the air between the Stage and the camera,
//      so they lie over the Stage and the Cast too, not only on the sky;
//   3. the flare: the shafts, a bloom around the sun, a star and a row of lens ghosts, laid over
//      the world. The bloom, the star and the ghosts grow and fade with how much of the sun's disc
//      the mask leaves open, so they go out behind a tree and come back as the sun shows at the
//      tree's edge. The shafts follow the mask along each ray: behind a crown a soft glow is left
//      around its edge;
//   4. the glow pools: the light of the glowing things (light.ts, glowLights) on the grass.
//
// Everything is a function of the `Game` state: the camera, the wheel's angle and the glow lights.
import * as THREE from 'three';
import { GROUND, HEIGHT, WORLD_WIDTH } from './assets';
import type { Game } from './engine';
import { MAX_GLOW_LIGHTS, SUN, sunAt, type GlowLight } from './light';
import type { Batch } from './render';
import { stage, stageBack, stageGround } from './stage';

/** Mask pixels per game pixel: the shafts are soft, so half size is enough. */
const MASK_SCALE = 0.5;

/** What the flare looks like. Colours are what the world is screened with at full strength. */
export const FLARE = {
  /** Light shafts and the glow through the gaps. */
  shafts: [0.36, 0.32, 0.2] as const,
  /** How far from the sun a shaft reaches before it has faded to 1/e, in game pixels. */
  reach: 230,
  /** The bloom over whatever covers the sun's edge. */
  bloom: [0.24, 0.21, 0.14] as const,
  bloomRadius: 62,
  star: [0.5, 0.47, 0.36] as const,
  /** The star's rays leave the sun's disc as wide as `width` (game pixels, the sigma across a ray)
   *  and narrow to their tips, `long` and `short` pixels from the sun's middle. */
  rays: { width: 9, long: 180, short: 100 },
  /** The ghosts lie on the line from the sun through the middle of the lens: where on it (0 at the
   *  sun, 1 at the middle), radius in game pixels, colour, and whether it is a ring. */
  ghosts: [
    { at: 0.42, radius: 13, colour: [0.2, 0.17, 0.09], ring: 0 },
    { at: 0.74, radius: 27, colour: [0.07, 0.13, 0.12], ring: 1 },
    { at: 1.08, radius: 9, colour: [0.19, 0.13, 0.11], ring: 0 },
    { at: 1.42, radius: 40, colour: [0.1, 0.09, 0.05], ring: 0 },
    { at: 1.74, radius: 19, colour: [0.07, 0.12, 0.13], ring: 1 },
    { at: 2.12, radius: 58, colour: [0.07, 0.06, 0.04], ring: 0 },
  ],
} as const;

const quadVertex = `varying vec2 at; void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }`;

const shaftFragment = `
uniform sampler2D mask;
uniform vec2 sun;   // game px
uniform vec2 size;  // the view, game px
uniform float reach;
varying vec2 at;
void main(){
  vec2 p=vec2(at.x*size.x,(1.-at.y)*size.y);
  vec2 to=sun-p;
  // a different start for each pixel hides the steps of the march
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float sum=0.;
  for(int i=0;i<32;i++){
    vec2 q=p+to*((float(i)+jitter)/32.);
    float open=texture2D(mask,vec2(q.x/size.x,1.-q.y/size.y)).r;
    float r=length(q-sun);
    // the sun's own brightness there: its disc and the glow around it
    sum+=open*(exp(-pow(r/${(SUN.disc * 1.5).toFixed(1)},1.7))+.18*exp(-pow(r/${(SUN.glow * 0.5).toFixed(1)},1.4)));
  }
  gl_FragColor=vec4(vec3(sum/32.*exp(-length(to)/reach)),1.);
}
`;

// How much of the sun's disc shows: read once, in the vertex shader, from the blurred mask.
const flareVertex = `
uniform sampler2D mask;
uniform vec2 sun;
uniform vec2 size;
varying vec2 at;
varying float seen;
void main(){
  at=uv;
  float sum=textureLod(mask,vec2(sun.x/size.x,1.-sun.y/size.y),1.).r;
  for(int i=0;i<12;i++){
    float a=float(i)*.5236+(i<6?0.:.2618);
    vec2 q=sun+vec2(cos(a),sin(a))*(i<6?${(SUN.disc * 0.45).toFixed(1)}:${(SUN.disc * 0.85).toFixed(1)});
    sum+=textureLod(mask,vec2(q.x/size.x,1.-q.y/size.y),1.).r;
  }
  seen=sum/13.;
  gl_Position=vec4(position.xy,0.,1.);
}
`;

const flareFragment = `
uniform sampler2D mask;
uniform sampler2D shafts;
uniform vec2 sun;
uniform vec2 size;
uniform vec2 middle; // the middle of the lens, game px
uniform float turn;  // the star's angle
varying vec2 at;
varying float seen;
void main(){
  vec2 p=vec2(at.x*size.x,(1.-at.y)*size.y);
  vec2 d=p-sun;
  float r=length(d);
  vec3 c=vec3(${FLARE.shafts.join(',')})*texture2D(shafts,at).r;
  // the bloom lies over what covers the sun too, as long as some of the disc shows
  c+=vec3(${FLARE.bloom.join(',')})*exp(-pow(r/${FLARE.bloomRadius.toFixed(1)},1.3))*smoothstep(0.,.55,seen);
  // A star of four long and four short rays. Each ray is a wedge that leaves the disc at the
  // disc's own width and narrows to its tip, so the rays come from the sun's circle and not from
  // a point. They are part of the sun: what stands in front of the sun stands in front of them,
  // and they are gone before the last of the disc is.
  float rays=0.;
  for(int i=0;i<8;i++){
    float a=turn+float(i)*.7854;
    vec2 u=vec2(cos(a),sin(a));
    float along=dot(d,u), across=d.x*u.y-d.y*u.x;
    bool big=i==0||i==2||i==4||i==6;
    float reach=(big?${FLARE.rays.long.toFixed(1)}:${FLARE.rays.short.toFixed(1)})*mix(.55,1.,seen);
    float taper=clamp(1.-along/reach,0.,1.);
    float wide=${FLARE.rays.width.toFixed(1)}*taper+.6;
    rays+=step(0.,along)*exp(-across*across/(wide*wide))*taper*sqrt(taper)*(big?1.:.5);
  }
  float clear=textureLod(mask,at,1.).r;
  c+=vec3(${FLARE.star.join(',')})*min(rays,1.4)*clear*smoothstep(.1,.8,seen);
  // the ghosts need most of the sun
  float ghost=smoothstep(.25,.95,seen);
  vec2 axis=middle-sun;
  ${FLARE.ghosts
    .map(
      (g) => `{
    float gr=length(p-(sun+axis*${g.at.toFixed(2)}))/${g.radius.toFixed(1)};
    float shape=${
      g.ring
        ? `(1.-smoothstep(0.,.16,abs(gr-.86)))+.25*(1.-smoothstep(.7,1.,gr))`
        : `(1.-smoothstep(.72,1.,gr))*(.45+.55*gr*gr)`
    };
    c+=vec3(${g.colour.join(',')})*shape*ghost;
  }`,
    )
    .join('\n  ')}
  gl_FragColor=vec4(c,1.);
}
`;

const glowVertex = `
varying vec2 vPos;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  vPos=world.xy;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;
const glowFragment = `
uniform int uCount;
uniform vec3 uPos[${MAX_GLOW_LIGHTS}];   // on screen, and the radius
uniform vec3 uColor[${MAX_GLOW_LIGHTS}];
uniform sampler2D uGround;
uniform vec4 uGroundRect; // viewX - groundX, groundY, groundW, groundH
varying vec2 vPos;
void main(){
  vec2 uv=vec2((vPos.x+uGroundRect.x)/uGroundRect.z,1.-(vPos.y-uGroundRect.y)/uGroundRect.w);
  float paint=texture2D(uGround,uv).a*step(0.,uv.x)*step(uv.x,1.);
  if(paint<=.01) discard;
  vec3 c=vec3(0.);
  for(int i=0;i<${MAX_GLOW_LIGHTS};i++){
    if(i>=uCount) break;
    vec3 l=uPos[i];
    // the grass is seen edge-on: the light's height above it counts, the row of the grass does not
    float dx=vPos.x-l.x, up=max(${(GROUND - 8).toFixed(1)}-l.y,0.)*.7;
    c+=uColor[i]*exp(-1.6*(dx*dx+up*up)/(l.z*l.z));
  }
  // on the grass; the soil's face below keeps a little of it
  float rows=mix(.3,1.,1.-smoothstep(398.,420.,vPos.y));
  gl_FragColor=vec4(c*paint*rows*.55,1.);
}
`;

// lit: dst + dst * src. Light on a surface brightens it in the surface's own colour, which shows on
// the grass where a screen blend, on a colour this bright, shows nothing.
const LIT = {
  transparent: true,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.DstColorFactor,
  blendDst: THREE.OneFactor,
  blendEquationAlpha: THREE.AddEquation,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
} as const;

// screen: dst + src * (1 - dst), so light never clips the bright sky
const SCREEN = {
  transparent: true,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneMinusDstColorFactor,
  blendDst: THREE.OneFactor,
  blendEquationAlpha: THREE.AddEquation,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
} as const;

export class LightRenderer {
  private maskScene = new THREE.Scene();
  private maskTarget = new THREE.WebGLRenderTarget(4, 4, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  private shaftTarget = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private quad = new THREE.PlaneGeometry(2, 2);
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private shaftScene = new THREE.Scene();
  private flareScene = new THREE.Scene();
  private glowScene = new THREE.Scene();
  private shaftMaterial: THREE.ShaderMaterial;
  private flareMaterial: THREE.ShaderMaterial;
  private glowMaterial: THREE.ShaderMaterial;
  private glowMesh: THREE.Mesh;
  private glowGeometry = new THREE.PlaneGeometry(1, 1);
  private sun = new THREE.Vector2();
  private size = new THREE.Vector2();
  private glowPos = Array.from({ length: MAX_GLOW_LIGHTS }, () => new THREE.Vector3(0, 0, 1));
  private glowColor = Array.from({ length: MAX_GLOW_LIGHTS }, () => new THREE.Vector3());
  private groundRect = new THREE.Vector4(
    0,
    stage.layers.ground!.y,
    stage.layers.ground!.w,
    stage.layers.ground!.h,
  );

  /** `mask`: a batch of its own, which draws the Stage's layers as black shapes. */
  constructor(
    private mask: Batch,
    groundTexture?: THREE.Texture,
  ) {
    mask.setSilhouette(true);
    this.maskScene.add(mask.mesh);
    const shared = { sun: { value: this.sun }, size: { value: this.size } };
    this.shaftMaterial = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: shaftFragment,
      uniforms: { ...shared, mask: { value: this.maskTarget.texture }, reach: { value: FLARE.reach } },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.flareMaterial = new THREE.ShaderMaterial({
      vertexShader: flareVertex,
      fragmentShader: flareFragment,
      uniforms: {
        ...shared,
        mask: { value: this.maskTarget.texture },
        shafts: { value: this.shaftTarget.texture },
        middle: { value: new THREE.Vector2() },
        turn: { value: 0 },
      },
      ...SCREEN,
    });
    this.glowMaterial = new THREE.ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      uniforms: {
        uCount: { value: 0 },
        uPos: { value: this.glowPos },
        uColor: { value: this.glowColor },
        uGround: { value: groundTexture ?? null },
        uGroundRect: { value: this.groundRect },
      },
      side: THREE.DoubleSide,
      ...LIT,
    });
    for (const [scene, material] of [
      [this.shaftScene, this.shaftMaterial],
      [this.flareScene, this.flareMaterial],
    ] as const) {
      const mesh = new THREE.Mesh(this.quad, material);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    this.glowMesh = new THREE.Mesh(this.glowGeometry, this.glowMaterial);
    this.glowMesh.frustumCulled = false;
    this.glowScene.add(this.glowMesh);
  }

  /** Draw the light over the world picture in `worldTarget`. `camera`: the game's own. */
  render(
    gl: THREE.WebGLRenderer,
    g: Game,
    camera: THREE.OrthographicCamera,
    worldTarget: THREE.WebGLRenderTarget,
    glow: GlowLight[],
  ) {
    // the glow pools, on the grass
    if (glow.length && this.glowMaterial.uniforms.uGround!.value) {
      glow.forEach((l, i) => {
        this.glowPos[i]!.set(l.x, l.y, l.radius);
        this.glowColor[i]!.set(...l.color);
      });
      this.glowMaterial.uniforms.uCount!.value = glow.length;
      this.groundRect.x = g.viewX - stage.layers.ground!.x;
      const top = stage.layers.ground!.y,
        bottom = 440;
      this.glowMesh.position.set(g.width / 2, (top + bottom) / 2, 0);
      this.glowMesh.scale.set(g.width, bottom - top, 1);
      gl.setRenderTarget(worldTarget);
      gl.render(this.glowScene, camera);
    }

    // the occluder mask: every layer in front of the sky, and the ground
    const w = Math.max(4, Math.round(g.width * MASK_SCALE)),
      h = Math.round(HEIGHT * MASK_SCALE);
    if (this.maskTarget.width !== w || this.maskTarget.height !== h) {
      this.maskTarget.setSize(w, h);
      this.shaftTarget.setSize(w, h);
    }
    const b = this.mask;
    b.begin();
    for (const d of stageBack(g.viewX, g.width, g.windmill).slice(1)) b.stage({ ...d, shadow: undefined });
    b.stage(stageGround(g.viewX));
    b.end();
    gl.setRenderTarget(this.maskTarget);
    gl.setClearColor(0xffffff, 1);
    gl.clear(true, false, false);
    gl.render(this.maskScene, camera);

    const sun = sunAt(g.width);
    this.sun.set(sun.x, sun.y);
    this.size.set(g.width, HEIGHT);
    gl.setRenderTarget(this.shaftTarget);
    gl.render(this.shaftScene, this.quadCamera);

    // The lens moves a little with the camera, so the ghosts slide and the star turns as the
    // player runs: the sun itself never moves on screen.
    const pan = g.viewX - (WORLD_WIDTH - g.width) / 2;
    (this.flareMaterial.uniforms.middle!.value as THREE.Vector2).set(g.width / 2 - pan * 0.07, HEIGHT * 0.5);
    this.flareMaterial.uniforms.turn!.value = 0.35 + pan * 0.0012;
    gl.setRenderTarget(worldTarget);
    gl.render(this.flareScene, this.quadCamera);
  }

  /** Precompile the glow-pool, light-shaft and flare programs against their real render targets. */
  warmup(
    gl: THREE.WebGLRenderer,
    camera: THREE.OrthographicCamera,
    worldTarget: THREE.WebGLRenderTarget,
  ): Promise<THREE.Object3D>[] {
    const pending: Promise<THREE.Object3D>[] = [];
    if (this.glowMaterial.uniforms.uGround!.value) {
      gl.setRenderTarget(worldTarget);
      pending.push(gl.compileAsync(this.glowScene, camera));
    }
    gl.setRenderTarget(this.shaftTarget);
    pending.push(gl.compileAsync(this.shaftScene, this.quadCamera));
    gl.setRenderTarget(worldTarget);
    pending.push(gl.compileAsync(this.flareScene, this.quadCamera));
    return pending;
  }

  dispose() {
    this.mask.dispose();
    this.maskTarget.dispose();
    this.shaftTarget.dispose();
    this.quad.dispose();
    this.glowGeometry.dispose();
    this.shaftMaterial.dispose();
    this.flareMaterial.dispose();
    this.glowMaterial.dispose();
  }
}
