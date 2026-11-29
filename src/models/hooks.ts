// Loading and building models for a view.
import { useEffect, useState } from 'react';
import type * as THREE from 'three';
import { loadPages } from './helpers';
import { loadModel } from './registry';
import { prepare } from './scene';
import type { Model, ModelMeta } from './types';

export interface Loaded {
  meta: ModelMeta;
  model?: Model;
  /** Why the model's file could not be loaded. */
  error?: string;
}

const message = (e: unknown) => (e instanceof Error ? (e.stack ?? e.message) : String(e));

/** Load each model's code; a file that fails only fails its own entry. */
export function useModels(metas: ModelMeta[]): Loaded[] {
  const [loaded, setLoaded] = useState<Loaded[]>(() => metas.map((meta) => ({ meta })));
  useEffect(() => {
    let live = true;
    setLoaded(metas.map((meta) => ({ meta })));
    metas.forEach((meta, i) => {
      loadModel(meta).then(
        (model) => live && setLoaded((l) => l.map((x, j) => (j === i ? { meta, model } : x))),
        (e) => live && setLoaded((l) => l.map((x, j) => (j === i ? { meta, error: message(e) } : x))),
      );
    });
    return () => {
      live = false;
    };
  }, [metas]);
  return loaded;
}

export function usePages() {
  const [pages, setPages] = useState<HTMLImageElement[] | null>(null);
  useEffect(() => {
    let live = true;
    loadPages().then((p) => live && setPages(p), console.error);
    return () => {
      live = false;
    };
  }, []);
  return pages;
}

/** Build a copy of the model for one canvas. */
export function build(
  model: Model,
): { object: THREE.Object3D; error?: undefined } | { object?: undefined; error: string } {
  try {
    const object = model.build();
    if (!object || !(object as THREE.Object3D).isObject3D)
      throw new Error('build() did not return an Object3D');
    return { object: prepare(object) };
  } catch (e) {
    return { error: message(e) };
  }
}
