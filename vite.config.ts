import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { meshoptGlbPlugin } from './vite-meshopt-glb.ts';

// Under portless (`bun run dev`, `rig`, `viewer`), open the page at its named URL
// (https://stickarcade.localhost/rig.html) instead of the app's random port.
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
  };
}

export default defineConfig({
  // Relative, so the build runs from any folder: GitHub Pages serves it under /stickarcade/.
  base: './',
  plugins: [react(), meshoptGlbPlugin(), portlessOpen()],
  server: { host: '0.0.0.0' },
  build: { chunkSizeWarningLimit: 1300 },
});
