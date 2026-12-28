import { NotFoundError } from '@/server/errors';

import { type AppleMusicKey, createAppleMusicAPI } from './apple-music-api';
import { createITunes } from './itunes';
import { findMatch, searchText } from './matching';
import { type StreamingService } from './streaming-service';

// On this host, Apple sends visitors to the store of their own country. The
// address must still name a country where the release exists.
const localize = (address: string) => {
  const url = new URL(address);
  url.host = 'geo.music.apple.com';
  url.searchParams.delete('uo');
  return url.href;
};

/** Options of `createAppleMusic`. */
export type AppleMusicOptions = {
  /** Two-letter country of the store to search. */
  country: string;
  /** Key for the Apple Music API. Without it, the iTunes Search API is used. */
  key: AppleMusicKey | undefined;
};

/**
 * Creates the Apple Music client.
 *
 * @param options - Which store to search, and how.
 */
export function createAppleMusic({
  country,
  key,
}: AppleMusicOptions): StreamingService {
  const source =
    key === undefined
      ? createITunes(country)
      : createAppleMusicAPI(key, country);

  return {
    describe: async ({ kind, id, country: store }) => {
      const release = await source.get({ kind, id, country: store ?? country });
      if (release === undefined) {
        throw new NotFoundError(`No ${kind} ${id} on Apple Music`);
      }
      return { clues: [release], url: localize(release.url) };
    },
    find: async (release) => {
      const match =
        (await source.findByCode(release)) ??
        findMatch(
          await source.search(release.kind, searchText(release)),
          release,
        );
      return match === undefined ? undefined : localize(match.url);
    },
    searchURL: (text) =>
      `https://music.apple.com/${country}/search?${new URLSearchParams({ term: text }).toString()}`,
  };
}
