import { expect, test } from 'bun:test';
import { Scoreboard, type StorageLike } from './game/scores';
import { GLOBAL_SCORE_KEY, loadGlobalScores } from './global-scores';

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
const URL = 'https://gist.githubusercontent.com/u/abc/raw/scoreboard.json';
const respond = (body: unknown, ok = true) =>
  (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;

test('without an address nothing is fetched', async () => {
  const board = new Scoreboard();
  let called = false;
  await loadGlobalScores(board, {
    url: '',
    fetch: (async () => {
      called = true;
      return new Response('[]');
    }) as unknown as typeof fetch,
  });
  expect(called).toBe(false);
  expect(board.global).toEqual([]);
});

test('a fetched board is checked, shown and cached', async () => {
  const board = new Scoreboard();
  const storage = new MemoryStorage();
  let asked: RequestInit | undefined;
  await loadGlobalScores(board, {
    url: URL,
    storage,
    fetch: (async (_: string, init?: RequestInit) => {
      asked = init;
      return new Response(JSON.stringify([{ name: 'Ada', score: 5000 }, { name: 'Bad', score: -1 }]));
    }) as unknown as typeof fetch,
  });
  expect(asked?.cache).toBe('no-cache');
  expect(board.global).toEqual([{ name: 'Ada', score: 5000 }]);
  expect(JSON.parse(storage.getItem(GLOBAL_SCORE_KEY)!)).toEqual([{ name: 'Ada', score: 5000 }]);
});

test('the cached board shows when the fetch fails', async () => {
  const storage = new MemoryStorage();
  storage.setItem(GLOBAL_SCORE_KEY, JSON.stringify([{ name: 'Old', score: 700 }]));
  const failing = new Scoreboard();
  await loadGlobalScores(failing, {
    url: URL,
    storage,
    fetch: (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch,
  });
  expect(failing.global).toEqual([{ name: 'Old', score: 700 }]);
  const erroring = new Scoreboard();
  await loadGlobalScores(erroring, { url: URL, storage, fetch: respond({}, false) });
  expect(erroring.global).toEqual([{ name: 'Old', score: 700 }]);
});

test('corrupt or blocked storage never stops the board', async () => {
  const board = new Scoreboard();
  const blocked: StorageLike = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
  await loadGlobalScores(board, { url: URL, storage: blocked, fetch: respond([{ name: 'A', score: 1 }]) });
  expect(board.global).toEqual([{ name: 'A', score: 1 }]);
});
