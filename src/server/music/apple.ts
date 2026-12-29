import { NotFoundError } from '@/server/errors';
import { type ReleaseKind } from '@/shared/api';

import { type AppleMusicKey, createAppleMusicAPI } from './apple-music-api';
import { createITunes } from './itunes';
import { findMatch, searchText } from './matching';
import { localizeAppleURL } from './music-link';
import { type StreamingService, summarize } from './streaming-service';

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

  const search = async (kind: ReleaseKind, text: string) => {
    const found = await source.search(kind, text);
    return found.map((release) => ({
      ...release,
      url: localizeAppleURL(release.url),
    }));
  };

  return {
    describe: async ({ kind, id, country: store }) => {
      const release = await source.get({ kind, id, country: store ?? country });
      if (release === undefined) {
        throw new NotFoundError(`No ${kind} ${id} on Apple Music`);
      }
      return { clues: [release], cover: release.cover };
    },
    find: async (release) => {
      const same = await source.findByCode(release);
      if (same !== undefined) {
        const url = localizeAppleURL(same.url);
        return { url, candidates: null, missing: false };
      }
      const candidates = await search(release.kind, searchText(release));
      return summarize(candidates, findMatch(candidates, release)?.url);
    },
    search: async ({ kind, title, artist }) =>
      search(kind, searchText({ title, artist, duration: null })),
    searchURL: (text) =>
      `https://music.apple.com/${country}/search?${new URLSearchParams({ term: text }).toString()}`,
  };
}
