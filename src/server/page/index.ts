import { type Context, Hono } from 'hono';

import { cache } from '@/server/cache';
import { NotFoundError } from '@/server/errors';
import { type MusicService } from '@/server/music';
import { type Release, type ReleaseKind } from '@/shared/api';

/** What the pages need. */
export type PageDeps = {
  /** The music service. */
  music: MusicService;
  /** The built `index.html`. */
  html: string;
  /** Called once with failures. The page is still served, without a preview. */
  onUnexpectedError: (error: unknown) => void;
};

const PREVIEW = /<!-- preview -->.*<!-- \/preview -->/s;

const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const writePreview = ({ kind, title, artist, cover }: Release) => {
  const name = escape(title);
  const by = escape(artist);
  const image =
    cover === null
      ? ''
      : `<meta property="og:image" content="${escape(cover)}" />`;
  return `<title>${name} · ${by}</title>
    <meta property="og:type" content="music.${kind}" />
    <meta property="og:title" content="${name}" />
    <meta property="og:description" content="${by}" />
    ${image}
    <meta name="twitter:card" content="summary" />`;
};

/**
 * Creates the app that serves `/song/:id` and `/album/:id`: the same HTML as
 * the rest of the site, with the title and cover that messaging apps show when
 * the address is shared. They don't run scripts, so the SPA can't do it.
 *
 * @param deps - The music service and the HTML.
 */
export function createPages({ music, html, onUnexpectedError }: PageDeps) {
  const answer = async (c: Context, kind: ReleaseKind, id: string) => {
    try {
      const release = await music.getRelease(kind, id);
      cache(c, 'stable');
      return c.html(html.replace(PREVIEW, () => writePreview(release)));
    } catch (error) {
      if (error instanceof NotFoundError) {
        return c.html(html, 404);
      }
      onUnexpectedError(error);
      return c.html(html);
    }
  };
  const app = new Hono()
    .get('/song/:id{[0-9]+}', async (c) => answer(c, 'song', c.req.param('id')))
    .get('/album/:id{[0-9]+}', async (c) =>
      answer(c, 'album', c.req.param('id')),
    );
  app.notFound((c) => c.html(html, 404));
  return app;
}
