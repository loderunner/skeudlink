import { readFileSync } from 'node:fs';

import { getRequestListener } from '@hono/node-server';
import { dangerouslyDeleteByTag } from '@vercel/functions';

import { createApiV1 } from './api';
import { createMusicFromEnv } from './music';
import { createPages } from './page';
import { createBlobStore } from './saved-pages';

// Preview deployments share the store with production, but not the pages.
const environment = process.env.VERCEL_ENV ?? 'development';

const music = createMusicFromEnv(process.env, createBlobStore(environment));
const onUnexpectedError = (error: unknown) => {
  console.error(error);
};

// `vercel-output.ts` puts the built page next to the function.
const html = readFileSync(new URL('./page.html', import.meta.url), 'utf8');

const api = createApiV1({
  music,
  purge: async (tag) => dangerouslyDeleteByTag(tag),
  onUnexpectedError,
});
const pages = createPages({ music, html, onUnexpectedError });

const route = (request: Request) =>
  new URL(request.url).pathname.startsWith('/api/')
    ? api.fetch(request)
    : pages.fetch(request);

/** The Vercel Function behind `/api/*`, `/song/*` and `/album/*`. */
const handler = getRequestListener(route);

export default handler;
