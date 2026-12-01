import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://<user>.github.io/Sleepy/ on GitHub Pages.
export default defineConfig({
  base: '/Sleepy/',
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false },
});
