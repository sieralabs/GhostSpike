import { defineConfig } from 'vitest/config';

const productionCsp = {
  name: 'ghostspike-production-csp',
  apply: 'build' as const,
  transformIndexHtml(html: string): string {
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" />`;
    return html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />
    ${csp}`);
  },
};

export default defineConfig({
  plugins: [productionCsp],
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
