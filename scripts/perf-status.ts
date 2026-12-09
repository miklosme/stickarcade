// What the performance gate's parts share: `bun run perf:check` (the measurement, on the
// developer's machine), scripts/perf-gate.ts (the GitHub Action that says which pull requests need
// none) and scripts/perf-deploy.ts (the deploy's check that a commit was signed off). The first
// two write one commit status, `performance`, with the `gh` CLI, and the third reads it.
// PERFORMANCE.md, "The gate", explains the whole.
import { $ } from 'bun';

/** The commit status that signs a commit off: a pull request shows it, and the deploy needs it. */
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

export type State = 'success' | 'failure';

/**
 * What the gate's workflow says of a pull request that needs no measurement. It is a success, and
 * no sign-off of a measurement: the deploy does not count it (perf-deploy.ts).
 */
export const NOT_NEEDED = 'Not needed: no changed file can change performance';

/** GitHub cuts a status's description at 140 characters; cut it here, with a mark. */
export const shortDescription = (text: string) => (text.length > 140 ? `${text.slice(0, 139)}…` : text);

export async function postStatus(repo: string, sha: string, state: State, description: string) {
  await $`gh api repos/${repo}/statuses/${sha} -f state=${state} -f context=${STATUS_CONTEXT} -f description=${shortDescription(description)}`.quiet();
}
