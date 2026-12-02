import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs, so the build runs from any static host path
  // (a GitHub Pages project site included) with no server-side routing.
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
