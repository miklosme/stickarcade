// Every model the preview can show. A model's code is loaded on demand, so a
// broken file only breaks its own view.
import type { Model, ModelMeta, ModelSource } from './types';

export const models: ModelMeta[] = [
  {
    id: 'stickman',
    label: 'Stickman (player)',
    sprite: 's_stickman_stand',
    frame: 0,
    spriteTint: 0x000000,
    references: ['03-objects/stickman.webp', '05-sheets/turnaround-stickman.webp'],
  },
  {
    id: 'warrior',
    label: 'Warrior',
    sprite: 's_skeleton_stand',
    frame: 0,
    references: [
      '03-objects/warrior.webp',
      '05-sheets/turnaround-warrior.webp',
      '06-charsheets/charsheet-warrior.webp',
    ],
  },
  {
    id: 'octopus',
    label: 'Octopus',
    sprite: 's_oct_stand',
    frame: 0,
    references: ['03-objects/octopus.webp', '05-sheets/turnaround-octopus.webp'],
  },
  {
    id: 'bean',
    label: 'Bean',
    sprite: 's_bean_stand',
    frame: 0,
    references: ['03-objects/bean.webp', '05-sheets/turnaround-bean.webp'],
  },
];

export const referenceUrl = (path: string) => `${import.meta.env.BASE_URL}concept-art/renders/${path}`;

const sources = import.meta.glob<{ default: ModelSource }>('./creatures/*.ts');

export async function loadModel(meta: ModelMeta): Promise<Model> {
  const load = sources[`./creatures/${meta.id}.ts`];
  if (!load) throw new Error(`src/models/creatures/${meta.id}.ts does not exist`);
  const source = (await load()).default;
  if (!source || typeof source.build !== 'function')
    throw new Error(`src/models/creatures/${meta.id}.ts must default-export a ModelSource`);
  return { ...meta, ...source };
}

// A model file changed: reload, so every view rebuilds from the new code. The
// preview keeps its state (model, toggles, camera) across the reload.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());
