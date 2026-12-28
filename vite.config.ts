import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const path = (relative: string) =>
  fileURLToPath(new URL(relative, import.meta.url));

/** Fills in the site's address, which Vercel gives to the build. */
const siteOrigin: Plugin = {
  name: 'site-origin',
  transformIndexHtml(html) {
    const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const origin = domain === undefined ? '' : `https://${domain}`;
    return html.replaceAll('%SITE_ORIGIN%', origin);
  },
};

export default defineConfig({
  root: path('./src/ui'),
  plugins: [react(), tailwindcss(), siteOrigin],
  resolve: { alias: { '@': path('./src') } },
  build: {
    outDir: path('./.vercel/output/static'),
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    // Anchored: a bare '/api' would also catch the `/api.ts` module.
    proxy: { '^/api/': 'http://localhost:5174' },
  },
});
