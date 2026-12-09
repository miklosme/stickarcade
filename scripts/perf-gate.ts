// The GitHub half of the performance gate: it says which pull requests need no performance check,
// and measures nothing. .github/workflows/performance.yml runs it on every pull request, from the
// base commit: a pull request cannot change the script or the paths it is judged by.
//
//   bun scripts/perf-gate.ts <pull request number> <head sha>      (needs GH_TOKEN, GITHUB_REPOSITORY, DEFAULT_BRANCH)
//   bun scripts/perf-gate.ts <pull request number> <head sha> --dry-run     say it, post nothing
//
// The check itself, `bun run perf:check`, needs a GPU and repeatable timings, so it runs on the
// developer's machine and signs the commit off with the commit status `performance`. A pull
// request shows that status among its checks, and the deploy needs it (perf-deploy.ts). This
// script posts it as `success` when no changed file matches `paths` in performance.json: there is
// nothing to measure. Otherwise it posts nothing, and the pull request shows no `performance`
// check until the sign-off. It speaks only for pull requests into the
// default branch: a status stays on its commit, and a pull request into another branch can be
// pointed at the default branch later, where the same commit changes other files.
import { $ } from 'bun';
import { NOT_NEEDED, STATUS_CONTEXT, loadConfig, performanceFiles, postStatus } from './perf-status';

if (import.meta.main) {
  const [pr, sha, flag] = process.argv.slice(2);
  const repo = process.env.GITHUB_REPOSITORY;
  const defaultBranch = process.env.DEFAULT_BRANCH;
  if (!pr || !sha || !repo || !defaultBranch)
    throw new Error('usage: bun scripts/perf-gate.ts <pull request number> <head sha> [--dry-run]');
  // Say nothing about a commit the pull request has left behind, or when it does not go into the
  // default branch. Looked at before and after the files are listed: the list is the pull
  // request's as it is at that moment.
  const stale = async () => {
    const [head, base] = (await $`gh api repos/${repo}/pulls/${pr} --jq ${'.head.sha, .base.ref'}`.text())
      .trim()
      .split('\n');
    if (head !== sha) return `The pull request has moved on to ${head}: nothing to say about ${sha}`;
    if (base !== defaultBranch)
      return `The pull request goes into ${base}, not ${defaultBranch}: ${STATUS_CONTEXT} is not set here`;
    return '';
  };
  let why = await stale();
  const changed = why
    ? []
    : (
        await $`gh api repos/${repo}/pulls/${pr}/files --paginate --jq ${'.[] | .filename, (.previous_filename // empty)'}`.text()
      )
        .split('\n')
        .filter(Boolean);
  why ||= await stale();
  if (why) {
    console.log(why);
    process.exit(0);
  }
  const hits = performanceFiles(changed, (await loadConfig()).paths);
  console.log(`${changed.length} changed files, ${hits.length} of them can change performance`);
  for (const f of hits.slice(0, 50)) console.log(`  ${f}`);
  if (hits.length) {
    console.log(`${STATUS_CONTEXT} is not set here: run \`bun run perf:check\` on ${sha} to sign it off`);
  } else {
    if (flag !== '--dry-run') await postStatus(repo, sha, 'success', NOT_NEEDED);
    console.log(`${STATUS_CONTEXT} = success: nothing to measure`);
  }
}
