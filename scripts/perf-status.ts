// What the performance gate's two halves share: `bun run perf:check` (the measurement, on the
// developer's machine) and scripts/perf-gate.ts (the GitHub Action that says which pull requests
// need it). Both write one commit status, `performance`, with the `gh` CLI. PERFORMANCE.md, "The
// gate", explains the whole.
import { $ } from 'bun';

/** The commit status a pull request needs before it is merged (the name of the required check). */
export const STATUS_CONTEXT = 'performance';

/** A group of limits: a number, or a group of them by name. */
export interface Limits {
  [name: string]: number | Limits;
}

/** performance.json */
export interface Config {
  about: string;
  /** Globs of the files that can change the game's performance; other changes need no check. */
  paths: string[];
  /** The machine the time limits were set on. */
  machine: { cpu: string; gpu: string };
  /** What a run must measure exactly: it tells that the run played the fight the limits are for. */
  scenario: Limits;
  /** What a run must not go over. */
  limits: Limits;
}

export const CONFIG_PATH = new URL('../performance.json', import.meta.url).pathname;

export async function loadConfig(): Promise<Config> {
  return (await Bun.file(CONFIG_PATH).json()) as Config;
}

/** The files among `files` that match one of the globs in `paths`. */
export function performanceFiles(files: string[], paths: string[]): string[] {
  const globs = paths.map((p) => new Bun.Glob(p));
  return files.filter((f) => globs.some((g) => g.match(f)));
}

export type State = 'success' | 'failure' | 'pending';

/** The newest `performance` status of a commit, or null. `repo` is `owner/name`. */
export async function latestStatus(repo: string, sha: string) {
  const all = (await $`gh api repos/${repo}/commits/${sha}/statuses --paginate`.json()) as {
    context: string;
    state: State;
    description: string;
  }[];
  return all.find((s) => s.context === STATUS_CONTEXT) ?? null;
}

/** GitHub cuts a status's description at 140 characters; cut it here, with a mark. */
export const shortDescription = (text: string) => (text.length > 140 ? `${text.slice(0, 139)}…` : text);

export async function postStatus(repo: string, sha: string, state: State, description: string) {
  await $`gh api repos/${repo}/statuses/${sha} -f state=${state} -f context=${STATUS_CONTEXT} -f description=${shortDescription(description)}`.quiet();
}
