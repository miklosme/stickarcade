// Model preview: turn each static 3D model around, compare it with the sprite
// it replaces, and read its numbers. Review only: models are code in
// src/models/creatures/ (see MODELS.md); the page reloads when one changes.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import * as THREE from 'three';
import { assets } from '../game/assets';
import type { OverlayMode } from './helpers';
import { build, useModels, usePages, type Loaded } from './hooks';
import { models, referenceUrl } from './registry';
import {
  CameraRig,
  ModelCanvas,
  SilhouetteProbe,
  Stage,
  VIEWS,
  entryBox,
  type Entry,
  type StageOptions,
  type ViewName,
  type ViewSpec,
} from './scene';
import { DIFF_COLORS, spriteBounds, type PxBox, type SilhouetteReport } from './silhouette';
import { describeMaterial, modelStats, type ModelStats } from './stats';
import type { Model, ModelMeta, ModelStatus } from './types';

const CAST = 'cast';
const CAST_GAP = 34;

const BACKGROUNDS = {
  studio: { label: 'Studio', css: 'linear-gradient(#cfe2ee, #f4eddc)' },
  game: { label: 'Game sky', css: 'linear-gradient(#4d79ac, #d4dce5 62%, #fdfdfd)' },
  dark: { label: 'Dark', css: '#1d2026' },
  light: { label: 'Light', css: '#e9e6df' },
} as const;
type Background = keyof typeof BACKGROUNDS;
const OVERLAYS: OverlayMode[] = ['off', 'sprite', 'silhouette'];

interface Settings extends StageOptions {
  background: Background;
  ortho: boolean;
  turntable: boolean;
}
const DEFAULTS: Settings = {
  overlay: 'off',
  overlayOpacity: 0.55,
  skeleton: false,
  mask: false,
  grid: true,
  pxGrid: false,
  shadow: true,
  wire: false,
  mirror: false,
  background: 'studio',
  ortho: true,
  turntable: false,
};

function stored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const px = (v: number) => (Math.round(v * 10) / 10).toString();
const STATUS: Record<ModelStatus, string> = { placeholder: 'placeholder', draft: 'draft', ready: 'ready' };

/** One sprite frame, drawn with the tint the game uses, cropped to `crop` (sprite px). */
export function SpriteImage({
  meta,
  pages,
  scale,
  crop,
}: {
  meta: ModelMeta;
  pages: HTMLImageElement[] | null;
  scale: number;
  crop?: PxBox;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = assets.sprites[meta.sprite]!,
    f = s.frames[meta.frame]!;
  const c = crop ?? { left: 0, top: 0, right: f.w - 1, bottom: f.h - 1 };
  const w = c.right - c.left + 1,
    h = c.bottom - c.top + 1;
  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !pages) return;
    ctx.clearRect(0, 0, w, h);
    const draw = () => ctx.drawImage(pages[f.page]!, f.x + c.left, f.y + c.top, w, h, 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    draw();
    if (meta.spriteTint !== undefined) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `#${meta.spriteTint.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      draw();
    }
  }, [pages, meta, f, c.left, c.top, w, h]);
  return (
    <canvas
      ref={ref}
      className="pixel"
      width={w}
      height={h}
      style={{ width: w * scale, height: h * scale }}
    />
  );
}

/** The model at the size the game draws it, in the game view, at `scale` screen px per sprite px. */
export function GameSize({
  model,
  pages,
  scale,
  crop,
}: {
  model: Model;
  pages: HTMLImageElement[] | null;
  scale: number;
  crop: PxBox;
}) {
  const built = useMemo(() => build(model), [model]);
  const s = assets.sprites[model.sprite]!;
  const w = crop.right - crop.left + 1,
    h = crop.bottom - crop.top + 1;
  const center = useMemo(
    () => new THREE.Vector3(crop.left + w / 2 - s.originX, s.originY - (crop.top + h / 2), 0),
    [crop.left, crop.top, w, h, s],
  );
  const entries = useMemo<Entry[]>(
    () => (built.error === undefined ? [{ model, object: built.object, x: 0 }] : []),
    [built, model],
  );
  const box = useMemo(() => new THREE.Box3(), []);
  return (
    <>
      <figure>
        <SpriteImage meta={model} pages={pages} scale={scale} crop={crop} />
        <figcaption>sprite {scale}×</figcaption>
      </figure>
      <figure>
        <div style={{ width: w * scale, height: h * scale }}>
          <ModelCanvas>
            <CameraRig
              spec={{ az: 0, el: 0, ortho: true }}
              box={box}
              fitKey={0}
              exact={{ center, ppu: scale }}
            />
            <Stage entries={entries} options={{ ...NO_HELPERS, shadow: false }} pages={null} />
          </ModelCanvas>
        </div>
        <figcaption>model {scale}×</figcaption>
      </figure>
    </>
  );
}

const GAME_GAP = 10,
  CAPTION = 20;
/**
 * The scales to show a sprite/model pair at: always 1×, plus the largest
 * enlargement whose figures still fit a `maxW` × `maxH` box when they wrap.
 */
export function gameScales(crop: PxBox, maxW: number, maxH: number): number[] {
  const w = crop.right - crop.left + 1,
    h = crop.bottom - crop.top + 1;
  const fits = (scales: number[]) => {
    let x = 0,
      y = 0,
      row = 0;
    for (const s of scales.flatMap((s) => [s, s])) {
      if (w * s > maxW) return false;
      if (x > 0 && x + w * s > maxW) {
        y += row + GAME_GAP;
        x = row = 0;
      }
      x += w * s + GAME_GAP;
      row = Math.max(row, h * s + CAPTION);
    }
    return y + row <= maxH;
  };
  for (const s of [3, 2, 1.5]) if (fits([1, s])) return [1, s];
  return [1];
}

/** The model beside its sprite at the game's own size and enlarged, over the game's sky. */
export function GameSizes({
  model,
  pages,
  crop,
  maxW,
  maxH,
}: {
  model: Model;
  pages: HTMLImageElement[] | null;
  crop: PxBox;
  maxW: number;
  maxH: number;
}) {
  return (
    <div className="gamesizes" style={{ gap: GAME_GAP, maxWidth: maxW + 2 * GAME_GAP }}>
      {gameScales(crop, maxW, maxH).map((scale) => (
        <GameSize key={scale} model={model} pages={pages} scale={scale} crop={crop} />
      ))}
    </div>
  );
}
const NO_HELPERS: StageOptions = { ...DEFAULTS, overlay: 'off', grid: false };

function Highlight({ object }: { object: THREE.Object3D }) {
  const helper = useMemo(() => {
    const h = new THREE.BoxHelper(object, 0xffd23f);
    (h.material as THREE.LineBasicMaterial).depthTest = false;
    h.renderOrder = 20;
    return h;
  }, [object]);
  useEffect(() => () => helper.dispose(), [helper]);
  useFrame(() => helper.update());
  return <primitive object={helper} />;
}

function Toggle({
  on,
  set,
  children,
  hint,
}: {
  on: boolean;
  set: (v: boolean) => void;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <button className="chip" aria-pressed={on} onClick={() => set(!on)} title={hint}>
      {children}
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  set,
}: {
  value: T;
  options: [T, string][];
  set: (v: T) => void;
}) {
  return (
    <span className="segmented">
      {options.map(([v, label]) => (
        <button key={v} aria-pressed={v === value} onClick={() => set(v)}>
          {label}
        </button>
      ))}
    </span>
  );
}

function boxDelta(sprite: PxBox | null, model: PxBox | null) {
  if (!sprite || !model) return null;
  // Positive = the model reaches further out than the sprite on that side.
  return {
    left: sprite.left - model.left,
    right: model.right - sprite.right,
    top: sprite.top - model.top,
    bottom: model.bottom - sprite.bottom,
  };
}

function SilhouettePanel({ report, onZoom }: { report: SilhouetteReport; onZoom: (url: string) => void }) {
  const d = boxDelta(report.spriteBox, report.modelBox);
  const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`);
  return (
    <>
      <div className="metrics">
        <div>
          <b>{pct(report.filledIou)}</b>
          <span>outline match</span>
        </div>
        <div>
          <b>{pct(report.covered)}</b>
          <span>sprite covered</span>
        </div>
        <div>
          <b>{pct(report.inside)}</b>
          <span>model inside</span>
        </div>
      </div>
      <button className="diff" onClick={() => onZoom(report.diffUrl)} title="Click to enlarge">
        <img src={report.diffUrl} alt="Silhouette comparison" />
      </button>
      <p className="legend">
        <i style={{ background: DIFF_COLORS.both }} /> both
        <i style={{ background: DIFF_COLORS.spriteOnly }} /> sprite only (missing)
        <i style={{ background: DIFF_COLORS.modelOnly }} /> model only (extra)
      </p>
      <dl className="facts">
        <dt>Pixels</dt>
        <dd>
          sprite {report.spritePx} · model {report.modelPx} · exact overlap {pct(report.iou)}
        </dd>
        {d && (
          <>
            <dt>Extent vs sprite</dt>
            <dd>
              left {signed(d.left)} · right {signed(d.right)} · top {signed(d.top)} · bottom{' '}
              {signed(d.bottom)} px
            </dd>
          </>
        )}
      </dl>
      <p className="hint">
        The model in the game view against the sprite frame, per sprite pixel. “Covered” and “inside” allow 1
        px of slack; “outline match” fills enclosed holes first, so a ring head counts as a disc.
      </p>
    </>
  );
}

function Parts({
  stats,
  picked,
  onPick,
  onChange,
}: {
  stats: ModelStats;
  picked: THREE.Object3D | null;
  onPick: (o: THREE.Object3D | null) => void;
  onChange: () => void;
}) {
  const anyHidden = stats.parts.some((p) => !p.object.visible);
  return (
    <>
      <ul className="parts">
        {stats.parts.map((p) => {
          const m = p.material ? describeMaterial(p.material) : null;
          return (
            <li
              key={p.object.uuid}
              data-picked={picked === p.object}
              data-hidden={!p.object.visible}
              style={{ paddingLeft: 6 + p.depth * 12 }}
            >
              <button
                className="eye"
                title={p.object.visible ? 'Hide' : 'Show'}
                onClick={() => {
                  p.object.visible = !p.object.visible;
                  onChange();
                }}
              >
                {p.object.visible ? '●' : '○'}
              </button>
              <button className="name" onClick={() => onPick(picked === p.object ? null : p.object)}>
                {p.name || <em>unnamed {p.object.type.toLowerCase()}</em>}
              </button>
              {m && <i className="swatch" style={{ background: m.color }} title={m.name} />}
              <span className="num">{p.triangles.toLocaleString()}</span>
            </li>
          );
        })}
      </ul>
      {anyHidden && (
        <button
          className="link"
          onClick={() => {
            for (const p of stats.parts) p.object.visible = true;
            onChange();
          }}
        >
          Show all parts
        </button>
      )}
    </>
  );
}

export default function App() {
  const loaded = useModels(models);
  const pages = usePages();
  const [selected, setSelected] = useState(() => {
    const m = new URLSearchParams(window.location.search).get('m');
    return m === CAST || models.some((x) => x.id === m) ? m! : models[0]!.id;
  });
  const [settings, setSettings] = useState<Settings>(() => stored('models.settings', DEFAULTS));
  const [view, setView] = useState<{ az: number; el: number }>(() => stored('models.view', VIEWS.quarter));
  const [fit, refit] = useReducer((n: number) => n + 1, 0);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [reports, setReports] = useState<Record<string, SilhouetteReport>>({});
  const [picked, setPicked] = useState<THREE.Object3D | null>(null);
  const [zoomed, setZoomed] = useState<string | null>(null);
  const readout = useRef<HTMLDivElement>(null);

  const patch = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }));
  useEffect(() => store('models.settings', settings), [settings]);
  useEffect(() => store('models.view', view), [view]);
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('m', selected);
    window.history.replaceState(null, '', url);
    setPicked(null);
  }, [selected]);

  const goTo = (name: ViewName) => {
    setView({ az: VIEWS[name].az, el: VIEWS[name].el });
    patch({ turntable: false });
    refit();
  };
  // Where the selected model's own face points; the pose often turns it toward the camera.
  const faceAz = loaded.find((l) => l.meta.id === selected)?.model?.faceAz ?? 90;
  const faceOn = () => {
    setView({ az: faceAz, el: 0 });
    patch({ turntable: false });
    refit();
  };

  // Build what the main stage shows: one model, or all of them on one ground line.
  const stage = useMemo(() => {
    const list: Loaded[] = selected === CAST ? loaded : loaded.filter((l) => l.meta.id === selected);
    const entries: Entry[] = [],
      errors: Record<string, string> = {};
    let x = 0;
    for (const l of list) {
      if (l.error) errors[l.meta.id] = l.error;
      if (!l.model) continue;
      const b = build(l.model);
      if (b.error !== undefined) {
        errors[l.meta.id] = b.error;
        continue;
      }
      const s = assets.sprites[l.model.sprite]!;
      const left = s.bbox.left - s.originX,
        right = s.bbox.right - s.originX;
      if (selected === CAST) x -= left;
      entries.push({ model: l.model, object: b.object, x: selected === CAST ? x : 0 });
      x += right + CAST_GAP;
    }
    if (selected === CAST && entries.length) {
      const mid = (entries[0]!.x + entries[entries.length - 1]!.x) / 2;
      for (const e of entries) e.x -= mid;
    }
    const stats = new Map(entries.map((e) => [e.model.id, modelStats(e.object)]));
    return { entries, errors, stats };
  }, [loaded, selected]);
  const loading = loaded.some((l) => !l.model && !l.error);
  const box = useMemo(
    () => entryBox(stage.entries, settings.mirror, picked?.name || undefined),
    // Reframing follows the fit key, not every toggle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stage.entries, fit],
  );
  const spec: ViewSpec = { ...view, ortho: settings.ortho };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      const names = Object.keys(VIEWS) as ViewName[];
      const order = [...models.map((m) => m.id), CAST];
      if (k === 'escape') (setZoomed(null), setPicked(null));
      else if (k >= '1' && k <= String(names.length)) goTo(names[Number(k) - 1]!);
      else if (k === String(names.length + 1)) faceOn();
      else if (k === 'f' || k === '0') refit();
      else if (k === 'p') setSettings((s) => ({ ...s, ortho: !s.ortho }));
      else if (k === 't') setSettings((s) => ({ ...s, turntable: !s.turntable }));
      else if (k === 's')
        setSettings((s) => ({
          ...s,
          overlay: OVERLAYS[(OVERLAYS.indexOf(s.overlay) + 1) % OVERLAYS.length]!,
        }));
      else if (k === 'j') setSettings((s) => ({ ...s, skeleton: !s.skeleton }));
      else if (k === 'b') setSettings((s) => ({ ...s, mask: !s.mask }));
      else if (k === 'g') setSettings((s) => ({ ...s, grid: !s.grid }));
      else if (k === 'x') setSettings((s) => ({ ...s, pxGrid: !s.pxGrid }));
      else if (k === 'w') setSettings((s) => ({ ...s, wire: !s.wire }));
      else if (k === 'm') setSettings((s) => ({ ...s, mirror: !s.mirror }));
      else if (k === 'h') setSettings((s) => ({ ...s, shadow: !s.shadow }));
      else if (k === 'arrowdown' || k === 'arrowup') {
        const i = order.indexOf(selected) + (k === 'arrowdown' ? 1 : -1);
        setSelected(order[(i + order.length) % order.length]!);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const current = stage.entries.length === 1 && selected !== CAST ? stage.entries[0]! : null;
  const stats = current ? stage.stats.get(current.model.id)! : null;
  const report = current ? reports[current.model.id] : undefined;
  const sprite = current ? assets.sprites[current.model.sprite]! : null;
  const bounds = useMemo(
    () => (current && pages ? spriteBounds(current.model, pages) : null),
    [current, pages],
  );
  const crop = useMemo(() => {
    if (!bounds || !sprite) return null;
    const pad = 8;
    return {
      left: Math.max(0, bounds.left - pad),
      top: Math.max(0, bounds.top - pad),
      right: Math.min(sprite.width - 1, bounds.right + pad),
      bottom: Math.min(sprite.height - 1, bounds.bottom),
    };
  }, [bounds, sprite]);
  const error = selected === CAST ? Object.values(stage.errors)[0] : stage.errors[selected];

  return (
    <div className="models">
      <aside className="side">
        <header>
          <h1>StickArcade · 3D models</h1>
          <p className="dim">Static models of the idle sprites. Review only.</p>
        </header>
        <nav>
          <h2>Models</h2>
          {loaded.map((l) => {
            const s = stage.stats.get(l.meta.id);
            return (
              <button
                key={l.meta.id}
                className="item"
                aria-current={selected === l.meta.id}
                onClick={() => setSelected(l.meta.id)}
              >
                <span>{l.meta.label}</span>
                <small>
                  {l.error ? (
                    <b className="bad">failed to load</b>
                  ) : l.model ? (
                    <b data-status={l.model.status}>{STATUS[l.model.status]}</b>
                  ) : (
                    'loading…'
                  )}
                  <code>{l.meta.sprite}</code>
                  {s && selected === CAST && <span>{s.triangles.toLocaleString()} tris</span>}
                </small>
              </button>
            );
          })}
          <button className="item" aria-current={selected === CAST} onClick={() => setSelected(CAST)}>
            <span>Cast line-up</span>
            <small>all models at their relative size</small>
          </button>
        </nav>
        <section className="help">
          <h2>Controls</h2>
          <p>
            <b>Drag</b> rotate · <b>right-drag</b> pan · <b>wheel</b> zoom · <b>click</b> a part
          </p>
          <p>
            <kbd>1</kbd>–<kbd>7</kbd> views · <kbd>F</kbd> reframe · <kbd>P</kbd> projection · <kbd>T</kbd>{' '}
            turntable
          </p>
          <p>
            <kbd>S</kbd> sprite · <kbd>J</kbd> skeleton · <kbd>B</kbd> mask · <kbd>G</kbd> grid · <kbd>X</kbd>{' '}
            px grid
          </p>
          <p>
            <kbd>W</kbd> wireframe · <kbd>M</kbd> facing left · <kbd>H</kbd> shadow · <kbd>↑</kbd>
            <kbd>↓</kbd> model
          </p>
          <p className="dim">
            Units are original sprite pixels. The yellow arrow on the ground points the way the model faces;
            the game camera looks at it from the side (view 1).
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
            <button onClick={faceOn} title={`Key 7 · the model's own front, az ${Math.round(faceAz)}`}>
              Face on
            </button>
          </span>
          <Segmented
            value={settings.ortho ? 'o' : 'p'}
            options={[
              ['o', 'Orthographic'],
              ['p', 'Perspective'],
            ]}
            set={(v) => patch({ ortho: v === 'o' })}
          />
          <Toggle on={settings.turntable} set={(v) => patch({ turntable: v })} hint="T">
            Turntable
          </Toggle>
          <button className="chip" onClick={refit} title="F">
            Reframe
          </button>
          <span className="spacer" />
          <Segmented
            value={settings.background}
            options={(Object.keys(BACKGROUNDS) as Background[]).map((b) => [b, BACKGROUNDS[b].label])}
            set={(background) => patch({ background })}
          />
        </div>
        <div className="bar">
          <label className="group">
            Sprite
            <Segmented
              value={settings.overlay}
              options={[
                ['off', 'Off'],
                ['sprite', 'Art'],
                ['silhouette', 'Red'],
              ]}
              set={(overlay) => patch({ overlay })}
            />
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={settings.overlayOpacity}
              disabled={settings.overlay === 'off'}
              onChange={(e) => patch({ overlayOpacity: Number(e.target.value) })}
              title="Sprite opacity"
            />
          </label>
          <Toggle on={settings.skeleton} set={(v) => patch({ skeleton: v })} hint="J · the reviewed rig pose">
            Skeleton
          </Toggle>
          <Toggle on={settings.mask} set={(v) => patch({ mask: v })} hint="B · the collision mask">
            Mask
          </Toggle>
          <Toggle on={settings.grid} set={(v) => patch({ grid: v })} hint="G · 10 px / 50 px ground grid">
            Ground grid
          </Toggle>
          <Toggle
            on={settings.pxGrid}
            set={(v) => patch({ pxGrid: v })}
            hint="X · sprite pixel grid at z = 0"
          >
            Px grid
          </Toggle>
          <Toggle on={settings.shadow} set={(v) => patch({ shadow: v })} hint="H">
            Shadow
          </Toggle>
          <Toggle on={settings.wire} set={(v) => patch({ wire: v })} hint="W">
            Wireframe
          </Toggle>
          <Toggle on={settings.mirror} set={(v) => patch({ mirror: v })} hint="M · image_xscale = -1">
            Facing left
          </Toggle>
        </div>
        <div className="viewport" style={{ background: BACKGROUNDS[settings.background].css }}>
          <ModelCanvas>
            {stage.entries.length > 0 && (
              <CameraRig
                key={`${selected}:${stage.entries.length}`}
                spec={spec}
                box={box}
                fitKey={fit}
                interactive
                turntable={settings.turntable}
                storageKey={`models.camera.${selected}`}
                readout={readout}
              />
            )}
            <Stage
              entries={stage.entries}
              options={settings}
              pages={pages}
              onPick={(o) => setPicked((p) => (p === o ? null : o))}
            />
            <SilhouetteProbe
              entries={stage.entries}
              pages={pages}
              onReport={(id, r) => setReports((all) => ({ ...all, [id]: r }))}
            />
            {picked && <Highlight object={picked} />}
          </ModelCanvas>
          <div className="readout" ref={readout} />
          {picked && (
            <div className="picked">
              <b>{picked.name || `unnamed ${picked.type.toLowerCase()}`}</b>
              {(picked as THREE.Mesh).isMesh &&
                ` · ${describeMaterial(((picked as THREE.Mesh).material as THREE.Material[])[0] ?? ((picked as THREE.Mesh).material as THREE.Material)).name}`}
              <button onClick={() => refit()} title="Frame this part">
                frame
              </button>
              <button onClick={() => setPicked(null)}>clear</button>
            </div>
          )}
          {error && <pre className="error">{error}</pre>}
          {!error && loading && stage.entries.length === 0 && <div className="empty">Loading…</div>}
        </div>
      </main>

      <aside className="panel">
        {current && stats && sprite ? (
          <>
            <section>
              <h2>Model</h2>
              <h3>
                {current.model.label} <b data-status={current.model.status}>{STATUS[current.model.status]}</b>
              </h3>
              <dl className="facts">
                <dt>Source sprite</dt>
                <dd>
                  <code>{current.model.sprite}</code> frame {current.model.frame} · {sprite.width} ×{' '}
                  {sprite.height} px
                </dd>
                <dt>Model size</dt>
                <dd>
                  {px(stats.size.x)} long · {px(stats.size.y)} tall · {px(stats.size.z)} deep
                </dd>
                {bounds && (
                  <>
                    <dt>Sprite art</dt>
                    <dd>
                      {bounds.right - bounds.left + 1} long · {bounds.bottom - bounds.top + 1} tall
                    </dd>
                  </>
                )}
                <dt>Depth range</dt>
                <dd>
                  z {px(stats.box.min.z)} … {px(stats.box.max.z)} (+ is toward the camera)
                </dd>
                <dt>Geometry</dt>
                <dd>
                  {stats.triangles.toLocaleString()} triangles · {stats.vertices.toLocaleString()} vertices
                </dd>
                <dt>Draw calls</dt>
                <dd>
                  {stats.meshes} meshes · {stats.materials.length} materials
                </dd>
              </dl>
              {stats.unnamed > 0 && <p className="warn">{stats.unnamed} meshes have no name.</p>}
            </section>
            <section>
              <h2>Silhouette check</h2>
              {report ? (
                <SilhouettePanel report={report} onZoom={setZoomed} />
              ) : (
                <p className="dim">Measuring…</p>
              )}
            </section>
            {crop && (
              <section>
                <h2>At game size</h2>
                <GameSizes model={current.model} pages={pages} crop={crop} maxW={294} maxH={760} />
                <p className="hint">
                  Sprite and model in the game’s own pixels and enlarged, over the game’s sky.
                </p>
              </section>
            )}
            <section>
              <h2>
                Parts <span className="count">{stats.parts.length}</span>
              </h2>
              <Parts stats={stats} picked={picked} onPick={setPicked} onChange={redraw} />
            </section>
            <section>
              <h2>
                Materials <span className="count">{stats.materials.length}</span>
              </h2>
              <ul className="materials">
                {stats.materials.map((m) => {
                  const d = describeMaterial(m);
                  return (
                    <li key={m.uuid}>
                      <i className="swatch" style={{ background: d.color }} />
                      <b>{d.name}</b>
                      <span>{d.detail}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section>
              <h2>Modeller’s notes</h2>
              {current.model.notes.length ? (
                <ul className="notes">
                  {current.model.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              ) : (
                <p className="dim">None.</p>
              )}
            </section>
            <section>
              <h2>References</h2>
              <div className="refs">
                <figure className="sprite">
                  <SpriteImage meta={current.model} pages={pages} scale={1} />
                  <figcaption>original sprite</figcaption>
                </figure>
                {current.model.references.map((r) => (
                  <figure key={r}>
                    <button onClick={() => setZoomed(referenceUrl(r))} title="Click to enlarge">
                      <img src={referenceUrl(r)} alt={r} loading="lazy" />
                    </button>
                    <figcaption>{r.replace(/^.*\//, '').replace(/\.webp$/, '')}</figcaption>
                  </figure>
                ))}
              </div>
            </section>
          </>
        ) : selected === CAST ? (
          <section>
            <h2>Cast line-up</h2>
            <table className="cast">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Triangles</th>
                  <th>Outline</th>
                  <th>Covered</th>
                  <th>Inside</th>
                </tr>
              </thead>
              <tbody>
                {stage.entries.map((e) => {
                  const r = reports[e.model.id];
                  return (
                    <tr key={e.model.id}>
                      <td>
                        <button className="link" onClick={() => setSelected(e.model.id)}>
                          {e.model.label}
                        </button>
                      </td>
                      <td>{stage.stats.get(e.model.id)!.triangles.toLocaleString()}</td>
                      <td>{r ? pct(r.filledIou) : '…'}</td>
                      <td>{r ? pct(r.covered) : '…'}</td>
                      <td>{r ? pct(r.inside) : '…'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="hint">
              Every model on one ground line at the size the game draws it. Pick a model for its parts, notes
              and references.
            </p>
            <div className="refs">
              <figure className="wide">
                <button onClick={() => setZoomed(referenceUrl('02-cast/cast--hero-ring-head.webp'))}>
                  <img src={referenceUrl('02-cast/cast--hero-ring-head.webp')} alt="Cast concept render" />
                </button>
                <figcaption>cast concept render</figcaption>
              </figure>
            </div>
          </section>
        ) : (
          <section>
            <p className="dim">{error ? 'This model could not be shown.' : 'Loading…'}</p>
          </section>
        )}
      </aside>

      {zoomed && (
        <button className="lightbox" onClick={() => setZoomed(null)}>
          <img src={zoomed} alt="" data-pixel={zoomed.startsWith('data:')} />
        </button>
      )}
    </div>
  );
}
