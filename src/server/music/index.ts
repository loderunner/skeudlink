import { type PageStore } from '@/server/shared-pages';

import { createAppleMusic } from './apple';
import { createBandcamp } from './bandcamp';
import { type ClientCredentials } from './client-token';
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
  /** Client ID of a SoundCloud app, which needs an Artist Pro plan. */
  SOUNDCLOUD_CLIENT_ID?: string;
  /** Client secret of the SoundCloud app. */
  SOUNDCLOUD_CLIENT_SECRET?: string;
};

// An empty variable is as good as none.
const read = (value: string | undefined) =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

const readCredentials = (
  clientId: string | undefined,
  clientSecret: string | undefined,
): ClientCredentials | undefined => {
  const id = read(clientId);
  const secret = read(clientSecret);
  return id === undefined || secret === undefined ? undefined : { id, secret };
};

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
      soundcloud: createSoundCloud(
        readCredentials(env.SOUNDCLOUD_CLIENT_ID, env.SOUNDCLOUD_CLIENT_SECRET),
      ),
      bandcamp: createBandcamp(),
    },
    store,
    fetchCoverHue,
    onServiceError: (error) => {
      console.warn(error);
    },
  });
}
