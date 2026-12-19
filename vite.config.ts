import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base` is relative so the build works from any path (GitHub Pages, a file server, itch.io…)
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2500, target: 'es2022' },
  test: { environment: 'node' },
} as never);
