import { UpstreamError } from '@/server/errors';

import { decodeHTML } from './html';
import { request, unlessMissing } from './http';
import { type StreamingService } from './streaming-service';

const readMeta = (html: string, property: string) => {
  const tag = new RegExp(`<meta property="${property}"\\s+content="([^"]*)"`);
  const content = tag.exec(html)?.at(1);
  return content === undefined ? undefined : decodeHTML(content);
};

/**
 * Creates the Bandcamp client. It only reads links, from the page they open:
 * Bandcamp has no API, and asks robots not to search.
 */
export function createBandcamp(): StreamingService {
  return {
    describe: async ({ url }) => {
      // Some artists' pages redirect to a site of their own, which could be
      // anywhere.
      const response = await unlessMissing(
        request(url, { redirect: 'manual' }),
      );
      const html = await response.text();
      const name = readMeta(html, 'og:title') ?? '';
      const match = /^(.+), by (.+)$/s.exec(name);
      if (match === null) {
        throw new UpstreamError('Unexpected Bandcamp page');
      }
      const [, title, artist] = match;
      return {
        clues: [{ title, artist, duration: null }],
        cover: readMeta(html, 'og:image') ?? null,
      };
    },
    find: async () => ({ url: undefined, candidates: [], missing: false }),
    search: async () => [],
    searchURL: (text) =>
      `https://bandcamp.com/search?${new URLSearchParams({ q: text }).toString()}`,
  };
}
