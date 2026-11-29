// Skeleton review page: plays every rigged animation over the original
// sprite at true game speed, with automatic bone-length checks. Review only:
// fixes are made in src/rig/data/<id>.json (see RIGGING.md); Vite reloads them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assets, assetUrl } from '../game/assets';
import type { Sprite } from '../game/types';
import {
  drawBox,
  drawGrid,
  drawOrigin,
  drawSkeleton,
  drawSprite,
  toSprite,
  viewProjector,
  type View,
} from './draw';
import { characterIssues, characterStats, frameCount, skeletonOf } from './character';
import { rigged } from './characters';
import {
  boneKey,
  boneLength,
  lerpPose,
  poseOnLoop,
  sideColor,
  type BoneIssue,
  type Pose,
  type RigFile,
} from './skeletons';
import { STEP_HZ, type AnimTiming } from './timing';

const SPEEDS = [1, 0.5, 0.25, 0.1];
const BACKGROUNDS = { grey: '#6b6e73', dark: '#1d2026', light: '#d9d6cf' } as const;
type Background = keyof typeof BACKGROUNDS;

interface Toggles {
  sprite: boolean;
  skeleton: boolean;
  labels: boolean;
  onion: boolean;
  grid: boolean;
  boxes: boolean;
  smooth: boolean;
  mirror: boolean;
}

const fallbackTiming: AnimTiming = { speed: 0.5, mode: 'loop' };
/** Frames to linger on the last frame before an animation that does not loop restarts. */
const gapFrames = (t: AnimTiming) =>
  t.mode === 'loop' ? 0 : t.mode === 'hold' ? 1.5 * STEP_HZ * t.speed : 0.5 * STEP_HZ * t.speed;
const short = (name: string) => name.replace(/^s_[a-z]+_/, '');

function usePages() {
  const [pages, setPages] = useState<HTMLImageElement[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(
      assets.pages.map(
        (p) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = assetUrl(p);
          }),
      ),
    ).then((imgs) => live && setPages(imgs));
    return () => {
      live = false;
    };
  }, []);
  return pages;
}

/** Union of every animation's frame, relative to its origin, so the stage never jumps. */
function extents(rig: RigFile) {
  let l = 0,
    r = 0,
    t = 0,
    b = 0;
  for (const name of Object.keys(rig.animations)) {
    const s = assets.sprites[name]!;
    l = Math.min(l, -s.originX);
    r = Math.max(r, s.width - s.originX);
    t = Math.min(t, -s.originY);
    b = Math.max(b, s.height - s.originY);
  }
  return { l, r, t, b };
}

export default function App() {
  const pages = usePages();
  const characters = useMemo(rigged, []);
  const [charIndex, setCharIndex] = useState(0);
  const character = characters[charIndex]!;
  const rig = character.rig;
  const names = Object.keys(rig.animations);
  const [animChoice, setAnim] = useState(names[0]!);
  // a stale choice from another character falls back to its first animation
  const anim = names.includes(animChoice) ? animChoice : names[0]!;
  const skeleton = skeletonOf(character, anim)!;
  const sprite: Sprite = assets.sprites[anim]!;
  const count = sprite.frames.length;
  const t = character.timing[anim] ?? fallbackTiming;

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [zoomPref, setZoomPref] = useState<number | 'fit'>('fit');
  const [bg, setBg] = useState<Background>('grey');
  const [toggles, setToggles] = useState<Toggles>({
    sprite: true,
    skeleton: true,
    labels: false,
    onion: false,
    grid: false,
    boxes: true,
    smooth: false,
    mirror: false,
  });
  const flip = (k: keyof Toggles) => setToggles((s) => ({ ...s, [k]: !s[k] }));

  // playback clock (in frames); React state only follows the integer frame
  const pos = useRef(0);
  const loop = useRef(0);
  const [frame, setFrame] = useState(0);
  const [loopShown, setLoopShown] = useState(0);
  const [hover, setHover] = useState<{ x: number; y: number; joint: string | null } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const stats = useMemo(() => characterStats(character, anim), [character, anim]);
  const issues = useMemo(() => characterIssues(character), [character]);
  const issuesByAnim = useMemo(() => {
    const m = new Map<string, BoneIssue[]>();
    for (const i of issues) m.set(i.animation, [...(m.get(i.animation) ?? []), i]);
    return m;
  }, [issues]);
  const animIssues = issuesByAnim.get(anim) ?? [];
  const issueFrames = useMemo(() => new Set(animIssues.map((i) => i.frame)), [animIssues]);

  const selectAnim = useCallback((name: string) => {
    setAnim(name);
    pos.current = 0;
    loop.current = 0;
    setFrame(0);
    setLoopShown(0);
  }, []);

  const step = useCallback(
    (d: number) => {
      setPlaying(false);
      const f = (((Math.floor(pos.current) + d) % count) + count) % count;
      if (d > 0 && f === 0) loop.current++;
      if (d < 0 && f === count - 1 && loop.current > 0) loop.current--;
      pos.current = f;
      setFrame(f);
      setLoopShown(loop.current);
    },
    [count],
  );
  const seek = useCallback((f: number) => {
    setPlaying(false);
    pos.current = f;
    setFrame(f);
  }, []);

  // canvas
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View>({ zoom: 3, ox: 0, oy: 0, mirror: false });
  const [size, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const box = useMemo(() => extents(rig), [rig]);
  const zoom = useMemo(() => {
    if (zoomPref !== 'fit') return zoomPref;
    const pad = 56;
    return Math.max(
      1,
      Math.floor(Math.min((size.w - pad) / (box.r - box.l), (size.h - pad) / (box.b - box.t)) * 2) / 2,
    );
  }, [zoomPref, size, box]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !pages) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size.w * dpr) || canvas.height !== Math.round(size.h * dpr)) {
      canvas.width = Math.round(size.w * dpr);
      canvas.height = Math.round(size.h * dpr);
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BACKGROUNDS[bg];
    ctx.fillRect(0, 0, size.w, size.h);

    // centre the union of all frames; mirroring flips around the origin
    const cx = toggles.mirror ? -(box.l + box.r) / 2 : (box.l + box.r) / 2;
    const v: View = {
      zoom,
      ox: Math.round(size.w / 2 - cx * zoom),
      oy: Math.round(size.h / 2 - ((box.t + box.b) / 2) * zoom),
      mirror: toggles.mirror,
    };
    viewRef.current = v;

    const p = Math.min(pos.current, count - 1e-6);
    const f = Math.floor(p);
    const frac = toggles.smooth ? p - f : 0;
    const l = loop.current;

    if (toggles.grid) drawGrid(ctx, sprite, v);
    drawOrigin(ctx, v, size.w);
    if (toggles.sprite) drawSprite(ctx, pages, sprite, f, v, toggles.skeleton ? 0.9 : 1);

    if (toggles.boxes) {
      if (t.mask)
        drawBox(ctx, t.mask, v, 'rgba(120,220,255,0.75)', 'rgba(120,220,255,0.06)', 'collision mask');
      for (const e of t.events ?? [])
        if (e.box) {
          const on = f === e.frame;
          drawBox(
            ctx,
            e.box,
            v,
            on ? 'rgba(255,90,90,1)' : 'rgba(255,90,90,0.35)',
            on ? 'rgba(255,60,60,0.22)' : 'rgba(255,60,60,0.04)',
            on ? `${e.label} (frame ${e.frame})` : undefined,
          );
        }
    }

    if (toggles.skeleton) {
      const meta = rig.frameMeta?.[anim];
      if (toggles.onion) {
        const prev =
          f > 0
            ? poseOnLoop(rig, anim, f - 1, l)
            : t.mode === 'loop'
              ? poseOnLoop(rig, anim, count - 1, l - 1)
              : undefined;
        const next =
          f < count - 1
            ? poseOnLoop(rig, anim, f + 1, l)
            : t.mode === 'loop'
              ? poseOnLoop(rig, anim, 0, l + 1)
              : undefined;
        if (prev)
          drawSkeleton(ctx, skeleton, prev, viewProjector(v, sprite), {
            alpha: 0.4,
            tint: '#c58cff',
            joints: false,
          });
        if (next)
          drawSkeleton(ctx, skeleton, next, viewProjector(v, sprite), {
            alpha: 0.4,
            tint: '#5ef0c0',
            joints: false,
          });
      }
      let pose: Pose | undefined = poseOnLoop(rig, anim, f, l);
      if (pose && frac > 0) {
        const next =
          f < count - 1
            ? poseOnLoop(rig, anim, f + 1, l)
            : t.mode === 'loop'
              ? poseOnLoop(rig, anim, 0, l + 1)
              : undefined;
        if (next) pose = lerpPose(pose, next, frac);
      }
      if (pose)
        drawSkeleton(ctx, skeleton, pose, viewProjector(v, sprite), {
          labels: toggles.labels,
          meta: frac > 0 ? undefined : meta?.[f],
          highlight: hover?.joint ?? null,
        });
    }
  }, [pages, size, bg, zoom, box, toggles, count, sprite, t, rig, anim, skeleton, hover]);

  // animation loop: advance in game steps (30 Hz × image_speed), draw each display frame
  useEffect(() => {
    let raf = 0,
      last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playing) {
        pos.current += dt * STEP_HZ * t.speed * speed;
        const span = count + gapFrames(t);
        if (pos.current >= span) {
          pos.current %= span;
          loop.current++;
        }
        const f = Math.min(count - 1, Math.floor(pos.current));
        setFrame((old) => (old === f ? old : f));
        setLoopShown((old) => (old === loop.current ? old : loop.current));
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, t, count, draw]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const i = names.indexOf(anim);
      if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectAnim(names[(i + 1) % names.length]!);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectAnim(names[(i - 1 + names.length) % names.length]!);
      } else {
        const map: Record<string, keyof Toggles> = {
          o: 'onion',
          l: 'labels',
          g: 'grid',
          b: 'boxes',
          i: 'smooth',
          m: 'mirror',
          s: 'sprite',
          k: 'skeleton',
        };
        const k = map[e.key.toLowerCase()];
        if (k && !e.metaKey && !e.ctrlKey) flip(k);
      }
    };
    // Space on a focused button would also click it on key-up
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [anim, names, step, selectAnim]);

  const pose = poseOnLoop(rig, anim, frame, loopShown);
  const meta = rig.frameMeta?.[anim]?.[frame];
  const swapped = !!rig.alternate?.[anim] && loopShown % 2 === 1;

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = toSprite(viewRef.current, sprite, e.clientX - r.left, e.clientY - r.top);
    let joint: string | null = null,
      best = 6;
    for (const [id, p] of Object.entries(pose ?? {})) {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < best) {
        best = d;
        joint = id;
      }
    }
    setHover({ x, y, joint });
  };
  const copyRef = () => {
    if (!hover) return;
    const where = hover.joint
      ? `${hover.joint} (now at ${pose?.[hover.joint]?.join(', ')})`
      : `pixel (${Math.round(hover.x)}, ${Math.round(hover.y)})`;
    const text = `${rig.character} ${anim} frame ${frame}${swapped ? ' (alternate loop)' : ''}: ${where}`;
    // the clipboard API needs a secure context (localhost); on a LAN IP show the text instead
    if (navigator.clipboard)
      navigator.clipboard.writeText(text).then(
        () => setToast(`Copied: ${text}`),
        () => setToast(text),
      );
    else setToast(text);
  };
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const selectCharacter = (i: number) => {
    setCharIndex(i);
    setAnim(Object.keys(characters[i]!.rig.animations)[0]!);
    pos.current = 0;
    loop.current = 0;
    setFrame(0);
    setLoopShown(0);
  };

  return (
    <div className="rig">
      <aside className="side">
        <header>
          <h1>Rig review</h1>
          <select value={charIndex} onChange={(e) => selectCharacter(+e.target.value)}>
            {characters.map((c, i) => (
              <option key={c.id} value={i}>
                {c.label} · {frameCount(c)} frames
              </option>
            ))}
          </select>
          <p>{skeleton.label}</p>
        </header>
        <nav>
          {names.map((name) => {
            const s = assets.sprites[name]!;
            const n = issuesByAnim.get(name)?.length ?? 0;
            const tt = character.timing[name] ?? fallbackTiming;
            return (
              <button key={name} className={name === anim ? 'on' : ''} onClick={() => selectAnim(name)}>
                <span className="name">{short(name)}</span>
                <span className="meta">
                  {s.frames.length}f · {tt.speed}/step · {tt.mode}
                </span>
                {n > 0 && <span className="badge">{n}</span>}
              </button>
            );
          })}
        </nav>
        <section className="legend">
          <h2>Legend</h2>
          <div>
            <i style={{ background: sideColor.near }} /> near side (character's right, toward the camera)
          </div>
          <div>
            <i style={{ background: sideColor.far }} /> far side (behind the body)
          </div>
          <div>
            <i style={{ background: sideColor.center }} /> centre line
          </div>
          <div>
            <i className="hollow" /> inferred (hidden in the drawing, dashed)
          </div>
          <div>
            <i style={{ background: '#ff5a5a' }} /> hitbox (bright on its spawn frame)
          </div>
          <div>
            <i style={{ background: '#78dcff' }} /> collision mask
          </div>
        </section>
        <section className="keys">
          <h2>Keys</h2>
          <p>
            <kbd>Space</kbd> play · <kbd>←</kbd>
            <kbd>→</kbd> frame · <kbd>↑</kbd>
            <kbd>↓</kbd> animation
          </p>
          <p>
            <kbd>O</kbd> onion · <kbd>L</kbd> labels · <kbd>G</kbd> grid · <kbd>B</kbd> boxes · <kbd>I</kbd>{' '}
            interpolate · <kbd>M</kbd> mirror · <kbd>S</kbd> sprite · <kbd>K</kbd> skeleton
          </p>
          <p>
            Click the stage to copy a reference to the frame and the point under the cursor, for feedback.
          </p>
        </section>
      </aside>

      <main className="center">
        <div className="hud">
          <strong>{anim}</strong>
          <span>
            frame {frame} / {count - 1}
          </span>
          <span>loop {loopShown + 1}</span>
          {swapped && <span className="pill">legs swapped (alternate loop)</span>}
          {meta?.inferred && <span className="pill dim">inferred: {meta.inferred.join(', ')}</span>}
          {meta?.scale && (
            <span className="pill dim">
              squash:{' '}
              {Object.entries(meta.scale)
                .map(([k, [x, y]]) => `${k} ${x}×${y}`)
                .join(', ')}
            </span>
          )}
          {hover && (
            <span className="cursor">
              ({hover.x.toFixed(0)}, {hover.y.toFixed(0)}){hover.joint ? ` · ${hover.joint}` : ''}
            </span>
          )}
        </div>
        <div className="stage" ref={stageRef}>
          <canvas
            ref={canvasRef}
            style={{ width: size.w, height: size.h }}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onClick={copyRef}
          />
          {toast && <div className="toast">{toast}</div>}
        </div>
        <div className="transport">
          <button onClick={() => step(-1)} title="Previous frame (←)">
            ◀
          </button>
          <button className="play" onClick={() => setPlaying((p) => !p)} title="Play/pause (Space)">
            {playing ? 'Pause' : 'Play'}
          </button>
          <button onClick={() => step(1)} title="Next frame (→)">
            ▶
          </button>
          <div className="timeline">
            {Array.from({ length: count }, (_, i) => {
              const ev = t.events?.filter((e) => e.frame === i) ?? [];
              return (
                <button
                  key={i}
                  className={`cell${i === frame ? ' on' : ''}${issueFrames.has(i) ? ' warn' : ''}`}
                  onClick={() => seek(i)}
                  title={[
                    `frame ${i}`,
                    ...ev.map((e) => e.label),
                    issueFrames.has(i) ? 'bone check flagged' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  <span>{i}</span>
                  {ev.map((e) => (
                    <em key={e.label} className={e.kind} />
                  ))}
                </button>
              );
            })}
          </div>
        </div>
      </main>

      <aside className="panel">
        <section>
          <h2>View</h2>
          <div className="toggles">
            {(
              [
                ['sprite', 'Sprite'],
                ['skeleton', 'Skeleton'],
                ['labels', 'Joint names'],
                ['onion', 'Onion skin'],
                ['grid', 'Pixel grid'],
                ['boxes', 'Gameplay boxes'],
                ['smooth', 'Interpolate'],
                ['mirror', 'Facing left'],
              ] as [keyof Toggles, string][]
            ).map(([k, label]) => (
              <label key={k}>
                <input type="checkbox" checked={toggles[k]} onChange={() => flip(k)} /> {label}
              </label>
            ))}
          </div>
          <div className="row">
            <span>Speed</span>
            <div className="seg">
              {SPEEDS.map((s) => (
                <button key={s} className={s === speed ? 'on' : ''} onClick={() => setSpeed(s)}>
                  {s === 1 ? 'game' : `${s}×`}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <span>Zoom</span>
            <div className="seg">
              {(['fit', 2, 3, 4, 6] as const).map((z) => (
                <button key={z} className={z === zoomPref ? 'on' : ''} onClick={() => setZoomPref(z)}>
                  {z === 'fit' ? `fit ${zoom}×` : `${z}×`}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <span>Backdrop</span>
            <div className="seg">
              {(Object.keys(BACKGROUNDS) as Background[]).map((b) => (
                <button key={b} className={b === bg ? 'on' : ''} onClick={() => setBg(b)}>
                  {b}
                </button>
              ))}
            </div>
          </div>
        </section>

        {rig.notes?.[anim] && (
          <section>
            <h2>Notes</h2>
            <p className="note">{rig.notes[anim]}</p>
          </section>
        )}

        <section>
          <h2>Bones · frame {frame}</h2>
          <table className="bones">
            <thead>
              <tr>
                <th>bone</th>
                <th>px</th>
                <th>ref</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {stats.map(({ bone, rest }) => {
                const len = pose ? boneLength(pose, bone) : undefined;
                const flex = skeleton.flexible?.some((b) => boneKey(b) === boneKey(bone));
                const ratio = len !== undefined && rest ? len / rest : 0;
                const issue = animIssues.find((i) => i.frame === frame && boneKey(i.bone) === boneKey(bone));
                return (
                  <tr key={boneKey(bone)} className={issue ? issue.kind : flex ? 'flex' : ''}>
                    <td>
                      {bone[0]}→{bone[1]}
                    </td>
                    <td>{len?.toFixed(1) ?? '–'}</td>
                    <td>{flex ? 'free' : rest.toFixed(0)}</td>
                    <td className="bar">
                      {!flex && (
                        <span style={{ width: `${Math.min(100, (ratio / 1.6) * 100)}%` }}>
                          <b style={{ left: `${(1 / 1.6) * 100}%` }} />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="hint">
            Reference = typical longest projection (90th percentile, near and far pooled). Longer than 1.2× is
            flagged as stretched, shorter than 0.35× as nearly vanished. The mark on each bar is 1.0×.
          </p>
        </section>

        <section>
          <h2>Flags in {short(anim)}</h2>
          {animIssues.length === 0 ? (
            <p className="hint">No bone-length flags.</p>
          ) : (
            <ul className="issues">
              {animIssues.map((i) => (
                <li key={`${i.frame}${boneKey(i.bone)}`}>
                  <button onClick={() => seek(i.frame)}>
                    <span className="f">#{i.frame}</span>
                    <span>
                      {i.bone[0]}→{i.bone[1]}
                    </span>
                    <span className={i.kind}>
                      {i.kind} {i.ratio.toFixed(2)}×
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2>Points · frame {frame}</h2>
          <table className="points">
            <tbody>
              {skeleton.joints.map((j) => {
                const p = pose?.[j.id];
                return (
                  <tr key={j.id} className={hover?.joint === j.id ? 'hot' : ''}>
                    <td>
                      <i style={{ background: sideColor[j.side] }} />
                      {j.id}
                    </td>
                    <td>{p ? `${p[0]}, ${p[1]}` : 'hidden'}</td>
                    <td>{meta?.inferred?.includes(j.id) ? 'inferred' : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </aside>
    </div>
  );
}
