import { zValidator } from '@hono/zod-validator';
import { type Context, Hono } from 'hono';

import { cache } from '@/server/cache';
import { type MusicService } from '@/server/music';
import {
  type ReleaseKind,
  releasePageSchema,
  searchQuerySchema,
  searchResultSchema,
} from '@/shared/api';

import { validationHook } from './problems';

/**
 * Creates the `/search` route.
 *
 * @param music - The music service.
 */
export function createSearchRoutes(music: MusicService) {
  return new Hono().get(
    '/',
    zValidator('query', searchQuerySchema, validationHook),
    async (c) => {
      const { q } = c.req.valid('query');
      const result = searchResultSchema.parse(await music.search(q));
      cache(c, 'search');
      return c.json(result, 200);
    },
  );
}

/**
 * Creates the `/songs` and `/albums` routes.
 *
 * @param music - The music service.
 */
export function createReleaseRoutes(music: MusicService) {
  const answer = async (c: Context, kind: ReleaseKind, id: string) => {
    const { page, complete } = await music.getPage(kind, id);
    const body = releasePageSchema.parse(page);
    cache(c, complete ? 'stable' : 'brief');
    return c.json(body, 200);
  };
  return new Hono()
    .get('/songs/:id{[0-9]+}', async (c) =>
      answer(c, 'song', c.req.param('id')),
    )
    .get('/albums/:id{[0-9]+}', async (c) =>
      answer(c, 'album', c.req.param('id')),
    );
}
