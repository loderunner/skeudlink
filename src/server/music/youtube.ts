import { z } from 'zod';

import { type Candidate, type ReleaseKind } from '@/shared/api';

import { decodeHTML } from './html';
import { requestJSON, unlessMissing } from './http';
import { findMatch, searchText } from './matching';
import { type StreamingService, summarize } from './streaming-service';
import { readUploadTitle } from './upload-title';

const embedSchema = z.object({
  title: z.string(),
  author_name: z.string().optional(),
  thumbnail_url: z.string().optional(),
});

const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({
        videoId: z.string().optional(),
        playlistId: z.string().optional(),
      }),
      snippet: z.object({
        title: z.string(),
        channelTitle: z.string(),
        thumbnails: z
          .object({ medium: z.object({ url: z.string() }).optional() })
          .optional(),
      }),
    }),
  ),
});

const toURL = (kind: ReleaseKind, id: string) =>
  kind === 'song'
    ? `https://www.youtube.com/watch?v=${id}`
    : `https://www.youtube.com/playlist?list=${id}`;

const query = async (
  key: string,
  kind: ReleaseKind,
  text: string,
): Promise<Candidate[]> => {
  const filters: Record<string, string> =
    kind === 'song'
      ? { type: 'video', videoCategoryId: '10' }
      : { type: 'playlist' };
  const params = new URLSearchParams({
    part: 'snippet',
    maxResults: '15',
    q: text,
    ...filters,
    key,
  });
  const { items } = await requestJSON(
    `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
    searchSchema,
  );
  return items.map(({ id, snippet }) => ({
    url: toURL(kind, id.videoId ?? id.playlistId ?? ''),
    title: decodeHTML(snippet.title),
    artist: decodeHTML(snippet.channelTitle),
    cover: snippet.thumbnails?.medium?.url ?? null,
    duration: null,
  }));
};

/**
 * Creates the YouTube client. Reading a link needs no key.
 *
 * @param key - YouTube Data API key to find releases. Without it, nothing is
 *   found.
 */
export function createYouTube(key: string | undefined): StreamingService {
  return {
    describe: async ({ kind, id }) => {
      const params = new URLSearchParams({
        url: toURL(kind, id),
        format: 'json',
      });
      const {
        title,
        author_name: channel,
        thumbnail_url: cover,
      } = await unlessMissing(
        requestJSON(
          `https://www.youtube.com/oembed?${params.toString()}`,
          embedSchema,
        ),
      );
      return {
        clues: readUploadTitle(title, channel ?? ''),
        cover: cover ?? null,
      };
    },
    find: async (release) => {
      if (key === undefined) {
        return { url: undefined, candidates: [], missing: false };
      }
      const candidates = await query(key, release.kind, searchText(release));
      const clues = candidates.flatMap(({ url, title, artist }) =>
        readUploadTitle(title, artist).map((clue) => ({ ...clue, url })),
      );
      return summarize(candidates, findMatch(clues, release)?.url);
    },
    search: async ({ kind, title, artist }) =>
      key === undefined
        ? []
        : query(key, kind, searchText({ title, artist, duration: null })),
    searchURL: (text) =>
      `https://www.youtube.com/results?${new URLSearchParams({ search_query: text }).toString()}`,
  };
}
