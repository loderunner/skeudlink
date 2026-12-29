import { type PageStore } from '@/server/shared-pages';

import { createAppleMusic } from './apple';
import { createBandcamp } from './bandcamp';
import { fetchCoverHue } from './cover-hue';
import { createDeezer, createDeezerLinks } from './deezer';
import { createMusicService, type MusicService } from './service';
import { createSoundCloud } from './soundcloud';
import { createSpotify } from './spotify';
import { createYouTube } from './youtube';

export { request } from './http';
export { type FoundPreview, type MusicService } from './service';

/** Environment variables of the music service. All are optional. */
export type MusicEnv = {
  /** YouTube Data API key. */
  YOUTUBE_API_KEY?: string;
  /** Two-letter country of the Apple Music store to search. Default: `us`. */
  APPLE_MUSIC_COUNTRY?: string;
};

// An empty variable is as good as none.
const read = (value: string | undefined) =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

/**
 * Creates the music service with the real services. Without its key,
 * YouTube links open a search.
 *
 * @param env - Environment variables.
 * @param store - Where shared pages are kept.
 */
export function createMusicFromEnv(
  env: MusicEnv,
  store: PageStore,
): MusicService {
  const catalog = createDeezer();
  return createMusicService({
    catalog,
    services: {
      spotify: createSpotify(),
      apple: createAppleMusic({
        country: read(env.APPLE_MUSIC_COUNTRY)?.toLowerCase() ?? 'us',
      }),
      youtube: createYouTube(read(env.YOUTUBE_API_KEY)),
      deezer: createDeezerLinks(catalog),
      soundcloud: createSoundCloud(),
      bandcamp: createBandcamp(),
    },
    store,
    fetchCoverHue,
    onServiceError: (error) => {
      console.warn(error);
    },
  });
}
