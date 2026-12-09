import { expect, test } from 'bun:test';
import { verdict, type World } from './perf-deploy';
import { NOT_NEEDED } from './perf-status';

type Status = { state: string; description: string };
const success: Status = {
  state: 'success',
  description: '45 metrics within their limits (bun run perf:check)',
};

/**
 * A history, newest first: for each commit the files in `paths` it changed, its status and the
 * heads of the pull requests it merged. `heads` are those heads: their status and the files in
 * `paths` in which they differ from the newest commit.
 */
function world(
  commits: { id: string; changes?: string[]; status?: Status; mergedHeads?: string[] }[],
  heads: Record<string, { status?: Status; differs?: string[] }> = {},
): World {
  return {
    history: commits.map((c) => c.id),
    changedSince: async (id) =>
      heads[id]
        ? (heads[id].differs ?? [])
        : // a file changed and changed back is the same file again
          commits
            .slice(
              0,
              commits.findIndex((c) => c.id === id),
            )
            .flatMap((c) => c.changes ?? [])
            .filter((f, _, all) => all.filter((g) => g === f).length % 2 === 1),
    status: async (id) => (heads[id] ?? commits.find((c) => c.id === id))?.status ?? null,
    mergedHeads: async (id) => commits.find((c) => c.id === id)?.mergedHeads ?? [],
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
  expect(no.why).toContain('Changed since a');
  expect(no.why).toContain('src/App.tsx');
});

test('a failed check does not sign a commit off', async () => {
  const failure = { state: 'failure', description: '1 of 45 metrics fail' };
  expect((await verdict(world([{ id: 'a', changes: ['src/App.tsx'], status: failure }]))).ok).toBe(false);
});

test('commits that change no file of the game ride on the sign-off before them', async () => {
  const yes = await verdict(
    world([{ id: 'c' }, { id: 'b' }, { id: 'a', changes: ['src/App.tsx'], status: success }]),
  );
  expect(yes.ok).toBe(true);
  expect(yes.why).toContain('a is signed off, and c holds the same files');
});

test('a change taken back ships what was signed off before it', async () => {
  const history = [
    { id: 'c', changes: ['src/App.tsx'] },
    { id: 'b', changes: ['src/App.tsx'] },
    { id: 'a', status: success },
  ];
  expect((await verdict(world(history))).ok).toBe(true);
});

test("the workflow's `Not needed` on a pull request is no measurement", async () => {
  const notNeeded = { state: 'success', description: NOT_NEEDED };
  // the documentation commit says "not needed", and the commit before it changed the game unsigned
  const history = [
    { id: 'c', status: notNeeded },
    { id: 'b', changes: ['src/App.tsx'] },
    { id: 'a', status: success },
  ];
  expect((await verdict(world(history))).ok).toBe(false);
  // and its head does not sign a merge off either
  const merge = [
    { id: 'm', changes: ['src/App.tsx'], mergedHeads: ['h'] },
    { id: 'a', status: success },
  ];
  expect((await verdict(world(merge, { h: { status: notNeeded } }))).ok).toBe(false);
});

test('a squash merge is signed off by the head of its pull request', async () => {
  const merge = [{ id: 'm', changes: ['src/App.tsx'], mergedHeads: ['h'] }, { id: 'a' }];
  const yes = await verdict(world(merge, { h: { status: success } }));
  expect(yes.ok).toBe(true);
  expect(yes.why).toContain('h is signed off');
  // the head was never measured
  expect((await verdict(world(merge, { h: {} }))).ok).toBe(false);
});

test('a pull request merged while behind keeps its sign-off only when it missed no file of the game', async () => {
  const merge = [
    { id: 'm', changes: ['src/App.tsx'], mergedHeads: ['h'] },
    { id: 'a', changes: ['src/game/cast.ts'] },
  ];
  // what it missed was documentation: the head and the merge hold the same game
  expect((await verdict(world(merge, { h: { status: success, differs: [] } }))).ok).toBe(true);
  // it missed a change of the game: nobody measured the two together
  const no = await verdict(world(merge, { h: { status: success, differs: ['src/game/cast.ts'] } }));
  expect(no.ok).toBe(false);
  expect(no.why).toContain('merged while behind');
  expect(no.why).toContain('src/game/cast.ts');
});

test('a history without any sign-off may not be deployed', async () => {
  const no = await verdict(world([{ id: 'b' }, { id: 'a' }]));
  expect(no.ok).toBe(false);
  expect(no.why).toContain('None of the last 2 commits');
});
