// WebGL path of the inline Stage preview. Reuse the game's two batches, shadow
// transforms, surface shader and lens passes. No Cast, UI, atlas or live game needed.
import * as THREE from 'three';
import { assets, HEIGHT, VIEW_WIDTH } from '../game/assets';
import { Batch, art, normalPages, overlays, ui } from '../game/render';
import type { Daylight } from '../game/daylight';
import { LightRenderer } from '../game/light-render';
import { BONUS_GLOW, SHIELD_GLOW, TREE_SHADE, treeShade, type GlowLight } from '../game/light';
import { stageBack, stageGround, stageNames } from '../game/stage';

export function stageLight(canvas: HTMLCanvasElement, images: Record<string, HTMLImageElement>) {
  const width = VIEW_WIDTH;
  const gl = new THREE.WebGLRenderer({ canvas });
  gl.setSize(width * 2, HEIGHT * 2, false);
  gl.autoClear = false;
  const camera = new THREE.OrthographicCamera(0, width, 0, HEIGHT, 0.1, 100);
  camera.position.z = 10;
  const texture = (name: string) => {
    const t = new THREE.Texture(images[name]);
    if (name === 'normals') {
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
    }
    t.needsUpdate = true;
    return t;
  };
  const blank = new THREE.Texture();
  const skip = (n: number) => Array<THREE.Texture>(n).fill(blank);
  const pictures = [
    ...skip(assets.pages.length),
    ...stageNames.map(texture),
    ...skip(1 + art.pages.length + ui.pages.length + overlays.pages.length),
    texture('flat'),
    texture('normals'),
    ...skip(normalPages.length - 1),
  ];
  const back = new Batch(pictures),
    ground = new Batch(pictures);
  const flare = new LightRenderer(new Batch(pictures));
  const background = new THREE.Scene().add(back.mesh);
  const foreground = new THREE.Scene().add(ground.mesh);
  const debug = new THREE.Uniform(false);
  for (const b of [back, ground]) {
    b.lit = true;
    const materials = b.mesh.material as THREE.ShaderMaterial[];
    const shader = materials.find((m) => m.uniforms.normalMap)!;
    // Show the actual post-rotation direction. Keep this inspection mode out of
    // the shipped shader and fail loudly if either insertion point changes.
    if (
      !shader.fragmentShader.includes('gl_FragColor=paint;') ||
      !shader.fragmentShader.includes('vec2 delta=')
    )
      throw Error('Update the Stage normal preview for the new surface shader.');
    shader.uniforms.showNormals = debug;
    shader.fragmentShader =
      'uniform bool showNormals;\n' +
      shader.fragmentShader
        .replace('gl_FragColor=paint;', 'gl_FragColor=showNormals?vec4(.12,.13,.2,1.):paint;')
        .replace('vec2 delta=', 'if(showNormals){gl_FragColor=vec4(.5+.5*n,paint.a);return;} vec2 delta=');
  }
  return (
    viewX: number,
    windmill: number,
    mode: string,
    light: string,
    x: number,
    y: number,
    sky: Daylight,
  ) => {
    debug.value = mode === 'normals';
    const color: GlowLight['color'] = light === 'shield' ? [...SHIELD_GLOW] : [...BONUS_GLOW];
    const lights = light === 'off' ? [] : [{ x, y, color, radius: 116 }];
    for (const b of [back, ground]) {
      // Bypass the title shader shortcut when inspecting surface normals.
      b.setLights(width, viewX, lights, debug.value ? { ...sky, menu: 0 } : sky);
      b.begin();
    }
    for (const d of stageBack(viewX, width, windmill, sky)) (d.name === 'bushes' ? ground : back).stage(d);
    ground.stage({ ...stageGround(viewX), shadow: treeShade(viewX, width, 0, sky) }, TREE_SHADE);
    back.end();
    ground.end();
    gl.setRenderTarget(null);
    gl.clear();
    gl.render(background, camera);
    if (!debug.value) flare.render(gl, { viewX, width, windmill }, camera, null, sky);
    gl.render(foreground, camera);
  };
}
