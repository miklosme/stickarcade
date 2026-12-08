import * as THREE from 'three';
import { assets, GROUND, HEIGHT, VIEW_WIDTH, clamp } from './assets';
import type { Region } from './types';
import { Game, type Actor } from './engine';
import type { TutorialVariant } from './input-device';
import { SHADOW, stage, stageBack, stageGround, stageNames, type StageDraw } from './stage';
import { beanDeathFlightOf } from '../anim/bean';
import { CastRenderer, type CastDraw, type CastLibrary } from './cast';
import { PlankVariantTracker } from './cast-crate';
import { ShadowRenderer } from './shadow';
import { isSmokeSprite, SmokeRenderer } from './smoke';
import { isMudSprite, MudSplashRenderer } from './mud';
import logo from './logo.json';
import artManifest from './art.json';
import uiManifest from './ui.json';

interface ArtPage {
  file: string;
  w: number;
  h: number;
}
interface ArtFrame {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  dw: number;
  dh: number;
  ox: number;
  oy: number;
}
export const art = artManifest as {
  scale: number;
  pages: ArtPage[];
  sprites: Record<string, ArtFrame[]>;
};
interface UiGlyph extends ArtFrame {
  shift: number;
}
interface UiFont {
  height: number;
  glyphs: Record<string, UiGlyph>;
}
export const ui = uiManifest as {
  scale: number;
  pages: ArtPage[];
  sprites: Record<string, ArtFrame[]>;
  fonts?: Record<string, UiFont>;
};
/** CSS background slice metrics for drawing a packed remade UI sprite frame inside an HTML element. */
export function uiSpriteStyle(sprite: string, frame: number, scale: number) {
  const f = ui.sprites[sprite]?.[frame];
  if (!f) return null;
  const page = ui.pages[f.page];
  if (!page) return null;
  const width = f.dw * scale;
  const height = f.dh * scale;
  const sx = width / f.w;
  const sy = height / f.h;
  return {
    file: page.file,
    width,
    height,
    backgroundSize: `${page.w * sx}px ${page.h * sy}px`,
    backgroundPosition: `${-f.x * sx}px ${-f.y * sy}px`,
  };
}
const extraPages: ArtPage[] = [...art.pages, ...ui.pages];
const UI_PAGE_OFFSET = art.pages.length;

// The batch's base textures (material 0): the Original's atlas pages, then the painted Stage's
// layers (stage.ts), then the logo (logo.json, built by scripts/logo-build.ts). New-style 2D
// sprite art (art.json, built by scripts/art-build.ts) and remade 2D UI art (ui.json, built by
// scripts/ui-build.ts) are bound to separate materials of at most 16 textures each, drawn in order
// through BufferGeometry groups so draw order is preserved.
const LOGO_PAGE = assets.pages.length + stageNames.length;
const TEXTURES = LOGO_PAGE + 1;
const MAX_ART_TEXTURES = 16;

const vertexShader = `
attribute float page;
attribute vec4 tint;
varying vec2 texcoord;
varying float texpage;
varying vec4 color;
void main(){ texcoord=uv; texpage=page; color=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`;
const fragmentShader = `
uniform sampler2D atlas[${TEXTURES}];
// the shadow one Stage layer casts on another (stage.ts, StageDraw.shadow)
uniform float shadowOn;   // the page that takes the shadow, -1 for none
uniform float shadowFrom; // the page that casts it
uniform mat3 shadowAt;    // from the taking picture's coordinates to the casting picture's
uniform vec2 shadowStep;  // the distance between two blur taps, in the casting picture's coordinates
uniform float shadowBias; // the mip level a tap reads, so the taps blend into each other
uniform vec3 shadowTint;
varying vec2 texcoord;
varying float texpage;
varying vec4 color;
vec4 page(float p,vec2 at,float bias){
  ${Array.from({ length: TEXTURES }, (_, i) => `${i ? 'else ' : ''}if(p > ${i - 0.5} && p < ${i + 0.5}) return texture2D(atlas[${i}],at,bias);`).join('\n  ')}
  return vec4(1.);
}
void main(){
  vec4 pixel=page(texpage,texcoord,0.);
  if(abs(texpage-shadowOn)<.5){
    vec2 at=(shadowAt*vec3(texcoord.x,1.-texcoord.y,1.)).xy;
    float cover=0.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 tap=at+vec2(float(i),float(j))*shadowStep;
      vec2 inside=step(vec2(0.),tap)*step(tap,vec2(1.));
      cover+=page(shadowFrom,vec2(tap.x,1.-tap.y),shadowBias).a*inside.x*inside.y*(2.-abs(float(i)))*(2.-abs(float(j)));
    }
    pixel.rgb*=mix(vec3(1.),shadowTint,cover/16.);
  }
  gl_FragColor=pixel*color;
}
`;
function artFragmentShader(count: number) {
  return `
uniform sampler2D atlas[${count}];
varying vec2 texcoord;
varying float texpage;
varying vec4 color;
vec4 page(float p,vec2 at){
  ${Array.from({ length: count }, (_, i) => `${i ? 'else ' : ''}if(p > ${i - 0.5} && p < ${i + 0.5}) return texture2D(atlas[${i}],at,-0.85);`).join('\n  ')}
  return vec4(1.);
}
void main(){
  gl_FragColor=page(texpage,texcoord)*color;
}
`;
}
// One ordered triangle stream preserves GM draw order while batching every atlas.
export class Batch {
  /** When true, `sprite()` and `'digits'` text always draw the Original's art (2D reference mode). */
  original = false;
  /** When true, `sprite()` also resolves remade UI sprites from `src/game/ui.json` (used by `uiBatch`). */
  useUI = false;
  geometry = new THREE.BufferGeometry();
  material: THREE.ShaderMaterial;
  private materials: THREE.ShaderMaterial[];
  mesh: THREE.Mesh;
  capacity = 8192 * 6;
  count = 0;
  private groupMaterial = -1;
  private groupStart = 0;
  position = new Float32Array(this.capacity * 3);
  uv = new Float32Array(this.capacity * 2);
  page = new Float32Array(this.capacity);
  tint = new Float32Array(this.capacity * 4);
  constructor(textures: THREE.Texture[]) {
    for (const [name, data, itemSize] of [
      ['position', this.position, 3],
      ['uv', this.uv, 2],
      ['page', this.page, 1],
      ['tint', this.tint, 4],
    ] as const) {
      this.geometry.setAttribute(
        name,
        new THREE.BufferAttribute(data, itemSize).setUsage(THREE.DynamicDrawUsage),
      );
    }
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        atlas: { value: textures.slice(0, TEXTURES) },
        shadowOn: { value: -1 },
        shadowFrom: { value: -1 },
        shadowAt: { value: new THREE.Matrix3() },
        shadowStep: { value: new THREE.Vector2() },
        shadowBias: { value: 0 },
        shadowTint: { value: new THREE.Vector3(...SHADOW.tint) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.materials = [this.material];
    for (let i = TEXTURES; i < textures.length; i += MAX_ART_TEXTURES) {
      const chunk = textures.slice(i, i + MAX_ART_TEXTURES);
      this.materials.push(
        new THREE.ShaderMaterial({
          vertexShader,
          fragmentShader: artFragmentShader(chunk.length),
          uniforms: { atlas: { value: chunk } },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
    }
    this.mesh = new THREE.Mesh(this.geometry, this.materials.length > 1 ? this.materials : this.material);
    this.mesh.frustumCulled = false;
  }
  private useMaterial(materialIndex: number) {
    if (this.groupMaterial !== materialIndex) {
      if (this.groupMaterial !== -1 && this.count > this.groupStart) {
        this.geometry.addGroup(this.groupStart, this.count - this.groupStart, this.groupMaterial);
      }
      this.groupMaterial = materialIndex;
      this.groupStart = this.count;
    }
  }
  begin() {
    this.count = 0;
    this.groupMaterial = -1;
    this.groupStart = 0;
    this.geometry.clearGroups();
  }
  end() {
    if (this.groupMaterial !== -1 && this.count > this.groupStart) {
      this.geometry.addGroup(this.groupStart, this.count - this.groupStart, this.groupMaterial);
    }
    this.geometry.setDrawRange(0, this.count);
    for (const attr of Object.values(this.geometry.attributes)) {
      (attr as THREE.BufferAttribute).clearUpdateRanges();
      (attr as THREE.BufferAttribute).addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  quad(
    region: Region | null,
    x: number,
    y: number,
    w: number,
    h: number,
    ox = 0,
    oy = 0,
    sx = 1,
    sy = 1,
    angle = 0,
    color = 0xffffff,
    alpha = 1,
  ) {
    if (alpha <= 0 || sx === 0 || sy === 0) return;
    if (this.count + 6 > this.capacity) throw new Error('Sprite batch capacity exceeded');
    this.useMaterial(region ? 0 : this.groupMaterial === -1 ? 0 : this.groupMaterial);
    const c = Math.cos((angle * Math.PI) / 180),
      s = Math.sin((angle * Math.PI) / 180),
      size = assets.atlasSize;
    const r = ((color >> 16) & 255) / 255,
      g = ((color >> 8) & 255) / 255,
      b = (color & 255) / 255;
    for (const [xx, yy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      const px = (xx! * w - ox) * sx,
        py = (yy! * h - oy) * sy,
        i = this.count++;
      this.position.set([x + px * c + py * s, y - px * s + py * c, 0], i * 3);
      this.uv.set(
        region ? [(region.x + xx! * region.w) / size, 1 - (region.y + yy! * region.h) / size] : [0, 0],
        i * 2,
      );
      this.page[i] = region?.page ?? -1;
      this.tint.set([r, g, b, clamp(alpha, 0, 1)], i * 4);
    }
  }
  private artQuad(
    frame: ArtFrame,
    pageOffset: number,
    x: number,
    y: number,
    sx: number,
    sy: number,
    angle: number,
    color: number,
    alpha: number,
  ) {
    if (alpha <= 0 || sx === 0 || sy === 0 || frame.dw <= 0 || frame.dh <= 0) return;
    if (this.count + 6 > this.capacity) throw new Error('Sprite batch capacity exceeded');
    const absPage = frame.page + pageOffset;
    const pageSpec = extraPages[absPage]!;
    this.useMaterial(1 + Math.floor(absPage / MAX_ART_TEXTURES));
    const localPage = absPage % MAX_ART_TEXTURES;
    const c = Math.cos((angle * Math.PI) / 180),
      s = Math.sin((angle * Math.PI) / 180);
    const r = ((color >> 16) & 255) / 255,
      g = ((color >> 8) & 255) / 255,
      b = (color & 255) / 255;
    for (const [xx, yy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      const px = (xx! * frame.dw - frame.ox) * sx,
        py = (yy! * frame.dh - frame.oy) * sy,
        i = this.count++;
      this.position.set([x + px * c + py * s, y - px * s + py * c, 0], i * 3);
      this.uv.set(
        [(frame.x + xx! * frame.w) / pageSpec.w, 1 - (frame.y + yy! * frame.h) / pageSpec.h],
        i * 2,
      );
      this.page[i] = localPage;
      this.tint.set([r, g, b, clamp(alpha, 0, 1)], i * 4);
    }
  }
  sprite(
    name: string,
    frame: number,
    x: number,
    y: number,
    sx = 1,
    sy = 1,
    angle = 0,
    color = 0xffffff,
    alpha = 1,
  ) {
    if (!this.original && this.materials.length > 1) {
      const frames = art.sprites[name];
      if (frames?.length) {
        const f = frames[Math.floor(Math.max(0, frame)) % frames.length]!;
        this.artQuad(f, 0, x, y, sx, sy, angle, color, alpha);
        return;
      }
      if (this.useUI) {
        const uiFrames = ui.sprites[name];
        if (uiFrames?.length) {
          const f = uiFrames[Math.floor(Math.max(0, frame)) % uiFrames.length]!;
          this.artQuad(f, UI_PAGE_OFFSET, x, y, sx, sy, angle, color, alpha);
          return;
        }
      }
    }
    const s = assets.sprites[name];
    if (!s) throw new Error(`Missing sprite ${name}`);
    const region = s.frames[Math.floor(Math.max(0, frame)) % s.frames.length]!;
    this.quad(region, x, y, s.width, s.height, s.originX, s.originY, sx, sy, angle, color, alpha);
  }
  /** A whole texture, placed and turned about its pivot. */
  private picture(page: number, d: Omit<StageDraw, 'name' | 'shadow'>) {
    if (this.count + 6 > this.capacity) throw new Error('Sprite batch capacity exceeded');
    this.useMaterial(0);
    const c = Math.cos((d.angle * Math.PI) / 180),
      s = Math.sin((d.angle * Math.PI) / 180);
    for (const [xx, yy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      const px = xx! * d.w - d.ox,
        py = yy! * d.h - d.oy,
        i = this.count++;
      this.position.set([d.x + px * c + py * s, d.y - px * s + py * c, 0], i * 3);
      this.uv.set([xx!, 1 - yy!], i * 2);
      this.page[i] = page;
      this.tint.set([1, 1, 1, 1], i * 4);
    }
  }
  /** One layer of the painted Stage. */
  stage(d: StageDraw) {
    const page = assets.pages.length + stageNames.indexOf(d.name);
    this.picture(page, d);
    if (d.shadow) this.shadow(d, d.shadow, page);
  }
  /** The logo, with its pivot where the Original has the origin of s_stickarcade_logo. */
  logo(x: number, y: number) {
    this.picture(LOGO_PAGE, { x, y, ox: logo.ox, oy: logo.oy, w: logo.w, h: logo.h, angle: 0 });
  }
  /** Tell the shader where `from`'s shadow lies on `on`, which is drawn as page `page`. */
  private shadow(on: StageDraw, from: StageDraw, page: number) {
    const u = this.material.uniforms,
      c = Math.cos((from.angle * Math.PI) / 180),
      s = Math.sin((from.angle * Math.PI) / 180);
    // a point of `on` (0..1 across its picture) on screen, seen from `from`'s pivot, then turned
    // back by `from`'s angle into `from`'s picture
    const x0 = on.x - on.ox - from.x,
      y0 = on.y - on.oy - from.y;
    u.shadowOn!.value = page;
    u.shadowFrom!.value = assets.pages.length + stageNames.indexOf(from.name);
    (u.shadowAt!.value as THREE.Matrix3).set(
      (c * on.w) / from.w,
      (-s * on.h) / from.w,
      (c * x0 - s * y0 + from.ox) / from.w,
      (s * on.w) / from.h,
      (c * on.h) / from.h,
      (s * x0 + c * y0 + from.oy) / from.h,
      0,
      0,
      1,
    );
    // Three taps a side, weighted 1 2 1, have the spread of a Gaussian when they are sigma * sqrt(2)
    // apart. Each reads the mip level that is as coarse as that distance, so no step shows.
    const apart = SHADOW.soft * Math.SQRT2;
    (u.shadowStep!.value as THREE.Vector2).set(apart / from.w, apart / from.h);
    u.shadowBias!.value = Math.max(0, Math.log2(apart * stage.scale) - 1);
  }
  background(name: string, x: number, y = 0) {
    const r = assets.backgrounds[name]!;
    this.quad(r, x, y, r.w, r.h);
  }
  rect(x: number, y: number, w: number, h: number, color: number, alpha = 1) {
    this.quad(null, x, y, w, h, 0, 0, 1, 1, 0, color, alpha);
  }
  roundRect(x: number, y: number, w: number, h: number, r: number, color: number, alpha: number) {
    this.rect(x + r, y, w - 2 * r, h, color, alpha);
    this.rect(x, y + r, r, h - 2 * r, color, alpha);
    this.rect(x + w - r, y + r, r, h - 2 * r, color, alpha);
    const tint = [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, alpha];
    for (const [cx, cy, start] of [
      [x + r, y + r, Math.PI],
      [x + w - r, y + r, 1.5 * Math.PI],
      [x + w - r, y + h - r, 0],
      [x + r, y + h - r, 0.5 * Math.PI],
    ]) {
      for (let j = 0; j < 8; j++) {
        const a = start! + (j * Math.PI) / 16,
          b = a + Math.PI / 16;
        for (const [px, py] of [
          [cx, cy],
          [cx! + Math.cos(a) * r, cy! + Math.sin(a) * r],
          [cx! + Math.cos(b) * r, cy! + Math.sin(b) * r],
        ]) {
          const i = this.count++;
          this.position.set([px!, py!, 0], i * 3);
          this.uv.set([0, 0], i * 2);
          this.page[i] = -1;
          this.tint.set(tint, i * 4);
        }
      }
    }
  }
  text(
    value: string | number,
    x: number,
    y: number,
    font = 'digits',
    align: 'left' | 'right' | 'center' = 'left',
    color = 0xffffff,
    alpha = 1,
    maxWidth = Infinity,
  ) {
    let chars = [...String(value)];
    const uiFont = !this.original && this.materials.length > 1 && font !== 'digits' ? ui.fonts?.[font] : undefined;
    // one lookup for measuring and drawing, so an unsupported character takes the width of the `?`
    // that is drawn for it
    const uiGlyph = (c: string) => uiFont?.glyphs[c] ?? uiFont?.glyphs['?'];
    const fontGlyph = (c: string) => assets.fonts[font]!.glyphs[c] ?? assets.fonts[font]!.glyphs['?'];
    const measure = (cs: string[]) =>
      cs.reduce(
        (w, c) =>
          w +
          (font === 'digits'
            ? assets.digitMetrics[+c]
              ? assets.digitMetrics[+c]!.width + 5
              : 0
            : uiFont
              ? (uiGlyph(c)?.shift ?? 0)
              : (fontGlyph(c)?.shift ?? 0)),
        0,
      );
    while (chars.length && measure(chars) > maxWidth) chars.pop();
    const width = measure(chars);
    let xx = x - (align === 'right' ? width : align === 'center' ? width / 2 : 0);
    for (const c of chars) {
      if (font === 'digits') {
        const metric = assets.digitMetrics[+c];
        if (!metric) continue;
        if (!this.original && this.materials.length > 1) {
          const uf = ui.sprites.s_font_score?.[+c];
          if (uf) {
            this.artQuad(uf, UI_PAGE_OFFSET, xx - metric.left, y, 1, 1, 0, color, alpha);
            xx += metric.width + 5;
            continue;
          }
        }
        const f = assets.sprites.s_font_score!.frames[+c];
        if (!f) continue;
        const region = { ...f, x: f.x + metric.left, w: metric.width };
        this.quad(region, xx, y, region.w, region.h, 0, 0, 1, 1, 0, color, alpha);
        xx += metric.width + 5;
      } else if (uiFont) {
        const glyph = uiGlyph(c);
        if (!glyph) continue;
        this.artQuad(glyph, UI_PAGE_OFFSET, xx, y, 1, 1, 0, color, alpha);
        xx += glyph.shift;
      } else {
        const glyph = fontGlyph(c);
        if (!glyph) continue;
        this.quad(glyph, xx + glyph.offset, y, glyph.w, glyph.h, 0, 0, 1, 1, 0, color, alpha);
        xx += glyph.shift;
      }
    }
    return width;
  }
  dispose() {
    this.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}
export interface GameButton {
  id: string;
  label: string;
  sprite: string;
  x: number;
  y: number;
  frame?: number;
  scale?: number;
  press?: boolean;
}
export function buttons(g: Game): GameButton[] {
  const middle = Math.floor(g.width / 2);
  if (g.paused)
    return [
      { id: 'continue', label: 'Continue', sprite: 's_button_continue', x: middle, y: 250 },
      { id: 'back', label: 'Back to menu', sprite: 's_button_back', x: middle, y: GROUND },
    ];
  if (g.mode === 'scores')
    return [
      { id: 'menu', label: 'Menu', sprite: 's_button_menu', x: 110, y: 430 },
      { id: 'x', label: 'Share on X', sprite: 's_button_twitter', x: g.width - 110, y: 430 },
    ];
  if (!g.started)
    return [
      { id: 'tutorial', label: 'Play tutorial', sprite: 's_button_tutorial', x: 1000 - g.viewX, y: 70 },
      { id: 'play', label: 'Play', sprite: 's_button_play', x: 1000 - 155 - g.viewX, y: GROUND },
      {
        id: 'scores',
        label: 'High scores',
        sprite: 's_button_highscore',
        x: 1000 + 125 - g.viewX,
        y: GROUND,
      },
    ];
  const b: GameButton[] = [];
  if (g.player.alive && g.guiVisible)
    b.push({ id: 'pause', label: 'Pause', sprite: 's_button_pause', x: 0, y: g.guiShift });
  return b;
}
function drawActor(b: Batch, e: Actor, g: Game, sprite = e.sprite) {
  if (!e.visible || !e.alive) return;
  if (e.kind === 'float') {
    b.text(e.value, (e.x | 0) - g.viewX, e.y - 25, 'digits', 'center', e.color, e.alpha);
    return;
  }
  if (!sprite) return;
  if (['hp', 'shield', 'bonus'].includes(e.kind)) b.sprite('s_powerup_glow', 0, e.x - g.viewX, e.y);
  b.sprite(sprite, e.frame, (e.x | 0) - g.viewX, e.y, e.sx, e.sy, e.angle, e.color, e.alpha);
}
function drawStageBack(b: Batch, g: Game, painted = true) {
  const layer = (rate: number) => ((g.viewX * rate - 8) | 0) - g.viewX;
  if (painted) {
    // every layer but the near bushes; the hero highlight goes between
    const back = stageBack(g.viewX, g.width, g.windmill);
    for (const d of back.slice(0, -1)) b.stage(d);
    for (let i = 0; i <= g.width; i += 25) b.sprite('s_hero_highlight', 0, i, 0);
    b.stage(back.at(-1)!);
  } else {
    for (let i = 0; i < g.width; i += 400) b.background('bg_sky', i);
    b.sprite('s_sun', 0, Math.floor(g.width / 2) + 169, 0);
    b.background('bg_thujas', layer(0.9));
    const windmill = 480 + layer(0.8);
    b.sprite('s_windmill', 0, windmill, GROUND);
    b.sprite('s_windmill_wheel', 0, windmill, GROUND - 170, -1, 1, g.windmill);
    b.background('bg_bigbushes', layer(0.7));
    b.sprite('s_barn', 0, 1000 + layer(0.6), GROUND);
    b.background('bg_trees', layer(0.5));
    for (let i = 0; i <= g.width; i += 25) b.sprite('s_hero_highlight', 0, i, 0);
    b.background('bg_smallbushes', layer(0.3));
  }
}
/**
 * `painted`: draw the painted Stage (STAGE.md). Without it the Original's background layers and
 * sprites are drawn, which the concept-art tools use to make their reference frames.
 */
export function drawWorld(b: Batch, g: Game, hideUI = false, painted = true) {
  b.begin();
  drawStageBack(b, g, painted);
  if (g.bonus > 0 && g.player.visible) {
    // Cosmetic noise must not consume the gameplay RNG stream.
    b.sprite(
      g.player.sprite,
      g.player.frame,
      g.player.x - g.viewX + Math.sin(g.tickCount * 13) * 5,
      g.player.y + Math.cos(g.tickCount * 7) * 5,
      g.player.sx,
      1,
      0,
      0xff0000,
      0.5,
    );
  }
  for (const e of [...g.actors].sort((a, b) => b.depth - a.depth || a.id - b.id))
    if (e.kind !== 'skull' && e.kind !== 'mud' && !(hideUI && e.kind === 'float')) drawActor(b, e, g);
  b.end();
}
export function drawGround(b: Batch, g: Game, painted = true) {
  b.begin();
  if (painted) b.stage(stageGround(g.viewX));
  else b.background('bg_ground', -8 - g.viewX);
  b.end();
}
// In-game HUD and prompts: score, lives, shield/bonus timers, the immortal
// glow, flashes, the logo and the tutorial. Staged stills (`hideUI`) omit them.
function drawHud(b: Batch, g: Game, half: number, tutorialVariant: TutorialVariant, promptOpen = false) {
  if (!g.shield) {
    b.sprite('s_hud_score', 0, 0, g.guiShift);
    b.sprite('s_hud_monsters', 0, g.width, g.guiShift);
    b.text(g.guiScore, 32, g.guiShift + 32, 'digits', 'left', g.bonus ? 0xbd1717 : 0xffffff);
    b.text(g.killed, g.width - 12, g.guiShift + 12, 'digits', 'right');
  } else b.sprite('s_glow_immortal', 0, 0, 0, g.width / 800);
  if (g.shield) {
    b.sprite('s_powerup_shield', 0, g.width - 135, HEIGHT - 30 - g.hudBonusPush);
    b.text(Math.ceil(g.shield / 30), g.width - 10, HEIGHT - 50 - g.hudBonusPush, 'digits', 'right');
  }
  if (g.bonus) {
    b.sprite('s_powerup_bonus_icon', 0, g.width - 135, HEIGHT + 30 - g.hudBonusPush);
    b.text(Math.ceil(g.bonus / 30), g.width - 10, HEIGHT - g.hudBonusPush, 'digits', 'right', 0xbd1717);
  }
  if (g.guiVisible && !g.shield)
    for (const e of g.actors)
      if (e.kind === 'skull' && e.sx > 0) b.sprite(e.sprite, 0, e.x, e.y, e.sx, e.sy, e.angle);
  if (g.bonusSign) b.sprite('s_bonus', 0, half, GROUND - 250, 1, 1, 0, 0xffffff, clamp(g.bonusSign, 0, 1));
  if (g.hudFlash) b.rect(0, 0, g.width, HEIGHT, 0xffffff, g.hudFlash);
  if (!promptOpen) {
    if (g.logoX < 2000) b.logo(g.logoX - g.viewX, 220);
    if (g.started && g.menuAlpha > 0) {
      b.sprite('s_button_play', 0, 1000 - 155 - g.viewX, GROUND, 1, 1, 0, 0xffffff, g.menuAlpha);
      b.sprite('s_button_highscore', 0, 1000 + 125 - g.viewX, GROUND, 1, 1, 0, 0xffffff, g.menuAlpha);
      b.sprite('s_button_tutorial', 0, 1000 - g.viewX, 70, 1, 1, 0, 0xffffff, g.menuAlpha);
    }
  }
  const t = g.tutorial;
  if (t && t.alpha > 0 && g.player.alive) {
    b.sprite('s_tutorial_fade', 0, 0, 0, g.width / 853, 1, 0, 0xffffff, t.alpha);
    const useKeyboard = tutorialVariant === 'keyboard' && !b.original;
    const promptAlpha = Math.min(0.95, t.alpha);
    if (!t.type) {
      if (useKeyboard) {
        b.sprite('s_text_move_keys', 0, half, 85, 1, 1, 0, 0xffffff, t.alpha);
        const phase = Math.sin((t.pulse * Math.PI) / 180);
        const leftDown = phase < -0.25;
        const rightDown = phase > 0.25;
        b.sprite('s_key_left', leftDown ? 1 : 0, half - 49, 182 + (leftDown ? 5 : 0), 1, 1, 0, 0xffffff, promptAlpha);
        b.sprite(
          's_key_right',
          rightDown ? 1 : 0,
          half + 49,
          182 + (rightDown ? 5 : 0),
          1,
          1,
          0,
          0xffffff,
          promptAlpha,
        );
      } else {
        b.sprite('s_text_swipe', 0, half, 85, 1, 1, 0, 0xffffff, t.alpha);
        b.sprite(
          Math.sin((t.pulse * Math.PI) / 180) < 0 ? 's_hand_swipe_left' : 's_hand_swipe_right',
          0,
          150 - Math.cos((t.pulse * Math.PI) / 180) * 15,
          305,
          1,
          1,
          0,
          0xffffff,
          Math.min(0.9, t.alpha),
        );
      }
    } else if (t.type) {
      const kick = t.type === 'bean' || t.type === 'oct';
      if (useKeyboard) {
        b.sprite(kick ? 's_text_kick_key' : 's_text_punch_key', 0, half, 85, 1, 1, 0, 0xffffff, t.alpha);
        const pressed = Math.sin((t.pulse * Math.PI) / 180) >= 0;
        b.sprite(
          kick ? 's_key_d' : 's_key_s',
          pressed ? 1 : 0,
          half,
          182 + (pressed ? 5 : 0),
          1,
          1,
          0,
          0xffffff,
          promptAlpha,
        );
      } else {
        b.sprite(kick ? 's_text_kick' : 's_text_punch', 0, half, 85, 1, 1, 0, 0xffffff, t.alpha);
        b.sprite('s_tutorial_line', 0, half, 310, 1, 1, 0, 0xffffff, t.alpha);
        b.sprite('s_hand_tap', 0, g.width - 200, kick ? 345 : 245, 1, 1, 0, 0xffffff, Math.min(0.9, t.alpha));
      }
    }
  }
}
/** hideUI: leave out the in-game HUD and pause button (used by `bun run game:shot` for staged stills). */
export function drawUI(
  b: Batch,
  g: Game,
  hideUI = false,
  skipMud = false,
  tutorialVariant: TutorialVariant = 'touch',
  promptOpen = false,
) {
  b.begin();
  const half = Math.floor(g.width / 2);
  if (!skipMud) for (const e of g.actors) if (e.kind === 'mud') drawActor(b, e, g);
  if (!hideUI) drawHud(b, g, half, tutorialVariant, promptOpen);
  if (g.paused) {
    b.sprite('s_pause_fade', 0, 0, 0, g.width / 853, 1, 0, 0xffffff, g.pauseOpaque);
    if (!promptOpen) b.sprite('s_text_paused', 0, half, 110);
  }
  if (g.mode === 'scores') {
    const value = g.score || g.board.entries[0]!.score;
    if (b.original || !ui.sprites.s_scoreboard_panel) {
      b.rect(16, 32, half - 24, GROUND - 64, 0, 0.9);
      b.rect(half + 8, 32, half - 24, GROUND - 64, 0, 0.9);
      let highlighted = false;
      g.board.entries.forEach((entry, i) => {
        const right = i >= 5,
          x = right ? half + 16 : 24,
          y = 56 + (i % 5) * 60;
        // the entry this run put on the board (its score can be below g.score: kills after death)
        const highlight = !highlighted && g.started && entry === g.board.latest && entry.score > 0;
        if (highlight) highlighted = true;
        const color = highlight ? 0xffd200 : 0xffffff;
        // Clip long names within their original column, leaving scores readable.
        const scoreWidth = b.text(
          entry.score,
          right ? g.width - 32 : half - 24,
          y,
          'font_highscore',
          'right',
          color,
        );
        b.text(
          `${i < 9 ? ' ' : ''}${i + 1}. ${entry.name}`,
          x,
          y,
          'font_highscore',
          'left',
          color,
          1,
          half - 64 - scoreWidth - 16,
        );
      });
      const width = String(value)
        .split('')
        .reduce((n, c) => n + (assets.fonts.font_bigscore!.glyphs[c]?.shift || 0), 0);
      b.roundRect(half - width / 2 - 8, 390, width + 16, assets.fonts.font_bigscore!.height, 10, 0, 0.4);
      b.text(value, half, 390, 'font_bigscore', 'center', 0xffd200);
      b.sprite('s_text_sharescore', 0, half, 450);
    } else {
      // Native painted-wood arcade scoreboard: chestnut frame with crimson "SCOREBOARD" crest
      // and two 5-slat charcoal-wood panels, plus a matching wooden plaque for the big score.
      const panelCy = 192;
      const panelTop = panelCy - 118.8;
      const rowH = 271.1 / 5;
      b.sprite('s_scoreboard_panel', 0, half, panelCy);

      let highlighted = false;
      g.board.entries.forEach((entry, i) => {
        const right = i >= 5;
        const row = i % 5;
        const colLeft = right ? half + 14 : half - 380;
        const colRight = right ? half + 385 : half - 13;
        const colW = colRight - colLeft;
        const rowTop = panelTop + row * rowH;
        const textY = Math.round(rowTop + rowH / 2 - 15.5);
        // the entry this run put on the board (its score can be below g.score: kills after death)
        const highlight = !highlighted && g.started && entry === g.board.latest && entry.score > 0;
        if (highlight) highlighted = true;
        if (highlight) {
          b.roundRect(colLeft + 4, rowTop + 5, colW - 8, rowH - 10, 8, 0xb82e1c, 0.48);
          b.roundRect(colLeft + 7, rowTop + 9, 5, rowH - 18, 2.5, 0xffd200, 0.95);
        }
        const color = highlight ? 0xffd200 : 0xffffff;
        const padX = 18;
        const scoreWidth = b.text(entry.score, colRight - padX, textY, 'font_highscore', 'right', color);
        b.text(
          `${i < 9 ? ' ' : ''}${i + 1}. ${entry.name}`,
          colLeft + padX,
          textY,
          'font_highscore',
          'left',
          color,
          1,
          colW - padX * 2 - scoreWidth - 16,
        );
      });

      const badgeCy = 408;
      b.sprite('s_scoreboard_badge', 0, half, badgeCy);
      b.text(value, half, badgeCy - 20, 'font_bigscore', 'center', 0xffd200);
      b.sprite('s_text_sharescore', 0, half, 456);
    }
  }
  if (!promptOpen)
    for (const button of buttons(g))
      if (!hideUI || button.id !== 'pause')
        b.sprite(
          button.sprite,
          button.frame || 0,
          button.x,
          button.y,
          button.scale || 1,
          button.scale || 1,
          0,
          0xffffff,
          button.id === 'pause' ? g.pauseAlpha : button.id === 'continue' ? g.pauseOpaque + 0.3 : 1,
        );
  b.end();
}

const screenVertex = `varying vec2 at; void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function screenMaterial(fragment: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader: screenVertex,
    fragmentShader: fragment,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}
type WorldStep =
  | { kind: 'batch'; start: number; count: number }
  | { kind: 'cast'; draw: CastDraw }
  | { kind: 'smoke'; start: number; count: number };

export class GameRenderer {
  /** Draw the game without its HUD (render-only; used by `bun run game:shot` for staged stills). */
  hideUI = false;
  /** While an in-game prompt is open, omit pause/menu overlays underneath so they never collide. */
  promptOpen = false;
  /**
   * Draw the Cast as the Original's sprites, not as 3D models. `bun run game:shot` sets it to make
   * the 2D picture of a frame, which the 3D picture's outline, size and place are checked against.
   */
  sprites = false;
  /** Which tutorial prompt style to draw ('keyboard' on fine-pointer/keyboard devices, 'touch' on touch devices). */
  tutorialVariant: TutorialVariant = 'touch';
  /** Resolves when everything the renderer draws with is loaded; a frame drawn before may lack models. */
  ready: Promise<void> = Promise.resolve();
  batchScene = new THREE.Scene();
  groundScene = new THREE.Scene();
  screen = new THREE.Scene();
  camera = new THREE.OrthographicCamera(0, VIEW_WIDTH, 0, HEIGHT, 0.1, 100);
  worldTarget = new THREE.WebGLRenderTarget(VIEW_WIDTH, HEIGHT, { depthBuffer: false });
  worldBatch: Batch;
  groundBatch: Batch;
  uiBatch: Batch;
  screenGeometry = new THREE.PlaneGeometry(2, 2);
  displayMaterial: THREE.ShaderMaterial;
  private cast: CastLibrary | null = null;
  private castRenderer = new CastRenderer();
  private plankTracker = new PlankVariantTracker();
  private shadowRenderer: ShadowRenderer;
  private mudRenderer: MudSplashRenderer;
  private smokeRenderer = new SmokeRenderer();
  private drawSize = new THREE.Vector2();
  private disposed = false;
  constructor(textures: THREE.Texture[], cast?: Promise<CastLibrary>) {
    this.camera.position.z = 10;
    const groundTexture = textures[assets.pages.length + stageNames.indexOf('ground')];
    this.shadowRenderer = new ShadowRenderer(groundTexture);
    this.mudRenderer = new MudSplashRenderer(groundTexture);
    this.worldBatch = new Batch(textures);
    this.groundBatch = new Batch(textures);
    this.uiBatch = new Batch(textures);
    this.uiBatch.useUI = true;
    this.batchScene.add(this.worldBatch.mesh);
    this.groundScene.add(this.groundBatch.mesh);
    this.displayMaterial = screenMaterial(
      `
      uniform sampler2D image;uniform float rate;varying vec2 at;
      void main(){vec4 tex=texture2D(image,at);float gray=dot(tex.rgb,vec3(.21,.71,.07));gl_FragColor=vec4(mix(tex.rgb,vec3(gray),rate),tex.a);}
    `,
      { image: { value: this.worldTarget.texture }, rate: { value: 0 } },
    );
    const display = new THREE.Mesh(this.screenGeometry, this.displayMaterial);
    display.frustumCulled = false;
    display.renderOrder = -10;
    this.uiBatch.mesh.renderOrder = 0;
    this.screen.add(display, this.uiBatch.mesh);
    if (cast) {
      this.ready = cast.then((library) => {
        if (!this.disposed) this.cast = library;
      });
      // Without the models the game plays on with the sprites. `ready` still rejects for game:shot.
      this.ready.catch(() => {});
    }
  }
  private planWorld(g: Game, library: CastLibrary): WorldStep[] {
    const b = this.worldBatch;
    b.begin();
    this.smokeRenderer.begin();
    const steps: WorldStep[] = [];
    let segStart = 0;
    const flush = () => {
      if (b.count > segStart) {
        steps.push({ kind: 'batch', start: segStart, count: b.count - segStart });
        segStart = b.count;
      }
    };
    const flushSmoke = () => {
      const range = this.smokeRenderer.flushSegment();
      if (range) steps.push({ kind: 'smoke', start: range.start, count: range.count });
    };
    drawStageBack(b, g, true);
    if (g.bonus > 0 && g.player.visible) {
      const gx = g.player.x - g.viewX + Math.sin(g.tickCount * 13) * 5;
      const gy = g.player.y + Math.cos(g.tickCount * 7) * 5;
      if (library.bySprite.has(g.player.sprite)) {
        flush();
        steps.push({
          kind: 'cast',
          draw: {
            actor: null,
            loopSource: g.player,
            sprite: g.player.sprite,
            frame: g.player.frame,
            x: gx,
            y: gy,
            sx: g.player.sx,
            sy: 1,
            angle: 0,
            color: 0xff0000,
            alpha: 0.5,
            ghost: true,
          },
        });
      } else {
        b.sprite(g.player.sprite, g.player.frame, gx, gy, g.player.sx, 1, 0, 0xff0000, 0.5);
      }
    }
    for (const e of [...g.actors].sort((a, b) => b.depth - a.depth || a.id - b.id)) {
      if (
        e.kind === 'skull' ||
        e.kind === 'mud' ||
        isMudSprite(e.sprite) ||
        (this.hideUI && e.kind === 'float')
      )
        continue;
      if (!e.visible || !e.alive) continue;
      if (e.kind !== 'float' && e.sprite && library.bySprite.has(e.sprite)) {
        flushSmoke();
        if (['hp', 'shield', 'bonus'].includes(e.kind)) b.sprite('s_powerup_glow', 0, e.x - g.viewX, e.y);
        flush();
        if (e.alpha > 0 && e.sx !== 0 && e.sy !== 0) {
          steps.push({
            kind: 'cast',
            draw: {
              actor: e,
              loopSource: e,
              sprite: e.sprite,
              frame: e.frame,
              x: (e.x | 0) - g.viewX,
              y: e.y,
              sx: e.sx,
              sy: e.sy,
              angle: e.angle,
              color: e.color,
              alpha: e.alpha,
              tick: g.tickCount,
              beanFlight: e.sprite === 's_bean_die' ? beanDeathFlightOf(e) : undefined,
            },
          });
        }
      } else if (e.kind !== 'float' && e.sprite && isSmokeSprite(e.sprite)) {
        flush();
        this.smokeRenderer.addActor(e, g.viewX);
      } else {
        flushSmoke();
        drawActor(b, e, g, this.plankTracker.spriteFor(e));
      }
    }
    flush();
    flushSmoke();
    b.end();
    this.smokeRenderer.end();
    return steps;
  }
  /** Observe the current game state so plank debris matches its broken crate's wood variant. */
  observe(g: Game) {
    this.plankTracker.observe(g);
  }
  render(gl: THREE.WebGLRenderer, g: Game) {
    this.plankTracker.observe(g);
    this.camera.right = g.width;
    this.camera.updateProjectionMatrix();
    gl.getDrawingBufferSize(this.drawSize);
    if (this.worldTarget.width !== this.drawSize.x || this.worldTarget.height !== this.drawSize.y) {
      this.worldTarget.setSize(this.drawSize.x, this.drawSize.y);
    }
    const use3D = !this.sprites && !!this.cast;
    this.worldBatch.original = this.sprites;
    this.uiBatch.original = this.sprites;
    drawGround(this.groundBatch, g);
    drawUI(this.uiBatch, g, this.hideUI, use3D, this.tutorialVariant, this.promptOpen);
    this.displayMaterial.uniforms.rate!.value = g.grayscale;

    const prevAutoClear = gl.autoClear;
    const prevClipping = gl.localClippingEnabled;
    gl.autoClear = false;

    if (!use3D) {
      drawWorld(this.worldBatch, g, this.hideUI);
      gl.setRenderTarget(this.worldTarget);
      gl.setClearColor(0x000000, 1);
      gl.clear(true, true, false);
      gl.render(this.batchScene, this.camera);
      // the ground goes over the Cast: its grass stands in front of their feet
      gl.render(this.groundScene, this.camera);
    } else {
      gl.localClippingEnabled = true;
      const steps = this.planWorld(g, this.cast!);
      gl.setRenderTarget(this.worldTarget);
      gl.setClearColor(0x000000, 1);
      gl.clear(true, true, false);
      this.castRenderer.beginFrame();
      for (const step of steps) {
        if (step.kind === 'batch') {
          this.worldBatch.geometry.setDrawRange(step.start, step.count);
          gl.setRenderTarget(this.worldTarget);
          gl.render(this.batchScene, this.camera);
        } else if (step.kind === 'smoke') {
          gl.setRenderTarget(this.worldTarget);
          this.smokeRenderer.renderRange(gl, this.camera, step.start, step.count);
        } else {
          this.castRenderer.renderActor(gl, this.cast!, step.draw, g.width, this.worldTarget);
        }
      }
      this.castRenderer.endFrame();
      // the ground goes over the Cast: its grass stands in front of their feet
      gl.setRenderTarget(this.worldTarget);
      gl.render(this.groundScene, this.camera);
      this.shadowRenderer.render(gl, g, this.cast!, this.camera, (e) => beanDeathFlightOf(e));
      this.mudRenderer.render(gl, g, this.camera, this.worldTarget);
    }

    gl.setRenderTarget(null);
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, false);
    gl.render(this.screen, this.camera);

    gl.autoClear = prevAutoClear;
    gl.localClippingEnabled = prevClipping;
  }
  dispose() {
    this.disposed = true;
    this.castRenderer.dispose();
    this.shadowRenderer.dispose();
    this.mudRenderer.dispose();
    this.smokeRenderer.dispose();
    this.worldBatch.dispose();
    this.groundBatch.dispose();
    this.uiBatch.dispose();
    this.worldTarget.dispose();
    this.screenGeometry.dispose();
    this.displayMaterial.dispose();
  }
}
