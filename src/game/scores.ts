export const SCORE_KEY = 'stickarcade.highscores.v1',
  NAME_KEY = 'stickarcade.player-name',
  /**
   * Set once a tutorial run has scored 3,000 (the Original's tutorial threshold) and taught all four
   * enemies; while it is missing, every run is a tutorial run. Bump its version to make every player
   * play a new tutorial.
   */
  TUTORIAL_KEY = 'stickarcade.tutorial-done.v1';
/**
 * The longest name the global board takes: the name prompt's own limit (`maxLength` of its input),
 * so a published name is the player's name as typed and matches their local entry.
 */
export const GLOBAL_NAME_LENGTH = 80;
export interface Score {
  name: string;
  score: number;
}
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export class Scoreboard {
  entries: Score[];
  name = '';
  /** The entry the last `add` put on the board, so it can be renamed later whatever its score. */
  latest: Score | null = null;
  /**
   * The global top 10, as approved by hand and published in a Gist (`src/global-scores.ts`,
   * `SCOREBOARD.md`). It is only shown: `entries` stays this browser's own board, which is saved.
   */
  global: Score[] = [];
  /** Bumped when `global` changes, so the frame loop redraws an open score screen. */
  revision = 0;
  /** The player needs no tutorial any more (TUTORIAL_KEY). */
  tutorialDone = false;
  constructor(private storage?: StorageLike) {
    let entries: Score[] = [];
    try {
      this.name = storage?.getItem(NAME_KEY) || '';
      this.tutorialDone = storage?.getItem(TUTORIAL_KEY) === '1';
      const raw: unknown = JSON.parse(storage?.getItem(SCORE_KEY) || '[]');
      if (Array.isArray(raw))
        entries = raw
          .filter(
            (s): s is Score =>
              s && typeof s.name === 'string' && Number.isSafeInteger(s.score) && s.score >= 0,
          )
          .slice(0, 10);
    } catch {
      /* Corrupt or unavailable storage must not prevent play. */
    }
    this.entries = entries.sort((a, b) => b.score - a.score);
    while (this.entries.length < 10) this.entries.push({ name: '<nobody>', score: 0 });
  }
  add(name: string, score: number) {
    this.name = name.trim() || 'Player';
    // Match the original insertion rule: a new tie precedes existing ties.
    this.latest = { name: this.name, score };
    this.entries = [this.latest, ...this.entries].sort((a, b) => b.score - a.score).slice(0, 10);
    this.persist();
  }
  /** Replaces the global board with checked entries (`parseScores`). */
  setGlobal(entries: Score[]) {
    this.global = entries;
    this.revision++;
  }
  /**
   * The board the score screen shows: this browser's entries merged with the global ones, the
   * best 10. A global entry with the same name and score as a local one is the same run (the
   * player's own score after it was approved), so it is shown once, as the local entry, which
   * keeps the highlight of the run just played. The empty `<nobody>` slots only fill a board
   * that has fewer than 10 real entries. On equal scores, local entries come first.
   */
  get shown(): Score[] {
    if (this.global.length === 0) return this.entries;
    const key = (s: Score) => `${s.name}\u0000${s.score}`;
    const real = this.entries.filter((s) => s.score > 0);
    const seen = new Set(real.map(key));
    const merged = [...real, ...this.global.filter((s) => !seen.has(key(s)))]
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
    for (const s of this.entries) if (merged.length < 10 && s.score === 0) merged.push(s);
    return merged;
  }
  /** Records that the player needs no tutorial, or clears it so the next run is a tutorial run. */
  setTutorialDone(done: boolean) {
    this.tutorialDone = done;
    try {
      if (done) this.storage?.setItem(TUTORIAL_KEY, '1');
      else this.storage?.removeItem(TUTORIAL_KEY);
    } catch {
      /* The flag lives on in memory for this visit. */
    }
  }
  persist() {
    try {
      this.storage?.setItem(SCORE_KEY, JSON.stringify(this.entries));
      this.storage?.setItem(NAME_KEY, this.name);
    } catch {
      /* Retain the in-memory board when storage is disabled/full. */
    }
  }
}

/**
 * Checks a board read from outside this browser (the Gist, or its cached copy): a list of
 * `{ name, score }`. Entries that are not a name and a whole score of 0 or more are dropped.
 * Names lose control characters and surrounding space and are cut to `GLOBAL_NAME_LENGTH`;
 * characters the high-score font does not have are drawn as `?`, and a name too long for its column is
 * clipped, by the renderer. The best 10
 * are kept, best first.
 */
export function parseScores(raw: unknown): Score[] {
  if (!Array.isArray(raw)) return [];
  const out: Score[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { name, score } = item as Record<string, unknown>;
    if (typeof name !== 'string' || typeof score !== 'number') continue;
    if (!Number.isSafeInteger(score) || score <= 0) continue;
    const clean = [...name.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim()]
      .slice(0, GLOBAL_NAME_LENGTH)
      .join('')
      .trim();
    if (clean) out.push({ name: clean, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 10);
}
