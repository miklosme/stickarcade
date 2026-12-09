// The GitHub half of the performance gate: it says which pull requests need no performance check,
// and measures nothing. .github/workflows/performance.yml runs it on every pull request, from the
// base branch: a pull request cannot change the rules it is judged by.
//
//   bun scripts/perf-gate.ts <pull request number> <head sha>      (needs GH_TOKEN, GITHUB_REPOSITORY)
//   bun scripts/perf-gate.ts <pull request number> <head sha> --dry-run     say it, post nothing
//
// The check itself, `bun run perf:check`, needs a GPU and repeatable timings, so it runs on the
// developer's machine and signs the commit off with the commit status `performance`. That status
// is the required check of the default branch. This script posts it as `success` when no changed
// file matches `paths` in performance.json: there is nothing to measure. Otherwise it posts
// nothing, and the pull request waits for the sign-off.
import { $ } from 'bun';
import { STATUS_CONTEXT, loadConfig, performanceFiles, postStatus } from './perf-status';

if (import.meta.main) {
  const [pr, sha, flag] = process.argv.slice(2);
  const repo = process.env.GITHUB_REPOSITORY;
  if (!pr || !sha || !repo)
    throw new Error('usage: bun scripts/perf-gate.ts <pull request number> <head sha> [--dry-run]');
  const changed = (
    await $`gh api repos/${repo}/pulls/${pr}/files --paginate --jq ${'.[] | .filename, (.previous_filename // empty)'}`.text()
  )
    .split('\n')
    .filter(Boolean);
  // the file list is the pull request's as it is now: say nothing about a commit it has left behind
  const head = (await $`gh api repos/${repo}/pulls/${pr} --jq .head.sha`.text()).trim();
  if (head !== sha) {
    console.log(`The pull request has moved on to ${head}: nothing to say about ${sha}`);
    process.exit(0);
  }
  const hits = performanceFiles(changed, (await loadConfig()).paths);
  console.log(`${changed.length} changed files, ${hits.length} of them can change performance`);
  for (const f of hits.slice(0, 50)) console.log(`  ${f}`);
  if (hits.length) {
    console.log(`${STATUS_CONTEXT} is not set here: run \`bun run perf:check\` on ${sha} to sign it off`);
  } else {
    if (flag !== '--dry-run')
      await postStatus(repo, sha, 'success', 'Not needed: no changed file can change performance');
    console.log(`${STATUS_CONTEXT} = success: nothing to measure`);
  }
}
