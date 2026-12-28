import { type Context } from 'hono';

import { type ReleaseKind } from '@/shared/api';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

/** How long Vercel's CDN keeps a response, by what it contains. */
export const CACHE = {
  /** A saved page, or a preview. */
  stable: `public, max-age=0, s-maxage=${30 * DAY}, stale-while-revalidate=${30 * DAY}`,
  /** Search results, or a page that isn't saved. */
  day: `public, max-age=0, s-maxage=${DAY}, stale-while-revalidate=${DAY}`,
  /** Something incomplete, because a service failed. */
  brief: `public, max-age=0, s-maxage=${5 * MINUTE}`,
} as const;

/**
 * Lets the CDN keep a response. Errors must not be cached, so call it once there is something to answer.
 *
 * @param c - The request's context.
 * @param duration - How long to keep it.
 */
export function cache(c: Context, duration: keyof typeof CACHE): void {
  c.header('Cache-Control', CACHE[duration]);
}

/**
 * Names the cached copies of a page, to drop them when it is saved.
 *
 * @param kind - Whether it is a song or an album.
 * @param id - ID of the release.
 */
export function pageTag(kind: ReleaseKind, id: string): string {
  return `${kind}-${id}`;
}
