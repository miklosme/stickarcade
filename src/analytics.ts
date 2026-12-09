// Analytics: PostHog, in cookieless mode (no cookies or storage, so no consent banner; PostHog
// counts visitors from a daily server-side hash). The project settings have cookieless tracking
// on, which this mode needs, or PostHog drops every event.
//
// It runs only in a production build that has a project token: the deploy sets
// VITE_POSTHOG_PROJECT_TOKEN, and local builds, `bun run dev` and the performance runs have none,
// so they send nothing and never load the SDK. The SDK is a chunk of its own, loaded when the
// browser is first idle, so it adds nothing to the game's start. Events captured before it loads wait
// in a queue. A failure to load or send never reaches the game.
import type { PostHog } from 'posthog-js/dist/module.slim';

const TOKEN = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN as string | undefined;
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com';

export const analyticsEnabled = import.meta.env.PROD && Boolean(TOKEN);

let client: PostHog | null = null;
let loading = false;
const queue: [string, Record<string, unknown>][] = [];

/** Starts loading the SDK when the browser is idle. Safe to call more than once. */
export function initAnalytics() {
  if (!analyticsEnabled || loading) return;
  loading = true;
  const load = () =>
    // The slim build, with no extensions: the page view and the game's own events, which is all
    // a game drawn on a canvas has to report. It is about 40% of the full SDK, which adds
    // autocapture, heatmaps, web vitals, session replay and surveys.
    import('posthog-js/dist/module.slim')
      .then(({ default: posthog }) => {
        posthog.init(TOKEN!, {
          api_host: HOST,
          ui_host: 'https://us.posthog.com',
          defaults: '2026-08-30',
          cookieless_mode: 'always',
        });
        client = posthog;
        for (const [name, props] of queue.splice(0)) posthog.capture(name, props);
      })
      .catch((error) => console.warn('Analytics did not load', error));
  if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 5000 });
  else setTimeout(load, 2000);
}

/** Sends one event. A no-op where analytics is off. */
export function track(name: string, props: Record<string, unknown> = {}) {
  if (!analyticsEnabled) return;
  try {
    if (client) client.capture(name, props);
    else if (queue.length < 100) queue.push([name, props]);
  } catch (error) {
    console.warn('Analytics event not sent', error);
  }
}
