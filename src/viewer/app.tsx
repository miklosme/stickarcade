// Viewer for the models made in Blender (blender/**/*.glb): each folder is one
// model, shown with its gear on its sockets, under the Studio lighting (scene.tsx).
// Review only; the models are changed in Blender and exported again.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { animated } from '../anim/index';
import { stageBox } from '../anim/stage';
import {
  ANIMATION_DEFAULTS,
  AnimationPanel,
  AnimationStage,
  useBaked,
  type AnimationView,
  type Playhead,
} from './animation';
import { disposeAssembly, loadAssembly, visibleBox, type Assembly, type Part } from './assembly';
import { catalog, type ModelEntry } from './catalog';
import {
  CameraRig,
  describeMaterial,
  groundGrid,
  ModelCanvas,
  Studio,
  VIEWS,
  type ViewName,
  type ViewSpec,
} from './scene';

const BACKGROUNDS = {
  neutral: { label: 'Neutral', css: 'linear-gradient(#c6cbd3, #aeb4bd)' },
  studio: { label: 'Studio', css: 'linear-gradient(#cfe2ee, #f4eddc)' },
  game: { label: 'Game sky', css: 'linear-gradient(#4d79ac, #d4dce5 62%, #fdfdfd)' },
  dark: { label: 'Dark', css: '#1d2026' },
} as const;
type Background = keyof typeof BACKGROUNDS;

interface Settings {
  background: Background;
  ortho: boolean;
  turntable: boolean;
  wireframe: boolean;
  shadow: boolean;
  grid: boolean;
  sockets: boolean;
  /** Hidden parts (`<model>|<part>`) and meshes (`<model>|<part>|<mesh>`). */
  hidden: string[];
  animation: AnimationView;
}
const DEFAULTS: Settings = {
  background: 'neutral',
  ortho: false,
  turntable: false,
  wireframe: false,
  shadow: true,
  grid: false,
  sockets: false,
  hidden: [],
  animation: ANIMATION_DEFAULTS,
};
const SETTINGS_KEY = 'viewer.settings';

function loadSettings(): Settings {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SETTINGS_KEY) ?? '{}');
    return { ...DEFAULTS, ...saved, animation: { ...ANIMATION_DEFAULTS, ...saved.animation } };
  } catch {
    return DEFAULTS;
  }
}

const fromHash = () => catalog.find((m) => m.id === decodeURIComponent(window.location.hash.slice(1)));
const count = (n: number) => Math.round(n).toLocaleString('en-US');

function useAssembly(entry: ModelEntry | undefined) {
  const [state, setState] = useState<{ id?: string; assembly?: Assembly; error?: string }>({});
  useEffect(() => {
    if (!entry) return;
    let cancelled = false,
      loaded: Assembly | undefined;
    loadAssembly(entry).then(
      (assembly) => {
        if (cancelled) return disposeAssembly(assembly);
        loaded = assembly;
        setState({ id: entry.id, assembly });
      },
      (e) => !cancelled && setState({ id: entry.id, error: String(e?.message ?? e) }),
    );
    return () => {
      cancelled = true;
      if (loaded) disposeAssembly(loaded);
    };
  }, [entry]);
  return state.id === entry?.id ? state : {};
}

/** Axes on every socket, drawn over the model: red X, green Y, blue Z of the socket's own frame. */
function useSocketAxes(assembly: Assembly | undefined, on: boolean) {
  useEffect(() => {
    if (!assembly || !on) return;
    const helpers = assembly.sockets.map((socket) => {
      const axes = new THREE.AxesHelper(12);
      const material = axes.material as THREE.LineBasicMaterial;
      material.depthTest = false;
      material.transparent = true;
      axes.renderOrder = 20;
      socket.add(axes);
      return axes;
    });
    return () => {
      for (const axes of helpers) {
        axes.removeFromParent();
        axes.dispose();
      }
    };
  }, [assembly, on]);
}

function Toggle(props: { on: boolean; set: (v: boolean) => void; children: React.ReactNode; hint?: string }) {
  return (
    <button className="chip" aria-pressed={props.on} onClick={() => props.set(!props.on)} title={props.hint}>
      {props.children}
    </button>
  );
}

function PartRows({
  model,
  part,
  hidden,
  toggle,
}: {
  model: string;
  part: Part;
  hidden: Set<string>;
  toggle: (key: string) => void;
}) {
  const partKey = `${model}|${part.name}`;
  const partOff = hidden.has(partKey);
  return (
    <li className="glb-part" data-off={partOff}>
      <button className="glb-part-head" aria-pressed={!partOff} onClick={() => toggle(partKey)}>
        <i className="glb-dot" />
        <b>{part.name}</b>
        <span className="dim">{part.isBase ? 'base' : part.socket ? `on ${part.socket}` : 'no socket'}</span>
        <code>{count(part.triangles)} tris</code>
      </button>
      {part.meshes.length > 1 && (
        <ul>
          {part.meshes.map((m) => {
            const key = `${partKey}|${m.name}`;
            const material = m.materials[0] && describeMaterial(m.materials[0]);
            return (
              <li key={m.object.uuid}>
                <button aria-pressed={!hidden.has(key)} onClick={() => toggle(key)} disabled={partOff}>
                  <i className="glb-dot" />
                  {material && <i className="swatch" style={{ background: material.color }} />}
                  <span>{m.name}</span>
                  <span className="dim">{material?.name}</span>
                  <code>{count(m.triangles)}</code>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export default function App() {
  const [selected, setSelected] = useState(
    () => (fromHash() ?? catalog.find((m) => m.group === 'models') ?? catalog[0])?.id,
  );
  const [settings, setSettings] = useState(loadSettings);
  const [view, setView] = useState<ViewName>('quarter');
  const [fit, setFit] = useState(0);
  const readout = useRef<HTMLDivElement>(null);

  const entry = catalog.find((m) => m.id === selected);
  const { assembly, error } = useAssembly(entry);
  const patch = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }));
  const hidden = useMemo(() => new Set(settings.hidden), [settings.hidden]);
  const toggleHidden = (key: string) =>
    patch({ hidden: hidden.has(key) ? settings.hidden.filter((k) => k !== key) : [...settings.hidden, key] });

  useEffect(() => {
    try {
      sessionStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);
  useEffect(() => {
    if (selected) history.replaceState(null, '', `#${selected}`);
  }, [selected]);
  useEffect(() => {
    const onHash = () => setSelected((s) => fromHash()?.id ?? s);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Visibility and wireframe live on the three.js objects.
  const box = useMemo(() => {
    if (!assembly) return new THREE.Box3(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 100, 50));
    for (const part of assembly.parts)
      for (const m of part.meshes)
        m.object.visible =
          !hidden.has(`${assembly.id}|${part.name}`) && !hidden.has(`${assembly.id}|${part.name}|${m.name}`);
    return visibleBox(assembly);
  }, [assembly, hidden]);
  useEffect(() => {
    for (const part of assembly?.parts ?? [])
      for (const m of part.meshes)
        for (const material of m.materials)
          (material as THREE.MeshStandardMaterial).wireframe = settings.wireframe;
  }, [assembly, settings.wireframe]);
  useSocketAxes(assembly, settings.sockets);

  // Animation: the model posed from its rig, for the models that have a solver (src/anim/).
  const model = entry && animated[entry.id];
  const anim = settings.animation;
  const setAnim = (p: Partial<AnimationView>) => patch({ animation: { ...anim, ...p } });
  const baked = useBaked(assembly, model, anim.depth);
  const [poseName, setPoseName] = useState<string | null>(null);
  const animation = (poseName && baked?.[poseName]) || undefined;
  const [playing, setPlaying] = useState(true);
  const playhead = useRef<Playhead>({ position: 0, loop: 0 });
  const [at, setAt] = useState({ frame: 0, loop: 0 });
  const onFrame = useCallback((frame: number, loop: number) => setAt({ frame, loop }), []);
  const selectPose = (name: string | null) => {
    playhead.current = { position: 0, loop: 0 };
    setAt({ frame: 0, loop: 0 });
    setPoseName(name);
  };
  const frames = animation?.count ?? 1;
  const seek = (frame: number) => {
    setPlaying(false);
    playhead.current.position = frame;
  };
  const stepFrame = (by: number) => {
    const head = playhead.current;
    const frame = (((Math.min(frames - 1, Math.floor(head.position)) + by) % frames) + frames) % frames;
    if (by > 0 && frame === 0) head.loop++;
    if (by < 0 && frame === frames - 1 && head.loop > 0) head.loop--;
    seek(frame);
  };
  const animationBox = useMemo(
    () => animation && stageBox(animation, anim.sprite === 'beside'),
    [animation, anim.sprite],
  );
  const framed = animationBox ?? box;

  const grid = useMemo(() => groundGrid(framed.min.x, framed.max.x, 100), [framed]);
  const spec: ViewSpec = { ...VIEWS[view], ortho: settings.ortho };
  const goTo = (name: ViewName) => {
    setView(name);
    setFit((f) => f + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea'))
        return;
      const k = e.key.toLowerCase();
      const names = Object.keys(VIEWS) as ViewName[];
      const flip = (name: 'ortho' | 'turntable' | 'wireframe' | 'shadow' | 'grid' | 'sockets') =>
        setSettings((s) => ({ ...s, [name]: !s[name] }));
      if (k >= '1' && k <= String(names.length)) goTo(names[Number(k) - 1]!);
      else if (k === 'f') setFit((f) => f + 1);
      else if (k === 'p') flip('ortho');
      else if (k === 't') flip('turntable');
      else if (k === 'w') flip('wireframe');
      else if (k === 'h') flip('shadow');
      else if (k === 'g') flip('grid');
      else if (k === 'k') flip('sockets');
      else if (animation && k === ' ') setPlaying((p) => !p);
      else if (animation && (k === 'arrowleft' || k === 'arrowright')) stepFrame(k === 'arrowleft' ? -1 : 1);
      else if (animation && k === 'i') setAnim({ blend: !anim.blend });
      else if (animation && k === 'j') setAnim({ joints: !anim.joints });
      else if (k === 'arrowdown' || k === 'arrowup') {
        const i = catalog.findIndex((m) => m.id === selected);
        const next = catalog[(i + (k === 'arrowdown' ? 1 : -1) + catalog.length) % catalog.length];
        if (next) setSelected(next.id);
      } else return;
      e.preventDefault();
    };
    // Space on a focused button would also click it on key-up.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selected, animation, anim, frames]);

  const groups = [...new Set(catalog.map((m) => m.group))];
  const size = box.getSize(new THREE.Vector3());
  const shown = assembly?.parts.flatMap((p) => p.meshes.filter((m) => m.object.visible)) ?? [];
  // Each GLB carries its own copy of a shared material: list one row per distinct look.
  const materials = [
    ...new Map(
      (assembly?.parts.flatMap((p) => p.meshes.flatMap((m) => m.materials)) ?? []).map((material) => {
        const d = describeMaterial(material);
        const detail = `${d.color} · ${d.detail}${material.vertexColors ? ' · vertex colours' : ''}`;
        return [`${d.name}|${detail}`, { ...d, detail }] as const;
      }),
    ).values(),
  ];

  return (
    <div className="models">
      <aside className="side">
        <header>
          <h1>Blender models</h1>
          <p className="dim">
            Every <code>.glb</code> under <code>blender/</code>
          </p>
        </header>
        <nav>
          {catalog.length === 0 && <p className="dim">No GLB files found.</p>}
          {groups.map((group) => (
            <div key={group} className="nav-group">
              <h2>{group || 'blender'}</h2>
              {catalog
                .filter((m) => m.group === group)
                .map((m) => (
                  <button
                    key={m.id}
                    className="item"
                    aria-current={m.id === selected}
                    onClick={() => setSelected(m.id)}
                  >
                    <span>{m.label}</span>
                    <small>{m.parts.map((p) => p.name).join(' · ')}</small>
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <section className="help">
          <h2>Controls</h2>
          <p>
            <b>Drag</b> rotate · <b>right-drag</b> pan · <b>wheel</b> zoom
          </p>
          <p>
            <kbd>1</kbd>–<kbd>6</kbd> views · <kbd>F</kbd> reframe · <kbd>P</kbd> projection · <kbd>T</kbd>{' '}
            turntable
          </p>
          <p>
            <kbd>W</kbd> wireframe · <kbd>H</kbd> shadow · <kbd>G</kbd> grid · <kbd>K</kbd> sockets ·{' '}
            <kbd>↑</kbd>
            <kbd>↓</kbd> model
          </p>
          <p>
            Animation: <kbd>Space</kbd> play · <kbd>←</kbd>
            <kbd>→</kbd> frame · <kbd>I</kbd> blend · <kbd>J</kbd> rig joints
          </p>
          <p className="dim">
            Units are original sprite pixels. +X is the facing direction; the game camera looks from the side
            (view 1). The page reloads when a GLB is exported again and keeps the camera.
          </p>
        </section>
      </aside>

      <main className="stage">
        <div className="bar">
          <span className="segmented">
            {(Object.keys(VIEWS) as ViewName[]).map((name, i) => (
              <button key={name} onClick={() => goTo(name)} title={`Key ${i + 1}`}>
                {VIEWS[name].label}
              </button>
            ))}
          </span>
          <span className="segmented">
            <button aria-pressed={!settings.ortho} onClick={() => patch({ ortho: false })} title="P">
              Perspective
            </button>
            <button aria-pressed={settings.ortho} onClick={() => patch({ ortho: true })} title="P">
              Orthographic
            </button>
          </span>
          <button className="chip" onClick={() => setFit((f) => f + 1)} title="F">
            Reframe
          </button>
          <Toggle on={settings.turntable} set={(turntable) => patch({ turntable })} hint="T">
            Turntable
          </Toggle>
          <span className="spacer" />
          <Toggle on={settings.wireframe} set={(wireframe) => patch({ wireframe })} hint="W">
            Wireframe
          </Toggle>
          <Toggle on={settings.shadow} set={(shadow) => patch({ shadow })} hint="H">
            Shadow
          </Toggle>
          <Toggle on={settings.grid} set={(grid) => patch({ grid })} hint="G · 10 px and 50 px lines">
            Grid
          </Toggle>
          <Toggle
            on={settings.sockets}
            set={(sockets) => patch({ sockets })}
            hint="K · the axes of each socket"
          >
            Sockets
          </Toggle>
          <span className="segmented">
            {(Object.keys(BACKGROUNDS) as Background[]).map((b) => (
              <button
                key={b}
                aria-pressed={settings.background === b}
                onClick={() => patch({ background: b })}
              >
                {BACKGROUNDS[b].label}
              </button>
            ))}
          </span>
        </div>
        <div className="viewport" style={{ background: BACKGROUNDS[settings.background].css }}>
          <ModelCanvas shadows={settings.shadow}>
            <Studio shadows={settings.shadow} />
            {assembly && (
              <>
                <CameraRig
                  key={assembly.id}
                  spec={spec}
                  box={framed}
                  fitKey={fit}
                  refitKey={`${animation?.name}|${anim.sprite}`}
                  interactive
                  turntable={settings.turntable}
                  storageKey={`viewer.camera.${assembly.id}`}
                  readout={readout}
                />
                <primitive object={assembly.root} />
                {model && (
                  <AnimationStage
                    assembly={assembly}
                    model={model}
                    animation={animation}
                    playing={playing}
                    view={anim}
                    playhead={playhead}
                    onFrame={onFrame}
                  />
                )}
              </>
            )}
            {settings.grid && <primitive object={grid} />}
            {settings.shadow && (
              <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow>
                <planeGeometry args={[4000, 4000]} />
                <shadowMaterial opacity={0.2} />
              </mesh>
            )}
          </ModelCanvas>
          <div className="readout" ref={readout} />
          {error && <pre className="error">{error}</pre>}
          {!error && !assembly && <p className="empty">{entry ? 'loading…' : 'Pick a model.'}</p>}
        </div>
      </main>

      <aside className="panel">
        {entry && (
          <section>
            <h3>{entry.label}</h3>
            <dl className="facts">
              <dt>Folder</dt>
              <dd>blender/{entry.id}</dd>
              <dt>Shown</dt>
              <dd>
                {count(shown.reduce((sum, m) => sum + m.triangles, 0))} tris ·{' '}
                {count(shown.reduce((sum, m) => sum + m.vertices, 0))} verts
              </dd>
              <dt>Size</dt>
              <dd title="along the facing × up × depth, of what is shown">
                {size.x.toFixed(1)} × {size.y.toFixed(1)} × {size.z.toFixed(1)} px
              </dd>
            </dl>
          </section>
        )}
        {model && baked && (
          <AnimationPanel
            model={model}
            baked={baked}
            name={animation?.name ?? null}
            select={selectPose}
            playing={playing}
            setPlaying={setPlaying}
            frame={Math.min(at.frame, frames - 1)}
            loop={at.loop}
            step={stepFrame}
            seek={seek}
            view={anim}
            setView={setAnim}
          />
        )}
        {assembly && (
          <>
            <section>
              <h2>
                Parts <span className="count">{assembly.parts.length}</span>
              </h2>
              <ul className="glb-parts">
                {assembly.parts.map((part) => (
                  <PartRows
                    key={part.file}
                    model={assembly.id}
                    part={part}
                    hidden={hidden}
                    toggle={toggleHidden}
                  />
                ))}
              </ul>
              <p className="hint">
                Click a row to hide or show it. One row per GLB file; its meshes are below it.
              </p>
            </section>
            <section>
              <h2>
                Sockets <span className="count">{assembly.sockets.length}</span>
              </h2>
              {assembly.sockets.length === 0 && <p className="dim">The base has no socket nodes.</p>}
              <dl className="facts">
                {assembly.sockets.map((socket) => {
                  const p = socket.getWorldPosition(new THREE.Vector3());
                  const holds = assembly.parts.find((part) => part.socket === socket.name);
                  return [
                    <dt key={socket.name}>{socket.name}</dt>,
                    <dd key={`${socket.name}-at`}>
                      {p.x.toFixed(1)}, {p.y.toFixed(1)}, {p.z.toFixed(1)}
                      <span className="dim"> · {holds ? holds.name : 'empty'}</span>
                    </dd>,
                  ];
                })}
              </dl>
            </section>
            <section>
              <h2>
                Materials <span className="count">{materials.length}</span>
              </h2>
              <ul className="materials">
                {materials.map((d) => (
                  <li key={`${d.name}|${d.detail}`}>
                    <i className="swatch" style={{ background: d.color }} />
                    <b>{d.name}</b>
                    <span>{d.detail}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </aside>
    </div>
  );
}
