// The GitHub half of the performance gate: it says whether a pull request needs the performance
// check, and measures nothing. .github/workflows/performance.yml runs it on every pull request.
//
//   bun scripts/perf-gate.ts <pull request number> <head sha>      (needs GH_TOKEN, GITHUB_REPOSITORY)
//   bun scripts/perf-gate.ts <pull request number> <head sha> --dry-run     say it, post nothing
//
// The check itself, `bun run perf:check`, needs a GPU and repeatable timings, so it runs on the
// developer's machine and signs the commit off with the commit status `performance`. That status
// is the required check of the default branch. This script writes it for the commits that need no
// measurement:
//   - no changed file matches `paths` in performance.json: `success`, nothing to measure
//   - one does, and the commit has no status yet: `pending`, until `bun run perf:check` signs it off
// A status that is already there (a sign-off that came before this run) is left alone.
import { STATUS_CONTEXT, latestStatus, loadConfig, performanceFiles, postStatus } from './perf-status';
import { $ } from 'bun';

if (import.meta.main) {
  const [pr, sha, flag] = process.argv.slice(2);
  const post: typeof postStatus = flag === '--dry-run' ? async () => {} : postStatus;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!pr || !sha || !repo)
    throw new Error('usage: bun scripts/perf-gate.ts <pull request number> <head sha>');
  const changed = (
    await $`gh api repos/${repo}/pulls/${pr}/files --paginate --jq ${'.[] | .filename, (.previous_filename // empty)'}`.text()
  )
    .split('\n')
    .filter(Boolean);
  const hits = performanceFiles(changed, (await loadConfig()).paths);
  const before = await latestStatus(repo, sha);
  console.log(`${changed.length} changed files, ${hits.length} of them can change performance`);
  for (const f of hits.slice(0, 50)) console.log(`  ${f}`);
  if (before && before.state !== 'pending') {
    console.log(`${STATUS_CONTEXT} is already ${before.state} on ${sha}: ${before.description}`);
  } else if (!hits.length) {
    await post(repo, sha, 'success', 'Not needed: no changed file can change performance');
    console.log(`${STATUS_CONTEXT} = success: nothing to measure`);
  } else if (!before) {
    await post(repo, sha, 'pending', 'Waiting for `bun run perf:check` on this commit');
    console.log(`${STATUS_CONTEXT} = pending: run \`bun run perf:check\` on ${sha}`);
  } else {
    console.log(`${STATUS_CONTEXT} is still pending: run \`bun run perf:check\` on ${sha}`);
  }
}
