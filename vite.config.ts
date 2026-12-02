import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const BUILD_ID = new Date().toISOString();

/** Writes version.json next to the app so open copies can notice a newer deploy. */
function versionFile(): Plugin {
  return {
    name: 'sleepy-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) });
    },
  };
}

// Served from https://<user>.github.io/Sleepy/ on GitHub Pages.
export default defineConfig({
  base: '/Sleepy/',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [react(), versionFile()],
  build: { target: 'es2022', sourcemap: false },
});
