import { setTimeout } from 'node:timers/promises';

import { z } from 'zod';

import { NotFoundError } from '@/server/errors';

import { requestJSON } from './http';
import { type Clue, findMatch, searchText } from './matching';
import { type StreamingService } from './streaming-service';

const API = 'https://itunes.apple.com';
const RETRY_DELAY = 400;

const songSchema = z.object({
  wrapperType: z.literal('track'),
  trackName: z.string(),
  artistName: z.string(),
  trackTimeMillis: z.number().optional(),
  trackViewUrl: z.string(),
});

const albumSchema = z.object({
  wrapperType: z.literal('collection'),
  collectionName: z.string(),
  artistName: z.string(),
  collectionViewUrl: z.string(),
});

const responseSchema = z.object({ results: z.array(z.unknown()) });

type Candidate = Clue & { url: string };

// On this host, Apple sends visitors to the store of their own country. The
// address must still name a country where the release exists.
const localize = (address: string) => {
  const url = new URL(address);
  url.host = 'geo.music.apple.com';
  url.searchParams.delete('uo');
  return url.href;
};

const toCandidate = (result: unknown): Candidate[] => {
  const song = songSchema.safeParse(result);
  if (song.success) {
    const { trackName, artistName, trackTimeMillis, trackViewUrl } = song.data;
    return [
      {
        title: trackName,
        artist: artistName,
        duration: trackTimeMillis === undefined ? null : trackTimeMillis / 1000,
        url: localize(trackViewUrl),
      },
    ];
  }
  const album = albumSchema.safeParse(result);
  if (album.success) {
    const { collectionName, artistName, collectionViewUrl } = album.data;
    return [
      {
        title: collectionName,
        artist: artistName,
        duration: null,
        url: localize(collectionViewUrl),
      },
    ];
  }
  return [];
};

const query = async (
  path: string,
  params: Record<string, string>,
): Promise<Candidate[]> => {
  const url = `${API}${path}?${new URLSearchParams(params).toString()}`;
  // Apple refuses some requests at random. The same one often works right after.
  const { results } = await requestJSON(url, responseSchema).catch(async () => {
    await setTimeout(RETRY_DELAY);
    return requestJSON(url, responseSchema);
  });
  return results.flatMap(toCandidate);
};

/** Options of `createAppleMusic`. */
export type AppleMusicOptions = {
  /** Two-letter country of the store to search. */
  country: string;
};

/**
 * Creates the Apple Music client. It uses the iTunes Search API, which needs no
 * key.
 *
 * @param options - Which store to search.
 */
export function createAppleMusic({
  country,
}: AppleMusicOptions): StreamingService {
  return {
    describe: async (link) => {
      const clues = await query('/lookup', {
        id: link.id,
        country: link.country ?? country,
      });
      if (clues.length === 0) {
        throw new NotFoundError(`No ${link.kind} ${link.id} on Apple Music`);
      }
      return { clues, url: clues[0].url };
    },
    find: async (release) => {
      // Apple often refuses searches from shared servers, but not lookups.
      if (release.albumCode !== null) {
        const found = await query('/lookup', {
          upc: release.albumCode,
          entity: 'song',
          country,
        });
        // The album comes first, then its songs.
        const match =
          release.kind === 'album'
            ? found.at(0)
            : findMatch(found.slice(1), release);
        if (match !== undefined) {
          return match.url;
        }
      }
      const candidates = await query('/search', {
        term: searchText(release),
        media: 'music',
        entity: release.kind,
        limit: '25',
        country,
      });
      return findMatch(candidates, release)?.url;
    },
    searchURL: (text) =>
      `https://music.apple.com/${country}/search?${new URLSearchParams({ term: text }).toString()}`,
  };
}
