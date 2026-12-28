import { cp, readdir, readFile, writeFile } from 'node:fs/promises';

// Last build step: describes the site to Vercel. `vite build` has written
// `static/` and `tsdown` has written `functions/api.func/`.
// https://vercel.com/docs/build-output-api
const output = new URL('./.vercel/output/', import.meta.url);

const write = async (path: string, value: unknown) =>
  writeFile(new URL(path, output), JSON.stringify(value, null, 2));

const copy = async (from: string, name: string) =>
  cp(new URL(from), new URL(`functions/api.func/${name}`, output));

// Fonts have files in other styles: only copy the ones that `index.css` lists.
const copyFont = async (name: string) => {
  const css = import.meta.resolve(`@fontsource-variable/${name}/index.css`);
  const text = await readFile(new URL(css), 'utf8');
  const files = [...text.matchAll(/url\(\.\/([^)]+)\)/g)].map(
    ([, file]) => file,
  );
  const copyFile = async (file: string) =>
    copy(new URL(file, css).href, `fonts/${name}/${file}`);
  await Promise.all(['index.css', ...files].map(copyFile));
};

// The function fills in the previews of shared pages, and draws their cards.
await copy(new URL('static/index.html', output).href, 'page.html');
await copy(
  import.meta.resolve('@takumi-rs/wasm/takumi_wasm_bg.wasm'),
  'takumi.wasm',
);
const fonts = await readdir(
  new URL('./node_modules/@fontsource-variable/', import.meta.url),
);
await Promise.all(fonts.map(copyFont));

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
