import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { meshoptGlbPlugin } from './vite-meshopt-glb.ts';

export default defineConfig({
  // Relative, so the build runs from any folder: GitHub Pages serves it under /stickarcade/.
  base: './',
  plugins: [react(), meshoptGlbPlugin()],
  server: { host: '0.0.0.0' },
  build: { chunkSizeWarningLimit: 1300 },
});
