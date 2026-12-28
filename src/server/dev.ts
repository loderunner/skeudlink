import { serve } from '@hono/node-server';

import { createApiV1 } from './api';
import { createMusicFromEnv } from './music';

const PORT = 5174;

const api = createApiV1({
  music: createMusicFromEnv(process.env),
  onUnexpectedError: (error) => {
    console.error(error);
  },
});

serve({ fetch: api.fetch, port: PORT }, () => {
  console.info(`API on http://localhost:${PORT}`);
});
