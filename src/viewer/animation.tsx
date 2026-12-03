// Plays a model's rig animations in the viewer: the model posed by the solver (src/anim/), the
// original sprite frame beside or under it, and the rig's joints at the depths the solver chose.
// Review only, like the rest of the viewer.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { bakeAnimation, clipTime, prepareModel, type BakedAnimation } from '../anim/clip';
import type { AnimatedModel } from '../anim/index';
import type { DepthMode } from '../anim/solve';
import { besideShift, restFrames } from '../anim/stage';
import { assets, assetUrl } from '../game/assets';
import { skeletonOf } from '../rig/character';
import { sideColor } from '../rig/skeletons';
import { STEP_HZ, type AnimTiming } from '../rig/timing';
import type { Assembly } from './assembly';

export type SpriteMode = 'off' | 'beside' | 'under';

export interface AnimationView {
  /** Blend between frames, as the game will; off shows each pose for a whole frame, like the sprite. */
  blend: boolean;
  sprite: SpriteMode;
  joints: boolean;
  depth: DepthMode;
  speed: number;
}
export const ANIMATION_DEFAULTS: AnimationView = {
  blend: true,
  sprite: 'beside',
  joints: false,
  depth: 'flat',
  speed: 1,
};

/** The playback clock, in frames. Lives in a ref: it changes on every display frame. */
export interface Playhead {
  position: number;
  loop: number;
}

const FALLBACK: AnimTiming = { speed: 0.5, mode: 'loop' };
export const timingOf = (model: AnimatedModel, name: string) => model.character.timing[name] ?? FALLBACK;
export const shortName = (name: string) => name.replace(/^s_[a-z]+_/, '');

/** Every animation of the model, solved and baked. Solving all of them takes a few milliseconds. */
export function useBaked(assembly: Assembly | undefined, model: AnimatedModel | undefined, depth: DepthMode) {
  return useMemo(() => {
    if (!assembly || !model) return undefined;
    const rest = prepareModel(assembly.root, model.spec);
    const baked: Record<string, BakedAnimation> = {};
    for (const name of Object.keys(model.character.rig.animations))
      baked[name] = bakeAnimation(model.character, rest, name, depth);
    return baked;
  }, [assembly, model, depth]);
}

const SPRITE_TINT = { beside: 0x15171c, under: 0xff2d78 } as const;

/** One quad that shows a sprite frame in model space, as a flat colour. */
function makeSpriteQuad() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(12, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(8, 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, tint: { value: new THREE.Color() } },
    vertexShader: `varying vec2 at;
      void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 at;
      void main() {
        if (texture2D(map, at).a < 0.5) discard;
        gl_FragColor = vec4(tint, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function useAtlas(model: AnimatedModel) {
  return useMemo(() => {
    const pages = new Map<number, THREE.Texture>();
    for (const name of Object.keys(model.character.rig.animations))
      for (const frame of assets.sprites[name]!.frames) {
        if (pages.has(frame.page)) continue;
        const texture = new THREE.TextureLoader().load(assetUrl(assets.pages[frame.page]!));
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        pages.set(frame.page, texture);
      }
    return pages;
  }, [model]);
}

interface StageProps {
  assembly: Assembly;
  model: AnimatedModel;
  /** The animation to show; undefined leaves the model in its rest pose. */
  animation: BakedAnimation | undefined;
  playing: boolean;
  view: AnimationView;
  playhead: RefObject<Playhead>;
  /** Called when the frame or the loop shown changes. */
  onFrame: (frame: number, loop: number) => void;
}

/** Inside the canvas: advances the clock, poses the model, and draws the sprite and the joints. */
export function AnimationStage({ assembly, model, animation, playing, view, playhead, onFrame }: StageProps) {
  const mixer = useMemo(() => new THREE.AnimationMixer(assembly.root), [assembly]);
  const atlas = useAtlas(model);
  useEffect(() => () => atlas.forEach((texture) => texture.dispose()), [atlas]);
  const quad = useMemo(makeSpriteQuad, []);
  useEffect(
    () => () => {
      quad.geometry.dispose();
      quad.material.dispose();
    },
    [quad],
  );

  const skeleton = animation && skeletonOf(model.character, animation.name);
  const overlay = useMemo(() => {
    if (!skeleton) return undefined;
    const side = new Map(skeleton.joints.map((j) => [j.id, j.side]));
    const colours = (ids: string[]) =>
      new THREE.Float32BufferAttribute(
        ids.flatMap((id) => new THREE.Color(sideColor[side.get(id) ?? 'center']).toArray()),
        3,
      );
    const boneEnds = skeleton.bones.flat();
    const jointIds = skeleton.joints.map((j) => j.id);
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry()
        .setAttribute('position', new THREE.Float32BufferAttribute(boneEnds.length * 3, 3))
        .setAttribute('color', colours(boneEnds)),
      new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }),
    );
    const points = new THREE.Points(
      new THREE.BufferGeometry()
        .setAttribute('position', new THREE.Float32BufferAttribute(jointIds.length * 3, 3))
        .setAttribute('color', colours(jointIds)),
      new THREE.PointsMaterial({
        size: 7,
        sizeAttenuation: false,
        vertexColors: true,
        depthTest: false,
        transparent: true,
      }),
    );
    const group = new THREE.Group();
    for (const o of [lines, points]) {
      o.renderOrder = 30;
      o.frustumCulled = false;
      group.add(o);
    }
    return { group, lines, points, boneEnds, jointIds };
  }, [skeleton]);
  useEffect(
    () => () => {
      for (const o of overlay ? [overlay.lines, overlay.points] : []) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [overlay],
  );

  // One action at a time. Stopping it puts the model back in its rest pose.
  const action = useRef<THREE.AnimationAction | null>(null);
  useEffect(() => {
    if (!animation) return;
    const started = mixer.clipAction(animation.clip).play();
    action.current = started;
    return () => {
      started.stop();
      mixer.uncacheClip(animation.clip);
      action.current = null;
    };
  }, [mixer, animation]);

  const shown = useRef({ frame: -1, loop: -1 });
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    if (!animation || !action.current) return;
    const head = playhead.current;
    const timing = timingOf(model, animation.name);
    const { count } = animation;
    if (playing) {
      head.position += Math.min(0.1, delta) * STEP_HZ * timing.speed * view.speed;
      const span = count + restFrames(timing);
      if (head.position >= span) {
        head.position %= span;
        head.loop++;
      }
    }
    const position = Math.min(head.position, count - 1e-6);
    const frame = Math.floor(position);
    if (shown.current.frame !== frame || shown.current.loop !== head.loop) {
      shown.current = { frame, loop: head.loop };
      onFrame(frame, head.loop);
    }

    // The engine owns the frame; the mixer only poses the model for it.
    const shownAt = view.blend ? position : frame;
    action.current.time = clipTime(animation, shownAt, head.loop);
    mixer.update(0);

    const sprite = assets.sprites[animation.name]!;
    const region = sprite.frames[frame]!;
    quad.visible = view.sprite !== 'off';
    if (quad.visible) {
      const under = view.sprite === 'under';
      const left = -sprite.originX + (under ? 0 : besideShift(animation)),
        top = sprite.originY;
      const corners = quad.geometry.attributes.position as THREE.BufferAttribute,
        uv = quad.geometry.attributes.uv as THREE.BufferAttribute;
      const size = assets.atlasSize;
      [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ].forEach(([u, v], i) => {
        corners.setXYZ(i, left + u! * region.w, top - v! * region.h, 0);
        uv.setXY(i, (region.x + u! * region.w) / size, 1 - (region.y + v! * region.h) / size);
      });
      corners.needsUpdate = true;
      uv.needsUpdate = true;
      const material = quad.material;
      material.uniforms.map!.value = atlas.get(region.page) ?? null;
      (material.uniforms.tint!.value as THREE.Color).setHex(SPRITE_TINT[view.sprite as 'beside' | 'under']);
      // Under the model: in the game plane, drawn first and never in front of anything.
      material.depthTest = !under;
      material.depthWrite = !under;
      quad.renderOrder = under ? -1 : 0;
    }

    if (overlay) {
      overlay.group.visible = view.joints;
      if (view.joints) {
        const index = Math.floor(clipTime(animation, frame, head.loop));
        const a = animation.poses[index]!,
          b = animation.poses[(index + 1) % animation.poses.length]!;
        const last = timing.mode !== 'loop' && frame === count - 1;
        const t = last ? 0 : shownAt - frame;
        const write = (ids: string[], attribute: THREE.BufferAttribute) => {
          ids.forEach((id, i) => {
            const p = a.joints[id],
              q = b.joints[id];
            if (p && q) at.lerpVectors(p, q, t);
            attribute.setXYZ(i, at.x, at.y, at.z);
          });
          attribute.needsUpdate = true;
        };
        write(overlay.boneEnds, overlay.lines.geometry.attributes.position as THREE.BufferAttribute);
        write(overlay.jointIds, overlay.points.geometry.attributes.position as THREE.BufferAttribute);
      }
    }
  });

  if (!animation) return null;
  return (
    <>
      <primitive object={quad} />
      {overlay && <primitive object={overlay.group} />}
    </>
  );
}

interface PanelProps {
  model: AnimatedModel;
  baked: Record<string, BakedAnimation>;
  /** The animation shown, or null for the rest pose. */
  name: string | null;
  select: (name: string | null) => void;
  playing: boolean;
  setPlaying: (playing: boolean) => void;
  frame: number;
  loop: number;
  step: (by: number) => void;
  seek: (frame: number) => void;
  view: AnimationView;
  setView: (patch: Partial<AnimationView>) => void;
}

const SPEEDS = [1, 0.5, 0.25, 0.1];

function Choice<T extends string | number>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string, string?])[];
  set: (value: T) => void;
}) {
  return (
    <div className="anim-row">
      <span>{props.label}</span>
      <span className="segmented">
        {props.options.map(([value, label, hint]) => (
          <button
            key={value}
            aria-pressed={value === props.value}
            onClick={() => props.set(value)}
            title={hint}
          >
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}

/** The animation controls, in the viewer's side panel. */
export function AnimationPanel(props: PanelProps) {
  const { model, baked, name, frame, loop, view, setView } = props;
  const animation = name ? baked[name] : undefined;
  const timing = name ? timingOf(model, name) : FALLBACK;
  const pose = animation?.poses[(loop % animation.loops) * animation.count + frame];
  return (
    <section className="anim">
      <h2>Animation</h2>
      <div className="anim-list">
        <button className="chip" aria-pressed={!name} onClick={() => props.select(null)}>
          Rest pose
        </button>
        {Object.values(baked).map((a) => (
          <button
            key={a.name}
            className="chip"
            aria-pressed={a.name === name}
            onClick={() => props.select(a.name)}
            title={`${a.name} · ${a.count} frames · ${timingOf(model, a.name).speed} per step`}
          >
            {shortName(a.name)}
          </button>
        ))}
      </div>
      {animation && (
        <>
          <div className="anim-transport">
            <button className="chip" onClick={() => props.step(-1)} title="Previous frame (←)">
              ◀
            </button>
            <button className="chip" onClick={() => props.setPlaying(!props.playing)} title="Space">
              {props.playing ? 'Pause' : 'Play'}
            </button>
            <button className="chip" onClick={() => props.step(1)} title="Next frame (→)">
              ▶
            </button>
            <code>
              frame {frame} / {animation.count - 1}
              {animation.loops > 1 && loop % 2 === 1 ? ' · legs swapped' : ''}
            </code>
          </div>
          <div className="anim-timeline">
            {Array.from({ length: animation.count }, (_, i) => {
              const events = timing.events?.filter((e) => e.frame === i) ?? [];
              return (
                <button
                  key={i}
                  aria-current={i === frame}
                  data-hit={events.some((e) => e.kind === 'hit')}
                  onClick={() => props.seek(i)}
                  title={[`frame ${i}`, ...events.map((e) => e.label)].join(' · ')}
                >
                  {i}
                </button>
              );
            })}
          </div>
          <Choice
            label="Speed"
            value={view.speed}
            set={(speed) => setView({ speed })}
            options={SPEEDS.map((s) => [s, s === 1 ? 'game' : `${s}×`] as const)}
          />
          <Choice
            label="Between frames"
            value={view.blend ? 'blend' : 'step'}
            set={(v) => setView({ blend: v === 'blend' })}
            options={[
              ['blend', 'Blend', 'I · blends each pose into the next, as the game will'],
              ['step', 'Step', 'I · holds each pose for its whole frame, as the sprite does'],
            ]}
          />
          <Choice
            label="Sprite"
            value={view.sprite}
            set={(sprite) => setView({ sprite })}
            options={[
              ['beside', 'Beside'],
              ['under', 'Under', 'In the game plane, in pink: it shows wherever the model does not cover it'],
              ['off', 'Off'],
            ]}
          />
          <Choice
            label="Short limbs"
            value={view.depth}
            set={(depth) => setView({ depth })}
            options={[
              [
                'flat',
                'Squash',
                'A limb drawn shorter than the model’s is squashed; every joint keeps its depth',
              ],
              [
                'foreshorten',
                'Lean',
                'A limb drawn shorter keeps its length and leans toward or away from the camera',
              ],
            ]}
          />
          <div className="anim-row">
            <span>Rig joints</span>
            <button
              className="chip"
              aria-pressed={view.joints}
              onClick={() => setView({ joints: !view.joints })}
              title="J · the rig’s joints at the depths the solver chose"
            >
              {view.joints ? 'Shown' : 'Hidden'}
            </button>
          </div>
          {pose && (
            <table className="anim-lengths">
              <thead>
                <tr>
                  <th>part · frame {frame}</th>
                  <th>length</th>
                  <th>depth of its end</th>
                </tr>
              </thead>
              <tbody>
                {model.spec.bones.map((bone) => {
                  const stretch = pose.parts[bone.part]!.stretch;
                  const far = stretch > 1.25 || stretch < 0.75;
                  return (
                    <tr key={bone.part} data-far={far}>
                      <td>{bone.part}</td>
                      <td>{stretch.toFixed(2)}×</td>
                      <td>{(pose.joints[bone.to]?.z ?? 0).toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="hint">
            Seen from the game view the model passes through the rig’s points on every frame, in both settings
            of “Short limbs”. Length is the part’s length on this frame against the model’s; depth is toward
            the camera, in sprite px.
          </p>
        </>
      )}
    </section>
  );
}
