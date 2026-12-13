import { buildWorker } from './scripts/pwa.ts';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { meshoptGlbPlugin } from './vite-meshopt-glb.ts';

// Under portless (`bun run dev`, `rig`, `viewer`), open the page at its named URL
// (https://stickarcade.localhost/rig.html) instead of the app's random port.
// It also prints that URL in place of Vite's own (http://127.0.0.1:<port>), which only portless uses.
function portlessOpen(): Plugin {
  return {
    name: 'portless-open',
    apply: 'serve',
    config(config) {
      const base = process.env.PORTLESS_URL;
      const open = config.server?.open;
      if (!base || !open) return;
      return { server: { open: new URL(open === true ? '/' : open, base).href } };
    },
    configureServer(server) {
      const base = process.env.PORTLESS_URL;
      if (!base) return;
      server.printUrls = () =>
        server.config.logger.info(`  \x1b[32m➜\x1b[0m  \x1b[1mLocal\x1b[0m:   \x1b[36m${base}/\x1b[0m`);
    },
  };
}

export default defineConfig({
  // Relative, so the build runs from any folder: GitHub Pages serves it under /stickarcade/.
  base: './',
  // Keep the terminal's history: no clearing on start or on a reload.
  clearScreen: false,
  plugins: [
    react(),
    meshoptGlbPlugin(),
    portlessOpen(),
    {
      name: 'offline-game',
      apply: 'build',
      writeBundle(options) {
        return buildWorker(options.dir!);
      },
    },
  ],
  server: { host: '0.0.0.0' },
  build: { chunkSizeWarningLimit: 1300 },
});
