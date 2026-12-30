import { type Context } from 'hono';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

/** How long Vercel's CDN keeps a response, by what it contains. */
export const CACHE = {
  /** A shared page that can't change any more. */
  stable: `public, max-age=0, s-maxage=${30 * DAY}, stale-while-revalidate=${30 * DAY}`,
  /** Search results, or the preview of a page. */
  day: `public, max-age=0, s-maxage=${DAY}, stale-while-revalidate=${DAY}`,
  /** A shared page that its creator can still change. */
  fresh: `public, max-age=0, s-maxage=${MINUTE}`,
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
