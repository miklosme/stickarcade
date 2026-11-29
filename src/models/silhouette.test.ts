import { expect, test } from 'bun:test';
import { compareMasks, fillHoles } from './silhouette';

const mask = (rows: string[]) => Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0));

test('identical masks match fully', () => {
  const m = mask(['.....', '.###.', '.###.', '.....']);
  const r = compareMasks(m, m, 5, 4);
  expect(r.iou).toBe(1);
  expect(r.covered).toBe(1);
  expect(r.inside).toBe(1);
  expect(r.spriteBox).toEqual({ left: 1, right: 3, top: 1, bottom: 2 });
});

test('a one pixel shift costs overlap but stays within the 1 px slack', () => {
  const a = mask(['......', '.##...', '.##...', '......']);
  const b = mask(['......', '..##..', '..##..', '......']);
  const r = compareMasks(a, b, 6, 4);
  expect(r.iou).toBeCloseTo(2 / 6);
  expect(r.covered).toBe(1);
  expect(r.inside).toBe(1);
  expect(r.modelBox).toEqual({ left: 2, right: 3, top: 1, bottom: 2 });
});

test('enclosed holes are filled, openings to the border are not', () => {
  const ring = mask(['.....', '.###.', '.#.#.', '.###.', '.....']);
  expect([...fillHoles(ring, 5, 5)].join('')).toBe('0000001110011100111000000');
  // The gap between two legs reaches the bottom edge, so it stays empty.
  const legs = mask(['.###.', '.#.#.', '.#.#.']);
  expect([...fillHoles(legs, 5, 3)].join('')).toBe('011100101001010');
  // A ring head against a solid head: full outline match, partial exact overlap.
  const disc = mask(['.....', '.###.', '.###.', '.###.', '.....']);
  const r = compareMasks(ring, disc, 5, 5);
  expect(r.filledIou).toBe(1);
  expect(r.iou).toBeCloseTo(8 / 9);
});
