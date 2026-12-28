import { serve } from '@hono/node-server';

import { createApiV1 } from './api';
import { createMusicFromEnv } from './music';
import { createFileStore } from './saved-pages';

const PORT = 5174;

const api = createApiV1({
  music: createMusicFromEnv(process.env, createFileStore('.data')),
  purge: async () => undefined,
  onUnexpectedError: (error) => {
    console.error(error);
  },
});

serve({ fetch: api.fetch, port: PORT }, () => {
  console.info(`API on http://localhost:${PORT}, shared pages in .data/`);
});
