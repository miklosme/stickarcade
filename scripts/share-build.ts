// Build the Share pages and their pictures: what a post on X shows when it links to the game.
//
//   bun run share:build
//
// For each Share illustration (concept-art/renders/09-share, made by
// `bun concept-art/tools/gen.ts concept-art/prompts/jobs-share.ts`) it writes
//   public/share/<n>.jpg     the card: the illustration cut to 1200 x 630 with the game's logo
//                            laid over its sky
//   public/s/<n>/index.html  the Share page: the card's meta tags, and a redirect to the game
// Both are checked in. The X button links to one of the pages at random (src/share.ts), and
// index.html carries the tags of the first card by hand. Needs ImageMagick.
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  SHARE_CARDS,
  SITE_DESCRIPTION,
  SITE_TITLE,
  shareImageUrl,
  shareLandingQuery,
  sharePageUrl,
} from '../src/share';

const W = 1200,
  H = 630; // the size X and Open Graph ask for a large card
const LOGO_WIDTH = 380,
  MARGIN = 18;
// Where the sky is open in each illustration.
const LOGO_AT: Record<string, string> = {
  'share-kick': 'North',
  'share-duel': 'NorthWest',
  'share-crates': 'NorthEast',
  'share-surrounded': 'NorthWest',
};

const root = resolve(import.meta.dir, '..');
const renders = `${root}/concept-art/renders/09-share`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const landing = (n: number) => esc(shareLandingQuery(n));

await mkdir(`${root}/public/share`, { recursive: true });
for (const [i, card] of SHARE_CARDS.entries()) {
  const n = i + 1;
  // The render: the PNG when it is there, the checked-in WebP copy on a fresh clone.
  const png = `${renders}/${card.name}.png`;
  const source = (await Bun.file(png).exists()) ? png : `${renders}/${card.name}.webp`;
  const at = LOGO_AT[card.name]!;
  // The cut keeps the sky, where the logo goes, and drops a strip of soil. The logo gets a soft
  // dark shadow so it holds against the pale sky.
  const magick = Bun.spawnSync([
    'magick',
    source,
    ...['-resize', `${W}x${H}^`, '-gravity', 'North', '-extent', `${W}x${H}`],
    ...['(', `${root}/public/assets/logo.webp`, '-resize', `${LOGO_WIDTH}x`],
    ...['(', '+clone', '-background', '#20304a', '-shadow', '55x7+0+5', ')'],
    ...['+swap', '-background', 'none', '-layers', 'merge', '+repage', ')'],
    ...['-gravity', at, '-geometry', `+${MARGIN}+${MARGIN - 8}`, '-composite'],
    ...['-strip', '-interlace', 'JPEG', '-sampling-factor', '4:2:0', '-quality', '88'],
    `${root}/public/share/${n}.jpg`,
  ]);
  if (magick.exitCode !== 0) throw new Error(magick.stderr.toString());

  const image = shareImageUrl(n);
  await mkdir(`${root}/public/s/${n}`, { recursive: true });
  await Bun.write(
    `${root}/public/s/${n}/index.html`,
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${SITE_TITLE}</title>
    <meta name="description" content="${esc(SITE_DESCRIPTION)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE_TITLE}" />
    <meta property="og:title" content="${SITE_TITLE}" />
    <meta property="og:description" content="${esc(SITE_DESCRIPTION)}" />
    <meta property="og:url" content="${sharePageUrl(n)}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="${W}" />
    <meta property="og:image:height" content="${H}" />
    <meta property="og:image:alt" content="${esc(card.alt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${SITE_TITLE}" />
    <meta name="twitter:description" content="${esc(SITE_DESCRIPTION)}" />
    <meta name="twitter:image" content="${image}" />
    <meta name="twitter:image:alt" content="${esc(card.alt)}" />
    <meta http-equiv="refresh" content="0; url=../../${landing(n)}" />
    <script>
      location.replace('../../${shareLandingQuery(n)}');
    </script>
  </head>
  <body>
    <a href="../../${landing(n)}">Play ${SITE_TITLE}</a>
  </body>
</html>
`,
  );
  console.log(`share ${n}: ${card.name}`);
}
