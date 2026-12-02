import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  base: './',
  input: {
    main: fileURLToPath(new URL('./index.html', import.meta.url)),
    race: fileURLToPath(new URL('./race.html', import.meta.url)),
    research: fileURLToPath(new URL('./research.html', import.meta.url)),
    evidence: fileURLToPath(new URL('./evidence.html', import.meta.url)),
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { sourcemap: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
