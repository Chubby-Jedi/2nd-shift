import { defineConfig } from 'vite';

// Relative base: works at https://<user>.github.io/<repo>/ and anywhere else.
export default defineConfig(({ mode }) => ({
  base: './',
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 1e8, cssCodeSplit: false, chunkSizeWarningLimit: 2000 }
    : { chunkSizeWarningLimit: 1000 },
}));
