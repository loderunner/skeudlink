import { zValidator } from '@hono/zod-validator';
import { type Context, Hono } from 'hono';

import { cache } from '@/server/cache';
import { type MusicService } from '@/server/music';
import {
  type ReleaseKind,
  releasePageSchema,
  searchQuerySchema,
  searchResultSchema,
  sharedPageSchema,
  shareRequestSchema,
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
      cache(c, 'day');
      return c.json(result, 200);
    },
  );
}

/**
 * Creates the `/songs` and `/albums` routes, which preview a page before it is
 * shared.
 *
 * @param music - The music service.
 */
export function createPreviewRoutes(music: MusicService) {
  const preview = async (c: Context, kind: ReleaseKind, id: string) => {
    const { page, complete } = await music.getPreview(kind, id);
    const body = releasePageSchema.parse(page);
    cache(c, complete ? 'day' : 'brief');
    return c.json(body, 200);
  };
  return new Hono()
    .get('/songs/:id{[0-9]+}', async (c) =>
      preview(c, 'song', c.req.param('id')),
    )
    .get('/albums/:id{[0-9]+}', async (c) =>
      preview(c, 'album', c.req.param('id')),
    );
}

/**
 * Creates the `/pages` routes, for shared pages.
 *
 * @param music - The music service.
 */
export function createPageRoutes(music: MusicService) {
  return new Hono()
    .post(
      '/',
      zValidator('json', shareRequestSchema, validationHook),
      async (c) => {
        const shared = await music.sharePage(c.req.valid('json'));
        return c.json(sharedPageSchema.parse(shared), 201);
      },
    )
    .get('/:shareId', async (c) => {
      const shareId = c.req.param('shareId');
      const { page, complete } = await music.getSharedPage(shareId);
      const body = releasePageSchema.parse(page);
      cache(c, complete ? 'stable' : 'brief');
      return c.json(body, 200);
    });
}
