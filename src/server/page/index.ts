import { type Context, Hono } from 'hono';

import { cache } from '@/server/cache';
import { CARD_HEIGHT, CARD_WIDTH, type PaintCard } from '@/server/card';
import { NotFoundError, UpstreamError } from '@/server/errors';
import { type MusicService, request } from '@/server/music';
import { type ReleasePage, SERVICE_NAMES } from '@/shared/api';

/** What the pages need. */
export type PageDeps = {
  /** The music service. */
  music: MusicService;
  /** Draws the image of a preview. */
  paintCard: PaintCard;
  /** The built `index.html`. */
  html: string;
  /** Where the site is, such as `https://skeud.link`, if known. */
  origin: string | undefined;
  /** Called with failures. The page is still served, without a preview. */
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
  const { kind, title, artist, links } = page;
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
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', name),
    meta('name', 'twitter:description', description),
  ];
  // Previews need full addresses.
  if (url !== undefined) {
    const image = `${url}/card.jpg`;
    const alt = `Cover of ${title}`;
    tags.push(
      meta('property', 'og:url', url),
      meta('property', 'og:image', image),
      // Without a size, Facebook leaves the image out the first time.
      meta('property', 'og:image:width', String(CARD_WIDTH)),
      meta('property', 'og:image:height', String(CARD_HEIGHT)),
      meta('property', 'og:image:alt', alt),
      meta('name', 'twitter:image', image),
      meta('name', 'twitter:image:alt', alt),
    );
  }
  return tags.join('\n    ');
};

const DRAWABLE = /^image\/(?:jpeg|jpg|png|webp)\b/;

const fetchCover = async (address: string) => {
  const response = await request(address);
  // Drawing would leave out anything else, without a word.
  const type = response.headers.get('content-type') ?? '';
  if (!DRAWABLE.test(type)) {
    throw new UpstreamError(`${new URL(address).host} sent no cover`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

/**
 * Creates the app that serves shared pages, `/:shareId`: the same HTML as the
 * rest of the site, with the title and cover that messaging apps show when the
 * address is shared. They don't run scripts, so the SPA can't do it. The image
 * is at `/:shareId/card.jpg`.
 *
 * @param deps - The music service and the HTML.
 */
export function createPages({
  music,
  paintCard,
  html,
  origin,
  onUnexpectedError,
}: PageDeps) {
  const answer = async (c: Context, shareId: string) => {
    try {
      const { page, final } = await music.getSharedPage(shareId);
      const url = origin === undefined ? undefined : `${origin}/${shareId}`;
      cache(c, final ? 'stable' : 'fresh');
      return c.html(html.replace(PREVIEW, () => writePreview(page, url)));
    } catch (error) {
      if (error instanceof NotFoundError) {
        return c.html(html, 404);
      }
      onUnexpectedError(error);
      return c.html(html);
    }
  };

  const paint = async (page: ReleasePage) => {
    if (page.cover === null) {
      return { image: await paintCard(page, null), complete: true };
    }
    try {
      const cover = await fetchCover(page.cover);
      return { image: await paintCard(page, cover), complete: true };
    } catch (error) {
      onUnexpectedError(error);
      return { image: await paintCard(page, null), complete: false };
    }
  };

  const answerCard = async (c: Context, shareId: string) => {
    try {
      const { page, final } = await music.getSharedPage(shareId);
      const { image, complete } = await paint(page);
      const lasting = complete ? 'stable' : 'brief';
      cache(c, final ? lasting : 'fresh');
      return c.body(image, 200, { 'Content-Type': 'image/jpeg' });
    } catch (error) {
      if (error instanceof NotFoundError) {
        return c.notFound();
      }
      onUnexpectedError(error);
      return c.body(null, 500);
    }
  };

  return new Hono()
    .get('/:shareId', async (c) => answer(c, c.req.param('shareId')))
    .get('/:shareId/card.jpg', async (c) =>
      answerCard(c, c.req.param('shareId')),
    );
}
