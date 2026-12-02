import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const swTemplatePath = fileURLToPath(new URL('./scripts/sw-template.js', import.meta.url));

/** Deploy base, e.g. "/" locally or "/Focusflow/" on GitHub Pages. Always ends with a slash. */
const base = (process.env.VITE_BASE || '/').replace(/\/?$/, '/');

function serviceWorkerPlugin() {
  return {
    name: 'focusflow-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const bundleAssets = Object.values(bundle).flatMap((item) =>
        item.type === 'chunk' ? [item.fileName] : item.fileName.endsWith('.css') ? [item.fileName] : [],
      );
      const assets = [
        '',
        'index.html',
        'manifest.webmanifest',
        'favicon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
        ...bundleAssets,
      ]
        .map((file) => `${base}${file.replace(/^\/+/, '')}`)
        .filter((value, index, list) => list.indexOf(value) === index);
      const version = createHash('sha256').update(assets.join('|')).digest('hex').slice(0, 12);
      const template = readFileSync(swTemplatePath, 'utf8');
      const source = template
        .replace('__FOCUSFLOW_PRECACHE__', JSON.stringify(assets, null, 2))
        .replace('__FOCUSFLOW_VERSION__', version);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), serviceWorkerPlugin()],
  server: { watch: { ignored: ['**/dist/**', '**/.shots/**'] } },
  build: { outDir: 'dist' },
});
