// The bare page scripts/model-shot.ts photographs, so an agent can look at a
// model it is working on: /models.html?shot=<id> is a sheet of views,
// &view=<name> (or &az=&el=) is one large view. It publishes its numbers on
// window.__shot when every view has drawn.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { assets } from '../game/assets';
import { GameSizes } from './app';
import type { OverlayMode } from './helpers';
import { build, useModels, usePages } from './hooks';
import { models, referenceUrl } from './registry';
import {
  CameraRig,
  CLEAN,
  FrameGate,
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
import { modelStats } from './stats';
import type { Model } from './types';

const BACKGROUNDS: Record<string, string> = {
  studio: 'linear-gradient(#cfe2ee, #f4eddc)',
  game: 'linear-gradient(#4d79ac, #d4dce5 62%, #fdfdfd)',
  dark: '#1d2026',
  light: '#e9e6df',
};

declare global {
  interface Window {
    __shot?: { ready: boolean; error?: string; info?: unknown };
  }
}

interface ViewProps {
  model: Model;
  pages: HTMLImageElement[] | null;
  bounds: PxBox | null;
  spec: ViewSpec;
  options: StageOptions;
  part?: string;
  /** Frame a cube around the model, so a view down its short axis keeps the scale of the others. */
  cube?: boolean;
  background?: string;
  label?: string;
  onReady: () => void;
  onReport?: (r: SilhouetteReport) => void;
  onError: (e: string) => void;
}

function View({
  model,
  pages,
  bounds,
  spec,
  options,
  part,
  cube,
  background = 'studio',
  label,
  onReady,
  onReport,
  onError,
}: ViewProps) {
  const built = useMemo(() => build(model), [model]);
  useEffect(() => {
    if (built.error !== undefined) onError(built.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);
  const entries = useMemo<Entry[]>(
    () => (built.error === undefined ? [{ model, object: built.object, x: 0 }] : []),
    [built, model],
  );
  // Frame the model together with the sprite's drawn area, so a missing piece shows as a gap.
  const box = useMemo(() => {
    const b = entryBox(entries, options.mirror, part);
    if (bounds && !part) {
      const s = assets.sprites[model.sprite]!;
      b.union(
        new THREE.Box3(
          new THREE.Vector3(bounds.left - s.originX, s.originY - bounds.bottom - 1, 0),
          new THREE.Vector3(bounds.right + 1 - s.originX, s.originY - bounds.top, 0),
        ),
      );
    }
    if (cube) {
      const size = b.getSize(new THREE.Vector3()),
        centre = b.getCenter(new THREE.Vector3());
      b.setFromCenterAndSize(centre, new THREE.Vector3().setScalar(Math.max(size.x, size.y, size.z)));
    }
    return b;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, bounds, part, cube]);
  return (
    <div className="tile">
      {label && <label>{label}</label>}
      <div className="fill" style={{ background: BACKGROUNDS[background] ?? background }}>
        <ModelCanvas>
          <CameraRig spec={spec} box={box} fitKey={bounds ? 1 : 0} margin={1.16} />
          <Stage entries={entries} options={options} pages={pages} />
          {onReport && <SilhouetteProbe entries={entries} pages={pages} onReport={(_, r) => onReport(r)} />}
          {pages && <FrameGate onReady={onReady} />}
        </ModelCanvas>
      </div>
    </div>
  );
}

const flag = (q: URLSearchParams, name: string) => q.get(name) === '1' || q.get(name) === 'true';

export function Shot({ id }: { id: string }) {
  const metas = useMemo(() => models.filter((m) => m.id === id), [id]);
  const loaded = useModels(metas)[0];
  const pages = usePages();
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  const [report, setReport] = useState<SilhouetteReport | null>(null);
  const [ready, setReady] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [refDone, setRefDone] = useState(false);
  const model = loaded?.model;
  const bounds = useMemo(() => (model && pages ? spriteBounds(model, pages) : null), [model, pages]);

  const viewParam = q.get('view') ?? (q.has('az') || q.has('el') ? 'custom' : 'sheet');
  const sheet = viewParam === 'sheet';
  const views = sheet ? 6 : 1;
  const fail = !loaded ? `unknown model "${id}"` : (loaded.error ?? error);

  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    if (fail) {
      done.current = true;
      window.__shot = { ready: true, error: fail };
      return;
    }
    if (!model || ready < views || !report || (sheet && !refDone)) return;
    done.current = true;
    const fresh = build(model).object;
    if (!fresh) return;
    const stats = modelStats(fresh);
    const { diffUrl, ...numbers } = report;
    const info = {
      diffUrl: sheet ? diffUrl : undefined,
      id,
      status: model.status,
      notes: model.notes.length,
      silhouette: numbers,
      triangles: stats.triangles,
      vertices: stats.vertices,
      meshes: stats.meshes,
      unnamedMeshes: stats.unnamed,
      materials: stats.materials.map((m) => m.name || '(unnamed)'),
      size: stats.size.toArray(),
      min: stats.box.min.toArray(),
      max: stats.box.max.toArray(),
      parts: stats.parts.map((p) => `${'  '.repeat(p.depth)}${p.name || '(unnamed)'} · ${p.triangles}`),
    };
    // A few more frames, so the last view to finish is on screen.
    let n = 0;
    const tick = () => (++n < 8 ? requestAnimationFrame(tick) : (window.__shot = { ready: true, info }));
    requestAnimationFrame(tick);
  }, [fail, model, ready, views, report, sheet, refDone, id]);

  if (fail) return <pre className="error">{fail}</pre>;
  if (!model) return null;
  const common = {
    model,
    pages,
    bounds,
    onReady: () => setReady((n) => n + 1),
    onError: setError,
  };
  const ortho = !flag(q, 'persp');

  if (!sheet) {
    const preset =
      viewParam === 'face'
        ? { az: model.faceAz ?? 90, el: 0 }
        : (VIEWS[viewParam as ViewName] as { az: number; el: number } | undefined);
    const spec: ViewSpec = {
      az: Number(q.get('az') ?? preset?.az ?? 0),
      el: Number(q.get('el') ?? preset?.el ?? 0),
      ortho,
    };
    const options: StageOptions = {
      ...CLEAN,
      overlay: (q.get('overlay') as OverlayMode) ?? 'off',
      overlayOpacity: Number(q.get('opacity') ?? 0.55),
      skeleton: flag(q, 'skeleton'),
      mask: flag(q, 'mask'),
      grid: flag(q, 'grid'),
      pxGrid: flag(q, 'pxgrid'),
      wire: flag(q, 'wire'),
      mirror: flag(q, 'mirror'),
    };
    return (
      <div className="shot">
        <View
          {...common}
          spec={spec}
          options={options}
          part={q.get('part') ?? undefined}
          background={q.get('bg') ?? 'studio'}
          onReport={setReport}
        />
      </div>
    );
  }

  const crop = bounds && {
    left: Math.max(0, bounds.left - 8),
    top: Math.max(0, bounds.top - 8),
    right: Math.min(assets.sprites[model.sprite]!.width - 1, bounds.right + 8),
    bottom: bounds.bottom,
  };
  const game: ViewSpec = { ...VIEWS.game, ortho: true };
  return (
    <div className="shot" style={{ gridTemplate: 'repeat(3, 1fr) / repeat(3, 1fr)' }}>
      <View
        {...common}
        spec={game}
        options={{ ...CLEAN, overlay: 'silhouette', overlayOpacity: 0.5, shadow: false }}
        label="game view + sprite in red"
        onReport={setReport}
      />
      <View {...common} spec={game} options={CLEAN} label="game view" />
      <div className="tile">
        <label>silhouette: grey both · red sprite only · blue model only</label>
        <div className="flat" style={{ background: DIFF_COLORS.none }}>
          {report && <img src={report.diffUrl} alt="" className="pixel" />}
        </div>
      </div>
      <View
        {...common}
        spec={{ az: model.faceAz ?? 90, el: 0, ortho }}
        options={CLEAN}
        label={`face on (az ${Math.round(model.faceAz ?? 90)})`}
      />
      <View {...common} spec={{ ...VIEWS.quarter, ortho }} options={CLEAN} label="¾ (az 38, el 14)" />
      <View
        {...common}
        spec={{ az: -142, el: 14, ortho }}
        options={CLEAN}
        label="¾ from behind, far side (az -142, el 14)"
      />
      <View
        {...common}
        spec={{ ...VIEWS.top, ortho }}
        options={CLEAN}
        cube
        label="top (facing is to the right)"
      />
      <div className="tile">
        <label>at game size: sprite, model</label>
        <div className="flat sky">
          {crop && <GameSizes model={model} pages={pages} crop={crop} maxW={470} maxH={440} />}
        </div>
      </div>
      <div className="tile">
        <label>concept render</label>
        <div className="flat">
          {model.references[0] ? (
            <img
              src={referenceUrl(model.references[0])}
              alt=""
              onLoad={() => setRefDone(true)}
              onError={() => setRefDone(true)}
            />
          ) : (
            <RefSkip done={() => setRefDone(true)} />
          )}
        </div>
      </div>
    </div>
  );
}

function RefSkip({ done }: { done: () => void }) {
  useEffect(done, [done]);
  return null;
}
