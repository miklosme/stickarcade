// The Share: the post on X the score screen's X button opens, and the Share pages it links to.
//
// X draws the picture of a post from the meta tags of the page the post links to, and reads one
// picture per address. So each Share illustration has a Share page of its own, s/<n>/, that only
// carries the tags and sends a visitor on to the game. `bun run share:build` writes the pages and
// their pictures; this file is what both sides share.

/** Where the game is published. The Share pages need it whole: X only reads absolute addresses. */
export const SITE_URL = 'https://miklosme.github.io/stickarcade/';
export const SITE_TITLE = 'StickArcade';
export const SITE_DESCRIPTION =
  'A stick-figure arcade brawler from 2009, rebuilt in 3D. Punch, kick, and see how long you last. Free in your browser.';

/** The Share illustrations, in the order of their pages: s/1/ shows the first. */
export const SHARE_CARDS = [
  {
    name: 'share-kick',
    alt: 'A stick figure kicks a bean into the sky while four more charge at him across a farm.',
  },
  {
    name: 'share-duel',
    alt: 'A stick figure punches the shield of a skeleton that raises its sword, in front of a windmill.',
  },
  {
    name: 'share-crates',
    alt: 'A stick figure leaps and punches a falling crate to splinters while a sheep and an octopus flee.',
  },
  {
    name: 'share-surrounded',
    alt: 'A bored stick figure stands surrounded by a skeleton, beans, a sheep and an octopus as a crate falls on him.',
  },
] as const;

export const sharePageUrl = (card: number) => `${SITE_URL}s/${card}/`;
/** The query a Share page adds when it sends a visitor on, so analytics sees which post brought them. */
export const shareLandingQuery = (card: number) =>
  `?utm_source=x&utm_medium=social&utm_content=share-${card}`;
export const shareImageUrl = (card: number) => `${SITE_URL}share/${card}.jpg`;

/** The address that opens X's composer with the score and a Share page picked at random. */
export function shareIntentUrl(score: number, random: () => number = Math.random) {
  const card = 1 + Math.floor(random() * SHARE_CARDS.length);
  const text = `I scored ${score.toLocaleString('en-US')} in ${SITE_TITLE}. Beat me:`;
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(sharePageUrl(card))}`;
}
