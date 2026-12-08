import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative, so the build runs from any folder: GitHub Pages serves it under /stickarcade/.
  base: './',
  plugins: [react()],
  server: { host: '0.0.0.0' },
  build: { chunkSizeWarningLimit: 1300 },
});
