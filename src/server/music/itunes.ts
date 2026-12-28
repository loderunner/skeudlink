import { setTimeout } from 'node:timers/promises';

import { z } from 'zod';

import { type AppleRelease, type AppleSource } from './apple-source';
import { requestJSON } from './http';
import { findMatch } from './matching';

const API = 'https://itunes.apple.com';
const RETRY_DELAY = 400;

const songSchema = z.object({
  wrapperType: z.literal('track'),
  trackName: z.string(),
  artistName: z.string(),
  trackTimeMillis: z.number().optional(),
  trackViewUrl: z.string(),
  artworkUrl100: z.string().optional(),
});

const albumSchema = z.object({
  wrapperType: z.literal('collection'),
  collectionName: z.string(),
  artistName: z.string(),
  collectionViewUrl: z.string(),
  artworkUrl100: z.string().optional(),
});

const responseSchema = z.object({ results: z.array(z.unknown()) });

// Apple resizes covers to the size in their address.
const enlarge = (cover: string | undefined) =>
  cover?.replace('100x100', '600x600') ?? null;

const toRelease = (result: unknown): AppleRelease[] => {
  const song = songSchema.safeParse(result);
  if (song.success) {
    const { trackName, artistName, trackTimeMillis, trackViewUrl } = song.data;
    return [
      {
        title: trackName,
        artist: artistName,
        duration: trackTimeMillis === undefined ? null : trackTimeMillis / 1000,
        url: trackViewUrl,
        cover: enlarge(song.data.artworkUrl100),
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
        url: collectionViewUrl,
        cover: enlarge(album.data.artworkUrl100),
      },
    ];
  }
  return [];
};

const query = async (path: string, params: Record<string, string>) => {
  const url = `${API}${path}?${new URLSearchParams(params).toString()}`;
  // Apple refuses some requests at random. The same one often works right after.
  const { results } = await requestJSON(url, responseSchema).catch(async () => {
    await setTimeout(RETRY_DELAY);
    return requestJSON(url, responseSchema);
  });
  return results.flatMap(toRelease);
};

/**
 * Creates the client of the iTunes Search API. It needs no key, but allows few
 * requests.
 *
 * @param country - Two-letter country of the store to search.
 */
export function createITunes(country: string): AppleSource {
  return {
    get: async ({ id, country: store }) =>
      (await query('/lookup', { id, country: store })).at(0),
    // Songs can't be found by ISRC, only among those of their album.
    findByCode: async (release) => {
      if (release.albumCode === null) {
        return undefined;
      }
      const found = await query('/lookup', {
        upc: release.albumCode,
        entity: 'song',
        country,
      });
      // The album comes first, then its songs.
      return release.kind === 'album'
        ? found.at(0)
        : findMatch(found.slice(1), release);
    },
    search: async (kind, text) =>
      query('/search', {
        term: text,
        media: 'music',
        entity: kind,
        limit: '25',
        country,
      }),
  };
}
