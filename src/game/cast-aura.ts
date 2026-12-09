// The Stickman's auras (RENDERING.md, "Auras"): the light he gives off while he is Immortal, and
// the red flames around him while the bonus lasts. Both grow out of his own silhouette.
//
// Every actor of the Cast is drawn alone into the Cast's target before it is laid on the world
// (cast.ts), so that target holds the Stickman's silhouette and nothing else. Its coverage is taken
// at a quarter of the size, blurred twice (a narrow blur, then a wide one on top of it), and the
// aura is drawn from those two blurs onto the world, behind the Stickman, before he is laid over it:
//
//   - the Immortal glow: a white light that hugs the body and a wide cool blue halo around it,
//     added to what is behind (light on light: it shows on the sky as a brighter patch, on the
//     trees and the barn as a light). It breathes slowly, and goes out with the shield's light
//     (light.ts, SHIELD_OUT).
//   - the bonus aura: a translucent red envelope around the body, with a thin bright edge that
//     licks upward in tongues and streaks of energy rising through it: the wide blur is read
//     through a noise that scrolls up, and cut at a low level. Close to the body it runs hot
//     orange. It is laid over what is behind like paint, so it is red on the bright sky too.
//
// Everything moves with the game's tick, so it stands still when the game does.
import * as THREE from 'three';
import { isEmptyRect, type AuraScissorPlan, type ScissorRect } from './cast-bounds';

/** What the Stickman gives off this frame. Each strength runs 0 (none) to 1. */
export interface Aura {
  immortal: number;
  bonus: number;
  /** The game's tick: the flames and the breathing move with it. */
  tick: number;
}

/** The look of the auras. Colours are linear-ish display values (the world target is sRGB-encoded). */
export const AURA = {
  /** The glow that hugs the body, and the wide halo around it. */
  immortal: {
    core: [1.0, 1.0, 1.0] as const,
    halo: [0.45, 0.72, 1.0] as const,
    /** The blurs' sigmas, in game px. */
    narrow: 2.2,
    wide: 13,
    /** How bright the hug and the halo are at full strength. */
    gain: [1.1, 1.35] as const,
  },
  bonus: {
    /** The aura's fill, its bright edge, and the heat close to the body. */
    tip: [0.72, 0.03, 0.03] as const,
    mid: [1.0, 0.2, 0.08] as const,
    hot: [1.0, 0.5, 0.15] as const,
    narrow: 3,
    wide: 10,
    /** How far the aura's tongues reach up, in game px. */
    rise: 26,
  },
} as const;

/** Each aura target is this fraction of the Cast's target. */
const DOWN = 4;

const quadVertex = `varying vec2 at; void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }`;

// The coverage of the Cast's target, at a quarter of its size: the mean of 4 bilinear taps, each the
// mean of 4 texels, over the 4 x 4 texels under one small one.
const gatherFragment = `
uniform sampler2D map;
uniform vec2 texel; // of the Cast's target
varying vec2 at;
void main(){
  float a=texture2D(map,at+texel*vec2(-1.,-1.)).a+texture2D(map,at+texel*vec2(1.,-1.)).a
    +texture2D(map,at+texel*vec2(-1.,1.)).a+texture2D(map,at+texel*vec2(1.,1.)).a;
  gl_FragColor=vec4(a*.25);
}
`;

// One direction of a Gaussian blur: 17 bilinear taps spread over 2.3 sigmas each way.
const blurFragment = `
uniform sampler2D map;
uniform vec2 dir;    // one texel of the source, along the blur
uniform float sigma; // in texels
varying vec2 at;
void main(){
  float sum=0., w=0.;
  for(int i=-8;i<=8;i++){
    float t=float(i)*max(sigma/3.5,.5);
    float k=exp(-t*t/(2.*sigma*sigma));
    sum+=texture2D(map,at+dir*t).r*k; w+=k;
  }
  gl_FragColor=vec4(sum/w);
}
`;

const auraFragment = `
uniform sampler2D narrow;
uniform sampler2D wide;
uniform sampler2D body;  // the Cast's target: the Stickman himself
uniform vec4 bodyUv;     // normalized UV bounds (minU, minV, maxU, maxV) cleared in body
uniform float immortal;
uniform float bonus;
uniform float time;      // seconds of game time
uniform vec2 game;       // game px per texture unit (the view's width and height)
uniform vec3 iCore, iHalo, bTip, bMid, bHot;
uniform vec2 iGain;
uniform float rise;
varying vec2 at;

float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}

void main(){
  float inside=(at.x>=bodyUv.x&&at.x<=bodyUv.z&&at.y>=bodyUv.y&&at.y<=bodyUv.w)?texture2D(body,at).a:0.;
  vec3 add=vec3(0.);
  vec4 paint=vec4(0.);
  if(bonus>0.){
    // The world in game px, +Y up. Two noises scroll up at different speeds, so the aura's edge
    // licks upward and never repeats a shape.
    vec2 p=at*game;
    vec2 q=vec2(p.x*.09,p.y*.05-time*1.9);
    float n=noise(q)*.65+noise(q*2.3+vec2(5.2,-time*1.3))*.35;
    // Read the silhouette below where we are: the aura reaches higher above him than beside him,
    // and further where the noise is high: those are its tongues.
    vec2 off=vec2((n-.5)*5.,-rise*n*n)/game;
    float m=texture2D(wide,at+off).r;
    float near=texture2D(narrow,at).r;
    float field=m+(n-.5)*.1;
    float shape=smoothstep(.1,.125,field);
    // a thin bright band along the aura's edge, and inside it a translucent fill that thickens
    // toward the body, with streaks of energy rising through it
    float edge=shape*(1.-smoothstep(.13,.19,field));
    float streak=noise(vec2(p.x*.32,p.y*.035-time*3.4));
    float fill=shape*(.1+.22*smoothstep(.12,.6,field))*(.45+.9*streak);
    vec3 c=mix(bTip,bMid,clamp(edge*1.4,0.,1.));
    float a=clamp(fill+edge*.72,0.,1.)*bonus*(1.-inside);
    paint=vec4(c*a,a);
    // the heat close to his body, and a little red light over everything the aura covers
    add+=(bHot*smoothstep(.08,.6,near)*.55+bMid*shape*.12)*bonus*(1.-inside);
  }
  if(immortal>0.){
    float near=texture2D(narrow,at).r, far=texture2D(wide,at).r;
    float breathe=.88+.12*sin(time*3.1);
    add+=(iCore*near*iGain.x+iHalo*far*iGain.y)*immortal*breathe*(1.-inside);
  }
  // premultiplied: paint over what is behind, then the light added on top
  gl_FragColor=vec4(paint.rgb+add*(1.-paint.a),paint.a);
}
`;

export class CastAura {
  private mask = this.target();
  private temp = this.target();
  private narrow = this.target();
  private wide = this.target();
  private quad = new THREE.PlaneGeometry(2, 2);
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private scene = new THREE.Scene();
  private mesh: THREE.Mesh;
  private gather: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private aura: THREE.ShaderMaterial;

  constructor() {
    const pass = { depthTest: false, depthWrite: false, toneMapped: false };
    this.gather = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: gatherFragment,
      uniforms: { map: { value: null }, texel: { value: new THREE.Vector2() } },
      ...pass,
    });
    this.blur = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: blurFragment,
      uniforms: { map: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 1 } },
      ...pass,
    });
    const v3 = (c: readonly number[]) => ({ value: new THREE.Vector3(...c) });
    this.aura = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: auraFragment,
      uniforms: {
        narrow: { value: this.narrow.texture },
        wide: { value: this.wide.texture },
        body: { value: null },
        bodyUv: { value: new THREE.Vector4(0, 0, 1, 1) },
        immortal: { value: 0 },
        bonus: { value: 0 },
        time: { value: 0 },
        game: { value: new THREE.Vector2() },
        iCore: v3(AURA.immortal.core),
        iHalo: v3(AURA.immortal.halo),
        iGain: { value: new THREE.Vector2(...AURA.immortal.gain) },
        bTip: v3(AURA.bonus.tip),
        bMid: v3(AURA.bonus.mid),
        bHot: v3(AURA.bonus.hot),
        rise: { value: AURA.bonus.rise },
      },
      // premultiplied over: the flames cover, the light adds
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      ...pass,
    });
    this.mesh = new THREE.Mesh(this.quad, this.gather);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  private target() {
    return new THREE.WebGLRenderTarget(4, 4, {
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
  }

  private prevScissor = new THREE.Vector4();

  private pass(
    gl: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    to: THREE.WebGLRenderTarget,
    scissor?: ScissorRect,
  ) {
    if (scissor) {
      if (isEmptyRect(scissor)) return;
      to.scissor.set(scissor.x, scissor.y, scissor.w, scissor.h);
      to.scissorTest = true;
    } else {
      to.scissorTest = false;
    }
    this.mesh.material = material;
    gl.setRenderTarget(to);
    gl.render(this.scene, this.camera);
  }

  private clearRect(gl: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget, scissor: ScissorRect) {
    if (isEmptyRect(scissor)) return;
    to.scissor.set(scissor.x, scissor.y, scissor.w, scissor.h);
    to.scissorTest = true;
    gl.setRenderTarget(to);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, false, false);
  }

  private blurInto(
    gl: THREE.WebGLRenderer,
    from: THREE.WebGLRenderTarget,
    to: THREE.WebGLRenderTarget,
    sigma: number,
    tempClear?: ScissorRect,
    horiz?: ScissorRect,
    toClear?: ScissorRect,
    vert?: ScissorRect,
  ) {
    const u = this.blur.uniforms;
    u.sigma!.value = Math.max(sigma, 0.5);
    if (tempClear) this.clearRect(gl, this.temp, tempClear);
    u.map!.value = from.texture;
    (u.dir!.value as THREE.Vector2).set(1 / from.width, 0);
    this.pass(gl, this.blur, this.temp, horiz);
    if (toClear) this.clearRect(gl, to, toClear);
    u.map!.value = this.temp.texture;
    (u.dir!.value as THREE.Vector2).set(0, 1 / from.height);
    this.pass(gl, this.blur, to, vert);
  }

  /**
   * Draw the aura of the actor in `cast` (the Cast's target, holding him alone) onto `world`, before
   * he is laid over it. `logicalWidth`: the view's width in game px. When `plan` is given, every
   * gather, blur, and composite pass is limited to its conservative scissor rectangle.
   */
  render(
    gl: THREE.WebGLRenderer,
    cast: THREE.WebGLRenderTarget,
    world: THREE.WebGLRenderTarget,
    aura: Aura,
    logicalWidth: number,
    logicalHeight: number,
    plan?: AuraScissorPlan,
  ) {
    const immortal = Math.max(0, Math.min(1, aura.immortal)),
      bonus = Math.max(0, Math.min(1, aura.bonus));
    if (immortal <= 0 && bonus <= 0) return;
    if (plan && isEmptyRect(plan.world)) return;
    const w = Math.max(4, Math.round(cast.width / DOWN)),
      h = Math.max(4, Math.round(cast.height / DOWN));
    for (const t of [this.mask, this.temp, this.narrow, this.wide])
      if (t.width !== w || t.height !== h) t.setSize(w, h);
    // small texels per game px
    const scale = w / logicalWidth;

    if (plan) this.clearRect(gl, this.mask, plan.maskClear);
    this.gather.uniforms.map!.value = cast.texture;
    (this.gather.uniforms.texel!.value as THREE.Vector2).set(1 / cast.width, 1 / cast.height);
    this.pass(gl, this.gather, this.mask, plan?.gather);
    // Both auras share the blurs: their sizes are blended by strength, so neither jumps as the
    // other fades out.
    const k = immortal / (immortal + bonus);
    const look = {
      narrow: AURA.bonus.narrow + (AURA.immortal.narrow - AURA.bonus.narrow) * k,
      wide: AURA.bonus.wide + (AURA.immortal.wide - AURA.bonus.wide) * k,
    };
    this.blurInto(
      gl,
      this.mask,
      this.narrow,
      look.narrow * scale,
      plan?.tempClearN,
      plan?.narrowH,
      plan?.narrowClear,
      plan?.narrow,
    );
    // the wide blur on top of the narrow one: their sigmas add as squares
    this.blurInto(
      gl,
      this.narrow,
      this.wide,
      Math.sqrt(look.wide ** 2 - look.narrow ** 2) * scale,
      plan?.tempClearW,
      plan?.wideH,
      plan?.wideClear,
      plan?.wide,
    );

    const u = this.aura.uniforms;
    u.body!.value = cast.texture;
    if (plan) (u.bodyUv!.value as THREE.Vector4).set(...plan.bodyUv);
    else (u.bodyUv!.value as THREE.Vector4).set(0, 0, 1, 1);
    u.immortal!.value = immortal;
    u.bonus!.value = bonus;
    u.time!.value = aura.tick / 30;
    (u.game!.value as THREE.Vector2).set(logicalWidth, logicalHeight);

    this.prevScissor.copy(world.scissor);
    const prevScissorTest = world.scissorTest;
    this.pass(gl, this.aura, world, plan?.world);
    world.scissor.copy(this.prevScissor);
    world.scissorTest = prevScissorTest;
    gl.setRenderTarget(world);
    for (const t of [this.mask, this.temp, this.narrow, this.wide]) t.scissorTest = false;
  }

  /** Precompile the gather, blur and aura programs against their real render targets. */
  warmup(gl: THREE.WebGLRenderer, worldTarget: THREE.WebGLRenderTarget): Promise<THREE.Object3D>[] {
    const prev = this.mesh.material;
    const pending: Promise<THREE.Object3D>[] = [];
    try {
      this.mesh.material = this.gather;
      gl.setRenderTarget(this.mask);
      pending.push(gl.compileAsync(this.scene, this.camera));
      this.mesh.material = this.blur;
      gl.setRenderTarget(this.temp);
      pending.push(gl.compileAsync(this.scene, this.camera));
      this.mesh.material = this.aura;
      gl.setRenderTarget(worldTarget);
      pending.push(gl.compileAsync(this.scene, this.camera));
    } finally {
      this.mesh.material = prev;
    }
    return pending;
  }

  dispose() {
    for (const t of [this.mask, this.temp, this.narrow, this.wide]) t.dispose();
    this.quad.dispose();
    this.gather.dispose();
    this.blur.dispose();
    this.aura.dispose();
  }
}
