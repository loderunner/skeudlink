import { zValidator } from '@hono/zod-validator';
import { type Context, Hono } from 'hono';

import { cache, pageTag } from '@/server/cache';
import { type MusicService } from '@/server/music';
import {
  type ReleaseKind,
  releasePageSchema,
  type SaveRequest,
  saveRequestSchema,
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
      cache(c, 'day');
      return c.json(result, 200);
    },
  );
}

/** What the `/songs` and `/albums` routes need. */
export type ReleaseRoutesDeps = {
  /** The music service. */
  music: MusicService;
  /** Drops the CDN's copies of the responses with a tag. */
  purge: (tag: string) => Promise<void>;
  /** Called when `purge` fails. The page is saved all the same. */
  onUnexpectedError: (error: unknown) => void;
};

/**
 * Creates the `/songs` and `/albums` routes.
 *
 * @param deps - The music service and the CDN.
 */
export function createReleaseRoutes({
  music,
  purge,
  onUnexpectedError,
}: ReleaseRoutesDeps) {
  const read = async (c: Context, kind: ReleaseKind, id: string) => {
    const { page, complete } = await music.getPage(kind, id);
    const body = releasePageSchema.parse(page);
    const duration = page.saved ? 'stable' : 'day';
    cache(c, complete ? duration : 'brief');
    c.header('Vercel-Cache-Tag', pageTag(kind, id));
    return c.json(body, 200);
  };

  const save = async (
    c: Context,
    kind: ReleaseKind,
    id: string,
    { source }: SaveRequest,
  ) => {
    const page = releasePageSchema.parse(
      await music.savePage(kind, id, source),
    );
    try {
      await purge(pageTag(kind, id));
    } catch (error) {
      onUnexpectedError(error);
    }
    return c.json(page, 200);
  };

  const body = zValidator('json', saveRequestSchema, validationHook);
  return new Hono()
    .get('/songs/:id{[0-9]+}', async (c) => read(c, 'song', c.req.param('id')))
    .get('/albums/:id{[0-9]+}', async (c) =>
      read(c, 'album', c.req.param('id')),
    )
    .put('/songs/:id{[0-9]+}', body, async (c) =>
      save(c, 'song', c.req.param('id'), c.req.valid('json')),
    )
    .put('/albums/:id{[0-9]+}', body, async (c) =>
      save(c, 'album', c.req.param('id'), c.req.valid('json')),
    );
}
