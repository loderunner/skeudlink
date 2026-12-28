import { copyFile, writeFile } from 'node:fs/promises';

// Last build step: describes the site to Vercel. `vite build` has written
// `static/` and `tsdown` has written `functions/api.func/`.
// https://vercel.com/docs/build-output-api
const output = new URL('./.vercel/output/', import.meta.url);

const write = async (path: string, value: unknown) =>
  writeFile(new URL(path, output), JSON.stringify(value, null, 2));

const copy = async (from: URL | string, name: string) =>
  copyFile(new URL(from), new URL(`functions/api.func/${name}`, output));

// The function fills in the previews of shared pages, and draws their cards.
const font = '@fontsource-variable/gabarito/files/gabarito';
await copy(new URL('static/index.html', output), 'page.html');
await copy(
  import.meta.resolve('@takumi-rs/wasm/takumi_wasm_bg.wasm'),
  'takumi.wasm',
);
await copy(
  import.meta.resolve(`${font}-latin-wght-normal.woff2`),
  'latin.woff2',
);
await copy(
  import.meta.resolve(`${font}-latin-ext-wght-normal.woff2`),
  'latin-ext.woff2',
);

await write('functions/api.func/.vc-config.json', {
  runtime: 'nodejs24.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
});

await write('config.json', {
  version: 3,
  routes: [
    {
      src: '/.*',
      headers: { 'X-Robots-Tag': 'noindex, nofollow' },
      continue: true,
    },
    {
      src: '/assets/.*',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    { src: '/api/.*', dest: '/api' },
    // Shared pages. `src/server/shared-pages/share-id.ts` makes their IDs.
    { src: '/[0-9A-Za-z]{6}(?:/card\\.jpg)?', dest: '/api' },
    { handle: 'filesystem' },
    // A missing asset must be a 404, not the page.
    {
      src: '/assets/.*',
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    },
    { src: '/.*', dest: '/index.html' },
  ],
});
