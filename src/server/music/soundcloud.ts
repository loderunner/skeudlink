import { z } from 'zod';

import { requestJSON, unlessMissing } from './http';
import { type StreamingService } from './streaming-service';
import { readUploadTitle } from './upload-title';

const embedSchema = z.object({
  title: z.string(),
  author_name: z.string(),
  thumbnail_url: z.string().nullish(),
});

/**
 * Creates the SoundCloud client. It only reads links: searching needs an API key
 * that is reserved to paying artists, and SoundCloud forbids scraping.
 */
export function createSoundCloud(): StreamingService {
  return {
    describe: async ({ url }) => {
      const params = new URLSearchParams({ url, format: 'json' });
      const embed = await unlessMissing(
        requestJSON(
          `https://soundcloud.com/oembed?${params.toString()}`,
          embedSchema,
        ),
      );
      const { title, author_name: author, thumbnail_url: cover } = embed;
      const suffix = ` by ${author}`;
      const name = title.endsWith(suffix)
        ? title.slice(0, -suffix.length)
        : title;
      return { clues: readUploadTitle(name, author), cover: cover ?? null };
    },
    find: async () => ({ url: undefined, candidates: [], missing: false }),
    search: async () => [],
    searchURL: (text) =>
      `https://soundcloud.com/search?${new URLSearchParams({ q: text }).toString()}`,
  };
}
