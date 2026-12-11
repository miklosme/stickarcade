// Publishes the approved global scoreboard to its Gist (SCOREBOARD.md has the review before it).
//
//   bun run scoreboard:publish <board.json>            replace the Gist's scoreboard.json
//   bun run scoreboard:publish <board.json> --create   make the Gist (once), and print its address
//
// <board.json> is a list of `{ "name": ..., "score": ... }`. It is checked with the parser the
// game uses (`parseScores`), and refused when the game would show it differently from the file:
// an entry dropped, a name cleaned or cut, a key other than name and score, more than 10
// entries, or an order that is not best first. The Gist is found from the repository variable SCOREBOARD_URL, which the deploy also
// passes to the game.
import { $ } from 'bun';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseScores } from '../src/game/scores';

const FILE = 'scoreboard.json';
const args = process.argv.slice(2);
const create = args.includes('--create');
const path = args.find((a) => !a.startsWith('--'));
if (!path) {
  console.error('Usage: bun run scoreboard:publish <board.json> [--create]');
  process.exit(1);
}

const raw: unknown = await Bun.file(path).json();
const board = parseScores(raw);
// the same entries in the same order, whatever the order of each entry's keys
const same =
  Array.isArray(raw) &&
  raw.length === board.length &&
  raw.every(
    (entry, i) =>
      entry &&
      typeof entry === 'object' &&
      Object.keys(entry).length === 2 &&
      entry.name === board[i]!.name &&
      entry.score === board[i]!.score,
  );
if (!same) {
  console.error('The game would not show this file as it is. As it would show it:');
  console.error(JSON.stringify(board, null, 2));
  console.error('Fix the file: names of 1 to 80 characters with no control characters, whole scores above 0, best first, 10 at most, and only the keys name and score.');
  process.exit(1);
}
const json = `${JSON.stringify(board, null, 2)}\n`;
console.log('Board:');
board.forEach((s, i) => console.log(`${String(i + 1).padStart(3)}. ${s.name.padEnd(24)} ${s.score}`));

// gh names the Gist's file after the local one
const dir = mkdtempSync(join(tmpdir(), 'stickarcade-scoreboard-'));
await Bun.write(`${dir}/${FILE}`, json);

if (create) {
  const url = (await $`gh gist create --public --desc ${'StickArcade global scoreboard'} ${`${dir}/${FILE}`}`.text()).trim();
  const id = url.split('/').pop()!;
  const user = (await $`gh api user --jq .login`.text()).trim();
  const raw = `https://gist.githubusercontent.com/${user}/${id}/raw/${FILE}`;
  console.log(`\nCreated ${url}\nRaw address: ${raw}`);
  console.log(`Set it for the deploy: gh variable set SCOREBOARD_URL --body '${raw}'`);
} else {
  const address = (await $`gh variable get SCOREBOARD_URL`.nothrow().text()).trim();
  const id = address.match(/gist\.githubusercontent\.com\/[^/]+\/([0-9a-f]+)\//)?.[1];
  if (!id) {
    console.error('The repository variable SCOREBOARD_URL is not a Gist raw address. Run with --create first.');
    process.exit(1);
  }
  await $`gh gist edit ${id} --filename ${FILE} ${`${dir}/${FILE}`}`;
  console.log(`\nPublished to https://gist.github.com/${id}. The game sees it within a few minutes.`);
}
