// The global scoreboard: the top 10 of all players, approved by hand and published as a JSON file
// in a GitHub Gist (SCOREBOARD.md has the review). The game fetches it and shows it merged with
// the player's own board (`Scoreboard.shown`). There is no backend: names and scores reach the
// review through the analytics event `score_submitted`.
//
// The build reads the Gist's raw address from VITE_SCOREBOARD_URL (the deploy sets it from the
// repository variable SCOREBOARD_URL). Without it, as in `bun run dev` and the performance runs,
// nothing is fetched and the board is this browser's own, as in the original.
//
// The game never waits for the Gist: the last copy it fetched is kept in localStorage and shown at
// once, and a failed fetch leaves the board as it is.
import { parseScores, type Scoreboard, type StorageLike } from './game/scores';

export const GLOBAL_SCORE_KEY = 'stickarcade.global-scores.v1';
const URL = import.meta.env.VITE_SCOREBOARD_URL as string | undefined;

/** Shows the cached global board, then fetches the current one. Never throws. */
export async function loadGlobalScores(
  board: Scoreboard,
  {
    url = URL,
    storage,
    fetch: get = globalThis.fetch,
  }: { url?: string; storage?: StorageLike; fetch?: typeof globalThis.fetch } = {},
): Promise<void> {
  if (!url) return;
  try {
    const cached = parseScores(JSON.parse(storage?.getItem(GLOBAL_SCORE_KEY) || '[]'));
    if (cached.length) board.setGlobal(cached);
  } catch {
    /* A corrupt cache is replaced by the next fetch. */
  }
  try {
    // `no-cache` asks the browser to check for a newer copy; GitHub's own cache can still be a few
    // minutes behind an edit of the Gist.
    const response = await get(url, { cache: 'no-cache' });
    if (!response.ok) return;
    const entries = parseScores(await response.json());
    board.setGlobal(entries);
    try {
      storage?.setItem(GLOBAL_SCORE_KEY, JSON.stringify(entries));
    } catch {
      /* Storage full or blocked: the board still shows this visit. */
    }
  } catch (error) {
    console.warn('Global scoreboard not loaded', error);
  }
}
