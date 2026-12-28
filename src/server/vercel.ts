import { readFileSync } from 'node:fs';

import { getRequestListener } from '@hono/node-server';

import { createApiV1 } from './api';
import { createCardPainter } from './card';
import { createMusicFromEnv } from './music';
import { createPages } from './page';
import { createBlobStore } from './shared-pages';

// Preview deployments share the store with production, but not the pages.
const environment = process.env.VERCEL_ENV ?? 'development';

const music = createMusicFromEnv(process.env, createBlobStore(environment));
const onUnexpectedError = (error: unknown) => {
  console.error(error);
};

// `vercel-output.ts` puts these files next to the function.
const readAsset = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url));
const html = readAsset('page.html').toString();
const paintCard = createCardPainter(() => ({
  wasm: readAsset('takumi.wasm'),
  fonts: [readAsset('latin.woff2'), readAsset('latin-ext.woff2')],
}));

const api = createApiV1({
  music,
  onUnexpectedError,
});
// The pages of a preview deployment don't exist in production.
const domain =
  environment === 'production'
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : process.env.VERCEL_URL;
const origin = domain === undefined ? undefined : `https://${domain}`;
const pages = createPages({
  music,
  paintCard,
  html,
  origin,
  onUnexpectedError,
});

const route = (request: Request) =>
  new URL(request.url).pathname.startsWith('/api/')
    ? api.fetch(request)
    : pages.fetch(request);

/** The Vercel Function behind `/api/*`, and shared pages. */
const handler = getRequestListener(route);

export default handler;
