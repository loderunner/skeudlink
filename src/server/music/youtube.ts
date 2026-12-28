import { z } from 'zod';

import { requestJSON } from './http';
import { type Clue, findMatch, searchText } from './matching';
import { type StreamingService } from './streaming-service';

const embedSchema = z.object({
  title: z.string(),
  author_name: z.string().optional(),
});

const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({
        videoId: z.string().optional(),
        playlistId: z.string().optional(),
      }),
      snippet: z.object({ title: z.string(), channelTitle: z.string() }),
    }),
  ),
});

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);

/**
 * Guesses the title and artist of a video or a playlist. The music services'
 * own videos are on "Artist - Topic" channels; others are often called "Artist -
 * Title".
 *
 * @param title - Title on YouTube.
 * @param channel - Name of the channel.
 * @returns Ways to read them, most likely first.
 */
export function readYouTubeTitle(title: string, channel: string): Clue[] {
  const name = title.replace(/^Album - /, '');
  const artist = channel.replace(/ - Topic$|VEVO$/, '').trim();
  const own: Clue = { title: name, artist, duration: null };
  const parts = /^(.+?)\s+[-–—]\s+(.+)$/.exec(name);
  if (parts === null || channel.endsWith(' - Topic')) {
    return [own];
  }
  return [
    { title: parts[2], artist: parts[1], duration: null },
    own,
    { title: parts[1], artist: parts[2], duration: null },
  ];
}

const createFinder = (key: string): StreamingService['find'] => {
  return async (release) => {
    const filters: Record<string, string> =
      release.kind === 'song'
        ? { type: 'video', videoCategoryId: '10' }
        : { type: 'playlist' };
    const params = new URLSearchParams({
      part: 'snippet',
      maxResults: '10',
      q: searchText(release),
      ...filters,
      key,
    });
    const { items } = await requestJSON(
      `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
      searchSchema,
    );
    const candidates = items.flatMap(({ id, snippet }) => {
      const url =
        id.videoId === undefined
          ? `https://www.youtube.com/playlist?list=${id.playlistId}`
          : `https://www.youtube.com/watch?v=${id.videoId}`;
      return readYouTubeTitle(
        decode(snippet.title),
        decode(snippet.channelTitle),
      ).map((clue) => ({ ...clue, url }));
    });
    return findMatch(candidates, release)?.url;
  };
};

/**
 * Creates the YouTube client. Reading a link needs no key.
 *
 * @param key - YouTube Data API key to find releases. Without it, `find` finds
 *   nothing.
 */
export function createYouTube(key: string | undefined): StreamingService {
  return {
    describe: async ({ kind, id }) => {
      const url =
        kind === 'song'
          ? `https://www.youtube.com/watch?v=${id}`
          : `https://www.youtube.com/playlist?list=${id}`;
      const params = new URLSearchParams({ url, format: 'json' });
      const { title, author_name: channel } = await requestJSON(
        `https://www.youtube.com/oembed?${params.toString()}`,
        embedSchema,
      );
      return { clues: readYouTubeTitle(title, channel ?? ''), url };
    },
    find: key === undefined ? async () => undefined : createFinder(key),
    searchURL: (text) =>
      `https://www.youtube.com/results?${new URLSearchParams({ search_query: text }).toString()}`,
  };
}
