import { Hono } from 'hono';

import { type MusicService } from '@/server/music';

import { createErrorHandler, notFoundHandler } from './problems';
import { createReleaseRoutes, createSearchRoutes } from './releases';

/** What the API needs. */
export type ApiDeps = {
  /** The music service. */
  music: MusicService;
  /** Drops the CDN's copies of the responses with a tag. */
  purge: (tag: string) => Promise<void>;
  /** Called once with failures before answering a 5xx status. */
  onUnexpectedError: (error: unknown) => void;
};

/**
 * Creates the `/api/v1` app. Routes are chained so Hono's typed client can
 * infer them from `ApiV1`.
 *
 * @param deps - Services the handlers call.
 */
export function createApiV1({ music, purge, onUnexpectedError }: ApiDeps) {
  const app = new Hono()
    .basePath('/api/v1')
    .route('/search', createSearchRoutes(music))
    .route('/', createReleaseRoutes({ music, purge, onUnexpectedError }));
  app.onError(createErrorHandler(onUnexpectedError));
  app.notFound(notFoundHandler);
  return app;
}

/** Type of the `/api/v1` app, for `hc<ApiV1>`. */
export type ApiV1 = ReturnType<typeof createApiV1>;
