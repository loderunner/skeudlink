import { type Context, Hono } from 'hono';

import { cache } from '@/server/cache';
import { NotFoundError } from '@/server/errors';
import { type MusicService } from '@/server/music';
import { type ReleasePage, SERVICE_NAMES } from '@/shared/api';

/** What the pages need. */
export type PageDeps = {
  /** The music service. */
  music: MusicService;
  /** The built `index.html`. */
  html: string;
  /** Where the site is, such as `https://skeud.link`, if known. */
  origin: string | undefined;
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

const meta = (attribute: 'name' | 'property', name: string, content: string) =>
  `<meta ${attribute}="${name}" content="${escape(content)}" />`;

const writePreview = (page: ReleasePage, url: string | undefined) => {
  const { kind, title, artist, cover, links } = page;
  // Some apps show the title only.
  const name = `${title} · ${artist}`;
  const services = links.map(({ service }) => SERVICE_NAMES[service]);
  const list = new Intl.ListFormat('en').format(services);
  const description = `${kind === 'song' ? 'Song' : 'Album'} on ${list}`;
  const tags = [
    `<title>${escape(name)}</title>`,
    meta('name', 'description', description),
    meta('property', 'og:site_name', 'Skeud.link'),
    meta('property', 'og:type', `music.${kind}`),
    meta('property', 'og:title', name),
    meta('property', 'og:description', description),
    meta('name', 'twitter:card', 'summary'),
    meta('name', 'twitter:title', name),
    meta('name', 'twitter:description', description),
  ];
  if (url !== undefined) {
    tags.push(meta('property', 'og:url', url));
  }
  if (cover !== null) {
    const alt = `Cover of ${title}`;
    tags.push(
      meta('property', 'og:image', cover),
      meta('property', 'og:image:alt', alt),
      meta('name', 'twitter:image', cover),
      meta('name', 'twitter:image:alt', alt),
    );
    // Without a size, Facebook leaves the image out the first time. Deezer's
    // covers have theirs in their address.
    const size = /\/(\d+)x(\d+)-/.exec(cover);
    if (size !== null) {
      tags.push(
        meta('property', 'og:image:width', size[1]),
        meta('property', 'og:image:height', size[2]),
      );
    }
  }
  return tags.join('\n    ');
};

/**
 * Creates the app that serves shared pages, `/:shareId`: the same HTML as the
 * rest of the site, with the title and cover that messaging apps show when the
 * address is shared. They don't run scripts, so the SPA can't do it.
 *
 * @param deps - The music service and the HTML.
 */
export function createPages({
  music,
  html,
  origin,
  onUnexpectedError,
}: PageDeps) {
  const answer = async (c: Context, shareId: string) => {
    try {
      const page = await music.getSharedPage(shareId);
      const url = origin === undefined ? undefined : `${origin}/${shareId}`;
      cache(c, 'stable');
      return c.html(html.replace(PREVIEW, () => writePreview(page, url)));
    } catch (error) {
      if (error instanceof NotFoundError) {
        return c.html(html, 404);
      }
      onUnexpectedError(error);
      return c.html(html);
    }
  };
  return new Hono().get('/:shareId', async (c) =>
    answer(c, c.req.param('shareId')),
  );
}
