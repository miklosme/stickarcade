import { expect, test } from 'bun:test';
import { parseScores, Scoreboard, type Score, type StorageLike } from './scores';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

const names = (scores: Score[]) => scores.map((s) => `${s.name}:${s.score}`);

test('without a global board, the shown board is the local one', () => {
  const board = new Scoreboard(new MemoryStorage());
  board.add('Ada', 500);
  expect(board.shown).toBe(board.entries);
});

test('the shown board merges both boards, best 10, without changing the local one', () => {
  const board = new Scoreboard(new MemoryStorage());
  board.add('Ada', 500);
  board.add('Bob', 2000);
  const local = [...board.entries];
  board.setGlobal(
    Array.from({ length: 10 }, (_, i) => ({ name: `G${i}`, score: 3000 - i * 100 })),
  );
  expect(names(board.shown)).toEqual([
    'G0:3000', 'G1:2900', 'G2:2800', 'G3:2700', 'G4:2600',
    'G5:2500', 'G6:2400', 'G7:2300', 'G8:2200', 'G9:2100',
  ]);
  // the local board, the one that is saved, is unchanged
  expect(board.entries).toEqual(local);
  expect(board.entries[0]!.score).toBe(2000);
});

test("the player's own approved run is shown once, as the local entry that keeps the highlight", () => {
  const board = new Scoreboard(new MemoryStorage());
  // a name longer than the score column, as the prompt allows
  const ada = 'Ada the Unbeatable Kicker of Sheep';
  board.add(ada, 4400);
  const latest = board.latest!;
  // through the parser, as the Gist's board is
  board.setGlobal(
    parseScores([
      { name: ada, score: 4400 },
      { name: 'Cy', score: 9000 },
    ]),
  );
  const shown = board.shown;
  expect(names(shown).slice(0, 2)).toEqual(['Cy:9000', `${ada}:4400`]);
  expect(shown.filter((s) => s.name === ada)).toHaveLength(1);
  expect(shown[1]).toBe(latest);
  // empty slots fill the rest of the board
  expect(shown).toHaveLength(10);
  expect(shown.slice(2).every((s) => s.name === '<nobody>' && s.score === 0)).toBe(true);
});

test('on equal scores the local entry comes first', () => {
  const board = new Scoreboard(new MemoryStorage());
  board.add('Me', 1000);
  board.setGlobal([{ name: 'You', score: 1000 }]);
  expect(names(board.shown).slice(0, 2)).toEqual(['Me:1000', 'You:1000']);
});

test('parseScores keeps only valid entries, cleans names and keeps the best 10', () => {
  expect(parseScores(null)).toEqual([]);
  expect(parseScores({ name: 'A', score: 1 })).toEqual([]);
  const raw = [
    { name: 'Low', score: 100 },
    { name: '  Spaced  ', score: 300 },
    { name: 'Ctrl\u0000\u001b\nName', score: 200 },
    { name: 'A'.repeat(100), score: 250 },
    { name: '', score: 900 },
    { name: '   ', score: 900 },
    { name: 'Zero', score: 0 },
    { name: 'Neg', score: -5 },
    { name: 'Frac', score: 1.5 },
    { name: 'Str', score: '500' },
    { name: 5, score: 500 },
    null,
    'x',
    ...Array.from({ length: 8 }, (_, i) => ({ name: `F${i}`, score: 50 + i })),
  ];
  const parsed = parseScores(raw);
  expect(parsed).toHaveLength(10);
  expect(parsed.slice(0, 4)).toEqual([
    { name: 'Spaced', score: 300 },
    { name: 'A'.repeat(80), score: 250 },
    { name: 'CtrlName', score: 200 },
    { name: 'Low', score: 100 },
  ]);
  expect(parsed.at(-1)).toEqual({ name: 'F2', score: 52 });
});
