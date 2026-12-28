import { readFileSync } from 'node:fs';

import { getRequestListener } from '@hono/node-server';

import { createApiV1 } from './api';
import { createMusicFromEnv } from './music';
import { createPages } from './page';

const music = createMusicFromEnv(process.env);
const onUnexpectedError = (error: unknown) => {
  console.error(error);
};

// `vercel-output.ts` puts the built page next to the function.
const html = readFileSync(new URL('./page.html', import.meta.url), 'utf8');

const api = createApiV1({ music, onUnexpectedError });
const pages = createPages({ music, html, onUnexpectedError });

const route = (request: Request) =>
  new URL(request.url).pathname.startsWith('/api/')
    ? api.fetch(request)
    : pages.fetch(request);

/** The Vercel Function behind `/api/*`, `/song/*` and `/album/*`. */
const handler = getRequestListener(route);

export default handler;
