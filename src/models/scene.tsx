// The 3D side of the model preview: the lighting every model is judged under,
// the camera, and the stage that holds models and their reference drawings.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  disposeTree,
  frameRect,
  groundGrid,
  maskRect,
  pixelGrid,
  skeletonLines,
  spriteCard,
  type OverlayMode,
} from './helpers';
import { spriteSpace } from './kit';
import { measureSilhouette, type SilhouetteReport } from './silhouette';
import type { Model } from './types';

/**
 * The look of the concept art: a warm sun key from the upper left of the game
 * view, a cool sky fill, a rim light from behind so black shapes separate from
 * the background, and soft reflections for the glossy materials.
 */
/**
 * What the glossy materials reflect: a pale sky over warm ground, one large
 * soft panel where the sun is and a cool strip behind. One broad highlight on
 * a round shape, as in the concept renders, in place of a room full of windows.
 */
function studioEnvironment() {
  const scene = new THREE.Scene();
  const sky = new THREE.SphereGeometry(40, 32, 16);
  const colors: number[] = [];
  const top = new THREE.Color(0.5, 0.7, 1.0),
    horizon = new THREE.Color(0.95, 0.97, 1.0),
    ground = new THREE.Color(0.62, 0.55, 0.45),
    c = new THREE.Color();
  const y = sky.attributes.position!;
  for (let i = 0; i < y.count; i++) {
    const h = y.getY(i) / 40;
    if (h >= 0) c.lerpColors(horizon, top, Math.pow(h, 0.6));
    else c.lerpColors(horizon, ground, Math.pow(-h, 0.4));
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
  // The same directions as the key and rim lights below.
  panel(26, 22, [-13, 21, 17], new THREE.Color(1, 0.95, 0.86).multiplyScalar(5));
  panel(10, 26, [17, 10, -21], new THREE.Color(0.86, 0.93, 1).multiplyScalar(3.2));
  return scene;
}

/**
 * The look of the concept art: a warm sun key from the upper left of the game
 * view, a cool sky fill, a rim light from behind so black shapes separate from
 * the background, and soft reflections for the glossy materials.
 */
export function Studio({ shadows = true }: { shadows?: boolean }) {
  const gl = useThree((s) => s.gl),
    scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const source = studioEnvironment();
    const env = pmrem.fromScene(source, 0.05).texture;
    disposeTree(source);
    scene.environment = env;
    scene.environmentIntensity = 0.7;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return (
    <>
      <hemisphereLight args={[0xd6ebff, 0xf3e3c6, 0.7]} />
      <directionalLight
        position={[-260, 430, 340]}
        intensity={2.4}
        color={0xfff0d8}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-320}
        shadow-camera-right={320}
        shadow-camera-top={320}
        shadow-camera-bottom={-320}
        shadow-camera-near={10}
        shadow-camera-far={1400}
        shadow-bias={-0.0004}
        shadow-normalBias={0.6}
        shadow-radius={5}
      />
      <directionalLight position={[320, 240, -400]} intensity={1.7} color={0xdcecff} />
    </>
  );
}

export interface ViewSpec {
  /** Degrees around the model: 0 is the game camera, 90 looks at its face, 180 is the far side. */
  az: number;
  /** Degrees above the horizon. */
  el: number;
  ortho: boolean;
}

export const VIEWS = {
  game: { label: 'Game view', az: 0, el: 0 },
  front: { label: 'Front', az: 90, el: 0 },
  quarter: { label: '¾', az: 38, el: 14 },
  back: { label: 'Back', az: -90, el: 0 },
  far: { label: 'Far side', az: 180, el: 0 },
  top: { label: 'Top', az: 0, el: 89 },
} as const;
export type ViewName = keyof typeof VIEWS;

const FOV = 26;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const ORTHO_DISTANCE = 3000;
const rad = THREE.MathUtils.degToRad;

function direction(az: number, el: number) {
  const a = rad(az),
    e = rad(el);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

/** Where the camera is, independent of projection: view direction, look-at point, and scale. */
interface Pose {
  dir: THREE.Vector3;
  target: THREE.Vector3;
  /** Screen pixels per model unit at the look-at point. */
  ppu: number;
}

interface CameraRigProps {
  spec: ViewSpec;
  /** What to frame. */
  box: THREE.Box3;
  /** Change it to move the camera back to `spec` and reframe. */
  fitKey: string | number;
  margin?: number;
  /** Exact framing instead of a fit: look at `center` at `ppu` screen px per unit. */
  exact?: { center: THREE.Vector3; ppu: number };
  interactive?: boolean;
  turntable?: boolean;
  /** Where to keep the camera across page reloads (sessionStorage key). */
  storageKey?: string;
  /** Receives a readout of the current view. */
  readout?: RefObject<HTMLElement | null>;
}

export function CameraRig({
  spec,
  box,
  fitKey,
  margin = 1.22,
  exact,
  interactive = false,
  turntable = false,
  storageKey,
  readout,
}: CameraRigProps) {
  const gl = useThree((s) => s.gl),
    set = useThree((s) => s.set),
    size = useThree((s) => s.size);
  const rig = useMemo(() => {
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 9000),
      persp = new THREE.PerspectiveCamera(FOV, 1, 5, 9000);
    // The rig owns both projections; R3F must not resize them.
    for (const c of [ortho, persp]) (c as THREE.Camera & { manual?: boolean }).manual = true;
    return {
      ortho,
      persp,
      target: new THREE.Vector3(),
      touched: false,
      controls: null as OrbitControls | null,
    };
  }, []);
  const active = spec.ortho ? rig.ortho : rig.persp;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const read = (camera: THREE.Camera): Pose => {
    const offset = camera.position.clone().sub(rig.target);
    const dist = offset.length() || 1;
    const ppu =
      camera === rig.ortho ? rig.ortho.zoom : sizeRef.current.height / Math.max(1e-6, 2 * dist * TAN);
    return { dir: offset.divideScalar(dist), target: rig.target.clone(), ppu };
  };
  const apply = (camera: THREE.Camera, pose: Pose) => {
    const { width, height } = sizeRef.current;
    rig.target.copy(pose.target);
    if (camera === rig.ortho) {
      rig.ortho.left = -width / 2;
      rig.ortho.right = width / 2;
      rig.ortho.top = height / 2;
      rig.ortho.bottom = -height / 2;
      rig.ortho.zoom = pose.ppu;
      rig.ortho.position.copy(pose.target).addScaledVector(pose.dir, ORTHO_DISTANCE);
    } else {
      rig.persp.aspect = width / Math.max(1, height);
      rig.persp.position.copy(pose.target).addScaledVector(pose.dir, height / (2 * TAN * pose.ppu));
    }
    camera.lookAt(pose.target);
    (camera as THREE.OrthographicCamera).updateProjectionMatrix();
    rig.controls?.target.copy(pose.target);
    rig.controls?.update();
  };
  const fitted = (): Pose => {
    const dir = direction(spec.az, spec.el);
    if (exact) return { dir, target: exact.center.clone(), ppu: exact.ppu };
    const target = box.getCenter(new THREE.Vector3());
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(),
      up = dir.clone().cross(right);
    let ex = 0,
      ey = 0;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .sub(target);
      ex = Math.max(ex, Math.abs(corner.dot(right)));
      ey = Math.max(ey, Math.abs(corner.dot(up)));
    }
    const { width, height } = sizeRef.current;
    const ppu = Math.min(width / (2 * ex * margin || 1), height / (2 * ey * margin || 1));
    return { dir, target, ppu };
  };
  const save = () => {
    if (!storageKey) return;
    const p = read(active);
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ dir: p.dir.toArray(), target: p.target.toArray(), ppu: p.ppu }),
      );
    } catch {}
  };

  // Controls follow whichever camera is active.
  useEffect(() => {
    if (!interactive) return;
    const controls = new OrbitControls(active, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.zoomToCursor = true;
    controls.minZoom = 0.2;
    controls.maxZoom = 80;
    controls.minDistance = 20;
    controls.maxDistance = 6000;
    controls.target.copy(rig.target);
    const onStart = () => (rig.touched = true);
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', save);
    const onWheel = () => {
      rig.touched = true;
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(save, 250);
    };
    let wheelTimer = 0;
    gl.domElement.addEventListener('wheel', onWheel, { passive: true });
    rig.controls = controls;
    return () => {
      window.clearTimeout(wheelTimer);
      gl.domElement.removeEventListener('wheel', onWheel);
      controls.dispose();
      rig.controls = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, active, gl]);

  // Switching projection keeps the view.
  const previous = useRef<THREE.Camera | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== active) apply(active, read(previous.current));
    previous.current = active;
    set({ camera: active });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // A new fit key frames the model again, or, on the first one, restores the saved camera.
  const firstFit = useRef(true);
  useEffect(() => {
    let pose: Pose | undefined;
    if (firstFit.current && storageKey) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
        if (saved)
          pose = {
            dir: new THREE.Vector3().fromArray(saved.dir),
            target: new THREE.Vector3().fromArray(saved.target),
            ppu: saved.ppu,
          };
      } catch {}
    }
    rig.touched = !!pose;
    apply(active, pose ?? fitted());
    if (!firstFit.current) save();
    firstFit.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // The canvas changed size: refit while the user has not moved the camera.
  useEffect(() => {
    apply(active, rig.touched ? read(active) : fitted());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height]);

  useEffect(() => {
    if (rig.controls) rig.controls.autoRotate = turntable;
  }, [turntable, rig, active]);

  const lastText = useRef('');
  useFrame(() => {
    if (rig.controls) {
      rig.controls.autoRotateSpeed = 2.4;
      rig.controls.update();
      rig.target.copy(rig.controls.target);
    }
    if (readout?.current) {
      const p = read(active);
      const el = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(p.dir.y, -1, 1)));
      const az = THREE.MathUtils.radToDeg(Math.atan2(p.dir.x, p.dir.z));
      const game = spec.ortho && Math.abs(az) < 0.6 && Math.abs(el) < 0.6;
      const text = `${game ? 'GAME VIEW · ' : ''}az ${az.toFixed(0)}°  el ${el.toFixed(0)}°  ·  ${p.ppu.toFixed(1)} px per sprite px  ·  ${spec.ortho ? 'orthographic' : 'perspective'}`;
      if (text !== lastText.current) {
        lastText.current = text;
        readout.current.textContent = text;
        readout.current.dataset.game = String(game);
      }
    }
  });
  return null;
}

export interface StageOptions {
  overlay: OverlayMode;
  overlayOpacity: number;
  skeleton: boolean;
  mask: boolean;
  grid: boolean;
  pxGrid: boolean;
  shadow: boolean;
  wire: boolean;
  /** Facing left, the way the game mirrors a sprite (image_xscale = -1). */
  mirror: boolean;
}

export const CLEAN: StageOptions = {
  overlay: 'off',
  overlayOpacity: 0.6,
  skeleton: false,
  mask: false,
  grid: false,
  pxGrid: false,
  shadow: true,
  wire: false,
  mirror: false,
};

export interface Entry {
  model: Model;
  /** A copy built for this canvas; an Object3D lives in one scene only. */
  object: THREE.Object3D;
  /** Offset along the ground line, for line-ups. */
  x: number;
}

/** Make a freshly built model ready for the stage. */
export function prepare(object: THREE.Object3D) {
  object.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
  });
  return object;
}

/** The box a view should frame, in stage space: every entry, or one named part of them. */
export function entryBox(entries: Entry[], mirror = false, part?: string): THREE.Box3 {
  const box = new THREE.Box3();
  for (const e of entries) {
    const target = (part && e.object.getObjectByName(part)) || e.object;
    target.updateWorldMatrix(true, true);
    const b = new THREE.Box3().setFromObject(target, true);
    if (b.isEmpty()) continue;
    // Once on the stage the object sits in a group that offsets and mirrors it:
    // measure in model space, then place it the way the stage does.
    if (e.object.parent) b.applyMatrix4(e.object.parent.matrixWorld.clone().invert());
    if (mirror) [b.min.x, b.max.x] = [-b.max.x, -b.min.x];
    b.translate(new THREE.Vector3(e.x, 0, 0));
    box.union(b);
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 100, 50));
  return box;
}

function StageEntry({
  entry,
  options,
  pages,
  onPick,
}: {
  entry: Entry;
  options: StageOptions;
  pages: HTMLImageElement[] | null;
  onPick?: (part: THREE.Object3D) => void;
}) {
  const { model, object } = entry;
  const card = useMemo(() => (pages ? spriteCard(model, pages) : null), [model, pages]);
  useEffect(() => () => card?.dispose(), [card]);
  card?.set(options.overlay, options.overlayOpacity);
  const refs = useMemo(() => {
    const sp = spriteSpace(model.sprite);
    return {
      frame: frameRect(model),
      mask: maskRect(model),
      skeleton: skeletonLines(model, model.jointDepth),
      px: pixelGrid(model),
      ground: groundGrid(sp.sprite.bbox.left - sp.sprite.originX, sp.sprite.bbox.right - sp.sprite.originX),
    };
  }, [model]);
  useEffect(
    () => () => {
      for (const o of Object.values(refs)) if (o) disposeTree(o);
    },
    [refs],
  );
  useEffect(() => {
    object.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(material) ? material : material ? [material] : [])
        if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = options.wire;
    });
  }, [object, options.wire]);
  return (
    <group position-x={entry.x} scale-x={options.mirror ? -1 : 1}>
      <primitive
        object={object}
        onClick={
          onPick &&
          ((e: { stopPropagation(): void; object: THREE.Object3D }) => {
            e.stopPropagation();
            onPick(e.object);
          })
        }
      />
      {options.grid && <primitive object={refs.ground} />}
      {options.pxGrid && <primitive object={refs.px} />}
      {options.overlay !== 'off' && <primitive object={refs.frame} />}
      {card && options.overlay !== 'off' && <primitive object={card.mesh} />}
      {options.mask && <primitive object={refs.mask} />}
      {options.skeleton && refs.skeleton && <primitive object={refs.skeleton} />}
    </group>
  );
}

export function Stage({
  entries,
  options,
  pages,
  onPick,
}: {
  entries: Entry[];
  options: StageOptions;
  pages: HTMLImageElement[] | null;
  /** Called with the mesh under a click. */
  onPick?: (part: THREE.Object3D) => void;
}) {
  return (
    <>
      <Studio shadows={options.shadow} />
      {entries.map((e) => (
        <StageEntry key={e.model.id} entry={e} options={options} pages={pages} onPick={onPick} />
      ))}
      {options.shadow && (
        <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow>
          <planeGeometry args={[4000, 4000]} />
          <shadowMaterial opacity={0.2} />
        </mesh>
      )}
    </>
  );
}

/** Measures each model's silhouette against its sprite once both are loaded. */
export function SilhouetteProbe({
  entries,
  pages,
  onReport,
}: {
  entries: Entry[];
  pages: HTMLImageElement[] | null;
  onReport: (id: string, report: SilhouetteReport) => void;
}) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (!pages) return;
    for (const e of entries) onReport(e.model.id, measureSilhouette(gl, e.object, e.model, pages));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, pages, gl]);
  return null;
}

/** Calls back once the canvas has drawn a few frames at its real size. */
export function FrameGate({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame(({ size }) => {
    if (size.width < 2) return;
    if (++frames.current === 6) onReady();
  });
  return null;
}

/** A canvas set up the way every model view needs it. */
export function ModelCanvas({ children, shadows = true }: { children: ReactNode; shadows?: boolean }) {
  return (
    <Canvas
      shadows={shadows ? 'soft' : false}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1;
        gl.setClearColor(0x000000, 0);
      }}
    >
      {children}
    </Canvas>
  );
}
