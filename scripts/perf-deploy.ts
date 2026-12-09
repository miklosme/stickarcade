// The deploy's half of the performance gate: it says whether a commit may be deployed, and
// measures nothing. .github/workflows/deploy.yml runs it before it builds.
//
//   bun scripts/perf-deploy.ts [commit]      (needs GH_TOKEN, GITHUB_REPOSITORY; default HEAD)
//
// A commit may be deployed when `bun run perf:check` signed off what it ships. That is so when
// one of these has the commit status `performance` = `success` from a measurement:
//   - the commit itself
//   - the head of the pull request the commit merged, when both hold the same files (a squash
//     or a merge of a branch that was up to date): the measurement was of this tree
//   - a commit before it, when no commit since changed a file in `paths` of performance.json
//     (documentation, concept art): what the game ships is what was measured
// It walks back along the first parents, at most as far as the checkout's history goes, and stops
// at the first commit since which a file in `paths` changed. The workflow's own `Not needed`
// success on a pull request is no measurement and does not count.
import { $ } from 'bun';
import { NOT_NEEDED, STATUS_CONTEXT, loadConfig, performanceFiles } from './perf-status';

/** What the verdict needs to know of the repository and of GitHub. */
export interface World {
  /** The commit and the commits before it along the first parents, newest first. */
  history: string[];
  /** The files in `paths` that differ between an older commit and the commit to deploy. */
  changedSince(commit: string): Promise<string[]>;
  /** The newest `performance` status of a commit, or null. */
  status(commit: string): Promise<{ state: string; description: string } | null>;
  /** The heads of the merged pull requests whose merge commit is this commit. */
  mergedHeads(commit: string): Promise<string[]>;
  /** The id of the files a commit holds (its tree). */
  tree(commit: string): Promise<string>;
}

/** Why a commit counts as measured, or '' when it does not. */
export async function measured(commit: string, world: World): Promise<string> {
  const signed = async (c: string) => {
    const s = await world.status(c);
    return s?.state === 'success' && s.description !== NOT_NEEDED;
  };
  if (await signed(commit)) return `${commit.slice(0, 9)} is signed off`;
  for (const head of await world.mergedHeads(commit))
    if ((await world.tree(head)) === (await world.tree(commit)) && (await signed(head)))
      return `${commit.slice(0, 9)} holds the same files as ${head.slice(0, 9)}, the signed-off head of its pull request`;
  return '';
}

/** May the newest commit of `world.history` be deployed? */
export async function verdict(world: World): Promise<{ ok: boolean; why: string }> {
  const head = world.history[0]!;
  for (const commit of world.history) {
    const changed = await world.changedSince(commit);
    if (changed.length)
      return {
        ok: false,
        why:
          `No commit signed off what ${head.slice(0, 9)} ships. Since ${commit.slice(0, 9)} these files changed, and no ` +
          `commit after it has the status \`${STATUS_CONTEXT}\` from a measurement:\n` +
          changed
            .slice(0, 20)
            .map((f) => `  ${f}\n`)
            .join('') +
          `Check out ${head.slice(0, 9)} and run \`bun run perf:check\`, then deploy again.`,
      };
    const why = await measured(commit, world);
    if (why)
      return {
        ok: true,
        why: commit === head ? why : `${why}, and no commit since changed a file that can change performance`,
      };
  }
  return {
    ok: false,
    why:
      `None of the last ${world.history.length} commits has the status \`${STATUS_CONTEXT}\` from a measurement.\n` +
      `Check out ${head.slice(0, 9)} and run \`bun run perf:check\`, then deploy again.`,
  };
}

if (import.meta.main) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('usage: GITHUB_REPOSITORY=owner/name bun scripts/perf-deploy.ts [commit]');
  const root = new URL('..', import.meta.url).pathname;
  const head = (await $`git rev-parse ${process.argv[2] ?? 'HEAD'}`.cwd(root).text()).trim();
  const { paths } = await loadConfig();
  const lines = async (text: Promise<string>) => (await text).split('\n').filter(Boolean);
  const result = await verdict({
    history: await lines($`git rev-list --first-parent -n 50 ${head}`.cwd(root).text()),
    changedSince: async (commit) =>
      performanceFiles(await lines($`git diff --name-only ${commit} ${head}`.cwd(root).text()), paths),
    status: async (commit) => {
      const [line] = await lines(
        $`gh api repos/${repo}/commits/${commit}/status --jq ${`.statuses[] | select(.context == "${STATUS_CONTEXT}") | "\\(.state)\\t\\(.description)"`}`.text(),
      );
      if (!line) return null;
      const [state, description] = line.split('\t');
      return { state: state!, description: description ?? '' };
    },
    mergedHeads: (commit) =>
      lines(
        $`gh api repos/${repo}/commits/${commit}/pulls --jq ${`.[] | select(.merged_at != null and .merge_commit_sha == "${commit}") | .head.sha`}`.text(),
      ),
    tree: async (commit) =>
      (await $`gh api repos/${repo}/git/commits/${commit} --jq .tree.sha`.text()).trim(),
  });
  console.log(`${result.ok ? 'May be deployed' : 'NOT to be deployed'}: ${result.why}`);
  process.exit(result.ok ? 0 : 1);
}
