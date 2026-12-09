// Headless browser capture harness for Deliverable A (triptych layers: sprite, rig, 3D model).
// Uses the game's own CastRenderer + loadCastLibrary (src/game/cast.ts, src/game/cast-load.ts)
// and the rig review page's own drawSprite + drawRig (src/rig/draw.ts) so all three layers
// share one exact game-pixel coordinate system (zoom, ox, oy) per animation.
import * as THREE from 'three';
import { assets, assetUrl } from '../../../src/game/assets';
import { CastRenderer, type CastLibrary } from '../../../src/game/cast';
import { loadCastLibrary } from '../../../src/game/cast-load';
import { poseOf, REST_FACE, type FacePose } from '../../../src/game/face';
import { characters } from '../../../src/rig/characters';
import { rigOf } from '../../../src/rig/character';
import { drawRig, drawSprite, type View } from '../../../src/rig/draw';
import { poseOnLoop } from '../../../src/rig/rigs';

const SIZE = 900;

const canvas2d = document.getElementById('canvas2d') as HTMLCanvasElement;
const ctx2d = canvas2d.getContext('2d', { willReadFrequently: true })!;
const canvas3d = document.getElementById('canvas3d') as HTMLCanvasElement;

const gl = new THREE.WebGLRenderer({
  canvas: canvas3d,
  antialias: false,
  alpha: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: true,
});
gl.setPixelRatio(1);
gl.setSize(SIZE, SIZE, false);
gl.localClippingEnabled = true;

const supportsHalfFloat =
  gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');

// Half-float target receives CastRenderer's NeutralToneMapping + sRGB premultiplied output with
// zero 8-bit quantization loss before un-premultiplication.
const worldTarget = new THREE.WebGLRenderTarget(SIZE, SIZE, {
  type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
  format: THREE.RGBAFormat,
  depthBuffer: false,
  stencilBuffer: false,
  minFilter: THREE.NearestFilter,
  magFilter: THREE.NearestFilter,
  generateMipmaps: false,
});

// Straight-alpha 8-bit readback target (un-premultiplied in float inside the shader).
const outTarget = new THREE.WebGLRenderTarget(SIZE, SIZE, {
  type: THREE.UnsignedByteType,
  format: THREE.RGBAFormat,
  depthBuffer: false,
  stencilBuffer: false,
  minFilter: THREE.NearestFilter,
  magFilter: THREE.NearestFilter,
  generateMipmaps: false,
});

const unpremulScene = new THREE.Scene();
const unpremulCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const unpremulMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: worldTarget.texture } },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D map;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(map, vUv);
      if (c.a <= 0.0005) { gl_FragColor = vec4(0.0); return; }
      gl_FragColor = vec4(clamp(c.rgb / c.a, 0.0, 1.0), clamp(c.a, 0.0, 1.0));
    }
  `,
  blending: THREE.NoBlending,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
});
const unpremulQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), unpremulMat);
unpremulQuad.frustumCulled = false;
unpremulScene.add(unpremulQuad);

const cast = new CastRenderer();
const pixelBuf = new Uint8Array(SIZE * SIZE * 4);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function faceFor(sprite: string, frame: number): FacePose | undefined {
  if (sprite === 's_stickman_kick') {
    return frame >= 4 && frame <= 6 ? poseOf('strain') : poseOf('angry');
  }
  if (sprite === 's_stickman_punch') {
    return poseOf('angry');
  }
  if (sprite === 's_stickman_run') {
    return REST_FACE;
  }
  return undefined;
}

function pngFromStraightRgba(rgba: Uint8Array, flipY: boolean): string {
  // Put straight-alpha RGBA onto a fresh ImageData? Note: 2D canvas putImageData premultiplies
  // internally when exported to PNG, which can lose precision on low-alpha pixels. Instead we
  // return base64 raw RGBA? No, raw 900x900x4 is 3.2MB; base64 PNG is ~60KB! Let's check:
  // Actually, transferring base64 RGBA over local loopback CDP takes ~5ms, and Bun's pngjs writes
  // bit-exact straight-alpha PNG with zero canvas premul roundtrip!
  let binary = '';
  const chunk = 0x8000;
  if (!flipY) {
    for (let i = 0; i < rgba.length; i += chunk) {
      binary += String.fromCharCode(...rgba.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  const flipped = new Uint8Array(rgba.length);
  const rowBytes = SIZE * 4;
  for (let y = 0; y < SIZE; y++) {
    const srcOff = (SIZE - 1 - y) * rowBytes;
    const dstOff = y * rowBytes;
    flipped.set(rgba.subarray(srcOff, srcOff + rowBytes), dstOff);
  }
  for (let i = 0; i < flipped.length; i += chunk) {
    binary += String.fromCharCode(...flipped.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function alphaBounds(rgba: Uint8Array, flipY: boolean) {
  let minX = SIZE,
    maxX = -1,
    minY = SIZE,
    maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    const srcY = flipY ? SIZE - 1 - y : y;
    for (let x = 0; x < SIZE; x++) {
      if (rgba[(srcY * SIZE + x) * 4 + 3]! > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

interface Framing {
  zoom: number;
  ox: number;
  oy: number;
}

declare global {
  interface Window {
    triptychCapture?: {
      glRenderer: string;
      renderModel(spriteName: string, frame: number, framing: Framing): {
        rgbaBase64: string;
        bounds: { minX: number; maxX: number; minY: number; maxY: number };
      };
      measureModelBounds(spriteName: string, framing: Framing): {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
      };
      renderSprite(spriteName: string, frame: number, framing: Framing): {
        pngDataUrl: string;
        bounds: { minX: number; maxX: number; minY: number; maxY: number };
      };
      renderRig(spriteName: string, frame: number, framing: Framing): {
        pngDataUrl: string;
        bounds: { minX: number; maxX: number; minY: number; maxY: number };
      };
    };
  }
}

async function init() {
  const [library, pages]: [CastLibrary, HTMLImageElement[]] = await Promise.all([
    loadCastLibrary(),
    Promise.all(assets.pages.map((p) => loadImage(assetUrl(p)))),
  ]);

  const debugInfo = gl.getContext().getExtension('WEBGL_debug_renderer_info');
  const glRenderer = debugInfo
    ? String(gl.getContext().getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
    : String(gl.getContext().getParameter(gl.getContext().RENDERER));

  function drawModelToOut(spriteName: string, frame: number, framing: Framing) {
    const logicalSize = SIZE / framing.zoom;
    const cam = (cast as unknown as { camera: THREE.OrthographicCamera }).camera;
    cam.left = 0;
    cam.right = logicalSize;
    cam.top = 0;
    cam.bottom = -logicalSize;
    cam.updateProjectionMatrix();

    // Clear worldTarget to transparent black
    gl.setRenderTarget(worldTarget);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, false, false);

    // Render using the game's exact CastRenderer (stage-painted lighting, no tree shade).
    cast.beginFrame(null);
    cast.renderActor(
      gl,
      library,
      {
        actor: null,
        loopSource: null,
        sprite: spriteName,
        frame,
        x: framing.ox / framing.zoom,
        y: framing.oy / framing.zoom,
        sx: 1,
        sy: 1,
        angle: 0,
        color: spriteName.startsWith('s_stickman') ? 0 : 0xffffff,
        alpha: 1,
        face: faceFor(spriteName, frame),
      },
      logicalSize,
      worldTarget,
    );
    cast.endFrame();

    // Un-premultiply into straight-alpha 8-bit outTarget.
    gl.setRenderTarget(outTarget);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, false, false);
    gl.render(unpremulScene, unpremulCam);
    gl.readRenderTargetPixels(outTarget, 0, 0, SIZE, SIZE, pixelBuf);
    gl.setRenderTarget(null);
  }

  window.triptychCapture = {
    glRenderer,

    measureModelBounds(spriteName: string, framing: Framing) {
      const sprite = assets.sprites[spriteName]!;
      let minX = SIZE,
        maxX = -1,
        minY = SIZE,
        maxY = -1;
      for (let f = 0; f < sprite.frames.length; f++) {
        drawModelToOut(spriteName, f, framing);
        const b = alphaBounds(pixelBuf, true);
        if (b.maxX >= 0) {
          minX = Math.min(minX, b.minX);
          maxX = Math.max(maxX, b.maxX);
          minY = Math.min(minY, b.minY);
          maxY = Math.max(maxY, b.maxY);
        }
      }
      return { minX, maxX, minY, maxY };
    },

    renderModel(spriteName: string, frame: number, framing: Framing) {
      drawModelToOut(spriteName, frame, framing);
      return {
        rgbaBase64: pngFromStraightRgba(pixelBuf, true),
        bounds: alphaBounds(pixelBuf, true),
      };
    },

    renderSprite(spriteName: string, frame: number, framing: Framing) {
      const sprite = assets.sprites[spriteName]!;
      const view: View = { zoom: framing.zoom, ox: framing.ox, oy: framing.oy, mirror: false };
      ctx2d.clearRect(0, 0, SIZE, SIZE);
      drawSprite(ctx2d, pages, sprite, frame, view, 1);
      if (spriteName.startsWith('s_stickman')) {
        // The stickman's atlas sprite is white and tinted black by the game.
        ctx2d.save();
        ctx2d.globalCompositeOperation = 'source-in';
        ctx2d.fillStyle = '#000000';
        ctx2d.fillRect(0, 0, SIZE, SIZE);
        ctx2d.restore();
      }
      const img = ctx2d.getImageData(0, 0, SIZE, SIZE);
      return {
        pngDataUrl: canvas2d.toDataURL('image/png'),
        bounds: alphaBounds(new Uint8Array(img.data.buffer), false),
      };
    },

    renderRig(spriteName: string, frame: number, framing: Framing) {
      const sprite = assets.sprites[spriteName]!;
      const ch = characters.find((c) => spriteName in c.rig.animations)!;
      const def = rigOf(ch, spriteName)!;
      const pose = poseOnLoop(ch.rig, spriteName, frame, 0)!;
      const meta = ch.rig.frameMeta?.[spriteName]?.[frame];
      const view: View = { zoom: framing.zoom, ox: framing.ox, oy: framing.oy, mirror: false };
      ctx2d.clearRect(0, 0, SIZE, SIZE);
      drawRig(ctx2d, def, pose, sprite, view, { meta });
      const img = ctx2d.getImageData(0, 0, SIZE, SIZE);
      return {
        pngDataUrl: canvas2d.toDataURL('image/png'),
        bounds: alphaBounds(new Uint8Array(img.data.buffer), false),
      };
    },
  };
}

init().catch((err) => {
  console.error('triptychCapture init failed:', err);
});
