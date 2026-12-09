// The deploy's half of the performance gate: it says whether a commit may be deployed, and
// measures nothing. .github/workflows/deploy.yml runs it before it builds.
//
//   bun scripts/perf-deploy.ts [commit]      (needs GH_TOKEN, GITHUB_REPOSITORY; default HEAD)
//
// A commit may be deployed when `bun run perf:check` signed off what it ships: a commit with the
// commit status `performance` = `success` from a measurement holds the same files in `paths` of
// performance.json as the commit to deploy. The commits it looks at:
//   - the commit itself, and the ones before it along the first parents, as far as the checkout's
//     history goes (50 commits in the deploy)
//   - the head of the pull request that each of those merged: a squash puts a new commit on the
//     default branch, and the sign-off stays on the head
// So a commit that changes only documentation or concept art deploys on the sign-off before it,
// and a pull request merged while it was behind deploys on its own sign-off only when what it
// missed changed no file in `paths`. The workflow's own `Not needed` success on a pull request is
// no measurement and does not count.
import { $ } from 'bun';
import { NOT_NEEDED, STATUS_CONTEXT, loadConfig, performanceFiles } from './perf-status';

/** What the verdict needs to know of the repository and of GitHub. */
export interface World {
  /** The commit to deploy and the commits before it along the first parents, newest first. */
  history: string[];
  /** The files in `paths` that differ between another commit and the commit to deploy. */
  changedSince(commit: string): Promise<string[]>;
  /** The newest `performance` status of a commit, or null. */
  status(commit: string): Promise<{ state: string; description: string } | null>;
  /** The heads of the merged pull requests whose merge commit is this commit. */
  mergedHeads(commit: string): Promise<string[]>;
}

const short = (commit: string) => commit.slice(0, 9);
const list = (files: string[]) =>
  files
    .slice(0, 20)
    .map((f) => `  ${f}\n`)
    .join('') + (files.length > 20 ? `  and ${files.length - 20} more\n` : '');

/** Did a measurement sign the commit off? */
async function signedOff(commit: string, world: World): Promise<boolean> {
  const status = await world.status(commit);
  return status?.state === 'success' && status.description !== NOT_NEEDED;
}

/** May the newest commit of `world.history` be deployed? */
export async function verdict(world: World): Promise<{ ok: boolean; why: string }> {
  const head = world.history[0]!;
  const same = `${short(head)} holds the same files that can change performance`;
  /** The newest commit before `head` with other files, and a signed-off pull request head with other files. */
  let since: { commit: string; changed: string[] } | undefined;
  let behind: { commit: string; changed: string[] } | undefined;
  for (const commit of world.history) {
    const changed = await world.changedSince(commit);
    if (changed.length) {
      since ??= { commit, changed };
      continue;
    }
    if (await signedOff(commit, world))
      return {
        ok: true,
        why: commit === head ? `${short(head)} is signed off` : `${short(commit)} is signed off, and ${same}`,
      };
    for (const pull of await world.mergedHeads(commit)) {
      if (!(await signedOff(pull, world))) continue;
      const missed = await world.changedSince(pull);
      if (!missed.length)
        return {
          ok: true,
          why: `${short(pull)} is signed off (the head of the pull request merged as ${short(commit)}), and ${same}`,
        };
      behind ??= { commit: pull, changed: missed };
    }
  }
  const run = `Check out ${short(head)} and run \`bun run perf:check\`, then deploy again.`;
  const why = `Nothing signed off what ${short(head)} ships: no commit with the status \`${STATUS_CONTEXT}\` from a measurement holds the files that can change performance as it has them.\n`;
  if (behind)
    return {
      ok: false,
      why: `${why}The pull request's head ${short(behind.commit)} is signed off, but it was merged while behind, and ${short(head)} differs from it in:\n${list(behind.changed)}${run}`,
    };
  if (since)
    return { ok: false, why: `${why}Changed since ${short(since.commit)}:\n${list(since.changed)}${run}` };
  return {
    ok: false,
    why: `${why}None of the last ${world.history.length} commits has that status.\n${run}`,
  };
}

if (import.meta.main) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('usage: GITHUB_REPOSITORY=owner/name bun scripts/perf-deploy.ts [commit]');
  const root = new URL('..', import.meta.url).pathname;
  const git = (...args: string[]) => $`git ${args}`.cwd(root).nothrow().quiet();
  const lines = (text: string) => text.split('\n').filter(Boolean);
  const head = (await $`git rev-parse ${`${process.argv[2] ?? 'HEAD'}^{commit}`}`.cwd(root).text()).trim();
  const shallow = (await git('rev-parse', '--is-shallow-repository')).text().trim() === 'true';
  const { paths } = await loadConfig();
  const result = await verdict({
    history: lines(await $`git rev-list --first-parent -n 50 ${head}`.cwd(root).text()),
    // --no-renames: a file moved out of `paths` is a file that left the game, so both names count
    changedSince: async (commit) => {
      // the head of a squashed pull request is no ancestor of the default branch: get it
      if ((await git('cat-file', '-e', `${commit}^{commit}`)).exitCode)
        await git('fetch', '--quiet', ...(shallow ? ['--depth', '1'] : []), 'origin', commit);
      const diff = await git('diff', '--no-renames', '--name-only', commit, head);
      if (diff.exitCode) return [`(${short(commit)} could not be read: ${diff.stderr.toString().trim()})`];
      return performanceFiles(lines(diff.text()), paths);
    },
    status: async (commit) => {
      const [line] = lines(
        await $`gh api repos/${repo}/commits/${commit}/status --jq ${`.statuses[] | select(.context == "${STATUS_CONTEXT}") | "\\(.state)\\t\\(.description)"`}`.text(),
      );
      if (!line) return null;
      const [state, description] = line.split('\t');
      return { state: state!, description: description ?? '' };
    },
    mergedHeads: async (commit) =>
      lines(
        await $`gh api repos/${repo}/commits/${commit}/pulls --jq ${`.[] | select(.merged_at != null and .merge_commit_sha == "${commit}") | .head.sha`}`.text(),
      ),
  });
  console.log(`${result.ok ? 'May be deployed' : 'NOT to be deployed'}: ${result.why}`);
  process.exit(result.ok ? 0 : 1);
}
