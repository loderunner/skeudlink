import { zValidator } from '@hono/zod-validator';
import { type Context, Hono } from 'hono';
import { z } from 'zod';

import { cache } from '@/server/cache';
import { type FoundPreview, type MusicService } from '@/server/music';
import {
  candidateSchema,
  candidatesQuerySchema,
  linkDescriptionSchema,
  linkQuerySchema,
  previewSchema,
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
 * Creates the `/songs`, `/albums` and `/previews` routes, which preview a page
 * before it is shared.
 *
 * @param music - The music service.
 */
export function createPreviewRoutes(music: MusicService) {
  const answer = (c: Context, { preview, complete }: FoundPreview) => {
    const body = previewSchema.parse(preview);
    cache(c, complete ? 'day' : 'brief');
    return c.json(body, 200);
  };
  return new Hono()
    .get('/songs/:id{[0-9]+}', async (c) =>
      answer(c, await music.getPreview('song', c.req.param('id'))),
    )
    .get('/albums/:id{[0-9]+}', async (c) =>
      answer(c, await music.getPreview('album', c.req.param('id'))),
    )
    .get(
      '/previews',
      zValidator('query', linkQuerySchema, validationHook),
      async (c) =>
        answer(c, await music.getLinkPreview(c.req.valid('query').url)),
    );
}

/**
 * Creates the `/candidates` and `/links` routes, to choose a link by hand.
 *
 * @param music - The music service.
 */
export function createChoiceRoutes(music: MusicService) {
  return new Hono()
    .get(
      '/candidates',
      zValidator('query', candidatesQuerySchema, validationHook),
      async (c) => {
        const found = await music.getCandidates(c.req.valid('query'));
        const body = z.array(candidateSchema).parse(found);
        cache(c, 'day');
        return c.json(body, 200);
      },
    )
    .get(
      '/links',
      zValidator('query', linkQuerySchema, validationHook),
      async (c) => {
        const link = await music.getLink(c.req.valid('query').url);
        const body = linkDescriptionSchema.parse(link);
        cache(c, 'day');
        return c.json(body, 200);
      },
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
      const opened = await music.openSharedPage(shareId);
      const { page, temporary, complete } = opened;
      const body = releasePageSchema.parse(page);
      const duration = temporary ? 'day' : 'stable';
      cache(c, complete ? duration : 'brief');
      return c.json(body, 200);
    });
}
