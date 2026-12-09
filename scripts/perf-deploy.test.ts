import { expect, test } from 'bun:test';
import { verdict, type World } from './perf-deploy';
import { NOT_NEEDED } from './perf-status';

const success = { state: 'success', description: '45 metrics within their limits (bun run perf:check)' };

/** A history, newest first: for each commit the perf files it changed and what GitHub knows of it. */
function world(
  commits: {
    id: string;
    changes?: string[];
    status?: { state: string; description: string };
    mergedHeads?: string[];
    tree?: string;
  }[],
  others: Record<string, { status?: { state: string; description: string }; tree?: string }> = {},
): World {
  const find = (id: string) => commits.find((c) => c.id === id) ?? others[id];
  return {
    history: commits.map((c) => c.id),
    changedSince: async (id) =>
      commits
        .slice(
          0,
          commits.findIndex((c) => c.id === id),
        )
        .flatMap((c) => c.changes ?? []),
    status: async (id) => find(id)?.status ?? null,
    mergedHeads: async (id) => commits.find((c) => c.id === id)?.mergedHeads ?? [],
    tree: async (id) => find(id)?.tree ?? id,
  };
}

test('a signed-off commit may be deployed, and an unsigned one that changed the game may not', async () => {
  expect((await verdict(world([{ id: 'a', changes: ['src/App.tsx'], status: success }]))).ok).toBe(true);
  const no = await verdict(
    world([
      { id: 'b', changes: ['src/App.tsx'] },
      { id: 'a', status: success },
    ]),
  );
  expect(no.ok).toBe(false);
  expect(no.why).toContain('src/App.tsx');
});

test('a failed check, or the newest status being a failure, does not sign a commit off', async () => {
  const failure = { state: 'failure', description: '1 of 45 metrics fail' };
  expect((await verdict(world([{ id: 'a', changes: ['src/App.tsx'], status: failure }]))).ok).toBe(false);
});

test('commits that change no file of the game ride on the sign-off before them', async () => {
  const yes = await verdict(
    world([{ id: 'c' }, { id: 'b' }, { id: 'a', changes: ['src/App.tsx'], status: success }]),
  );
  expect(yes.ok).toBe(true);
  expect(yes.why).toContain('no commit since changed');
});

test("the workflow's `Not needed` on a pull request is no measurement", async () => {
  const notNeeded = { state: 'success', description: NOT_NEEDED };
  // the docs commit says "not needed", and the commit before it changed the game without a sign-off
  const no = await verdict(
    world([
      { id: 'c', status: notNeeded },
      { id: 'b', changes: ['src/App.tsx'] },
      { id: 'a', status: success },
    ]),
  );
  expect(no.ok).toBe(false);
});

test('a squash merge is signed off by the head of its pull request when both hold the same files', async () => {
  const merge = { id: 'm', changes: ['src/App.tsx'], mergedHeads: ['h'], tree: 't1' };
  expect((await verdict(world([merge, { id: 'a' }], { h: { status: success, tree: 't1' } }))).ok).toBe(true);
  // merged while behind master: the merge holds other files than the head that was measured
  expect((await verdict(world([merge, { id: 'a' }], { h: { status: success, tree: 't2' } }))).ok).toBe(false);
  // the head was never measured
  expect((await verdict(world([merge, { id: 'a' }], { h: { tree: 't1' } }))).ok).toBe(false);
});

test('a history without any sign-off may not be deployed', async () => {
  expect((await verdict(world([{ id: 'b' }, { id: 'a' }]))).ok).toBe(false);
});
