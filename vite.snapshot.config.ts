// Bundles scripts/widget-snapshot.ts for Node (used by the data repo's widget Action).
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  define: { __TEST_CLOCK__: 'false' },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@data': fileURLToPath(new URL('./data', import.meta.url)),
    },
  },
  build: {
    ssr: 'scripts/widget-snapshot.ts',
    outDir: 'dist-snapshot',
    emptyOutDir: true,
  },
})
