import { expect, test } from 'bun:test';
import { SHARE_CARDS, SITE_URL, shareIntentUrl, shareLandingQuery } from './share';

const parse = (url: string) => new URL(url).searchParams;

test('the post carries the score and a challenge', () => {
  expect(parse(shareIntentUrl(12400, () => 0)).get('text')).toBe('I scored 12,400 in StickArcade. Beat me:');
});

test('every Share page can be picked, and nothing else', () => {
  const pages = [0, 0.25, 0.5, 0.75, 0.999999].map((r) => parse(shareIntentUrl(1, () => r)).get('url'));
  expect(new Set(pages)).toEqual(new Set(SHARE_CARDS.map((_, i) => `${SITE_URL}s/${i + 1}/`)));
});

test('each Share page and its picture are built', async () => {
  for (let n = 1; n <= SHARE_CARDS.length; n++) {
    const page = await Bun.file(`public/s/${n}/index.html`).text();
    expect(page).toContain(`content="${SITE_URL}share/${n}.jpg"`);
    expect(page).toContain(`location.replace('../../${shareLandingQuery(n)}')`);
    expect(page).toContain(`url=../../${shareLandingQuery(n).replace(/&/g, '&amp;')}"`);
    expect(await Bun.file(`public/share/${n}.jpg`).exists()).toBe(true);
  }
});

test('the game page carries the card of the first Share illustration', async () => {
  const page = await Bun.file('index.html').text();
  expect(page).toContain('name="twitter:card" content="summary_large_image"');
  expect(page).toContain(`content="${SITE_URL}share/1.jpg"`);
});
