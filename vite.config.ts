import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Multi-page MV3 build: app.html, viewer.html and the service worker.
// The service worker must keep a stable name (background.js) because manifest.json references it.
export default defineConfig(({ mode }) => {
  const harness = mode === 'harness';
  const input: Record<string, string> = harness
    ? { contract: 'tests/harness/contract.html' }
    : {
        app: 'app.html',
        viewer: 'viewer.html',
        background: 'src/background/background.ts',
      };
  return {
    plugins: [preact({ prerender: { enabled: false } })],
    // Relative-safe for chrome-extension:// URLs (served from the extension root).
    base: '/',
    build: {
      outDir: harness ? 'dist-harness' : 'dist',
      emptyOutDir: true,
      target: 'chrome122',
      modulePreload: { polyfill: false },
      sourcemap: false,
      rollupOptions: {
        input,
        output: {
          entryFileNames: (chunk) =>
            chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
    server: { port: 5173, strictPort: true, host: 'localhost' },
    preview: { port: 4173, strictPort: true, host: 'localhost' },
  };
});
