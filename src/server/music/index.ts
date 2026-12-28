import { type PageStore } from '@/server/shared-pages';

import { createAppleMusic } from './apple';
import { fetchCoverHue } from './cover-hue';
import { createDeezer } from './deezer';
import { createMusicService, type MusicService } from './service';
import { createSpotify } from './spotify';
import { createYouTube } from './youtube';

export { type FoundPage, type MusicService } from './service';

/** Environment variables of the music service. All are optional. */
export type MusicEnv = {
  /** Client ID of a Spotify app. */
  SPOTIFY_CLIENT_ID?: string;
  /** Client secret of a Spotify app. */
  SPOTIFY_CLIENT_SECRET?: string;
  /** YouTube Data API key. */
  YOUTUBE_API_KEY?: string;
  /** Two-letter country of the Apple Music store to link to. Default: `us`. */
  APPLE_MUSIC_COUNTRY?: string;
};

// An empty variable is as good as none.
const read = (value: string | undefined) =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

/**
 * Creates the music service with the real services. Without keys, Spotify and
 * YouTube links open a search.
 *
 * @param env - Environment variables.
 * @param store - Where shared pages are kept.
 */
export function createMusicFromEnv(
  env: MusicEnv,
  store: PageStore,
): MusicService {
  const clientId = read(env.SPOTIFY_CLIENT_ID);
  const clientSecret = read(env.SPOTIFY_CLIENT_SECRET);
  const credentials =
    clientId === undefined || clientSecret === undefined
      ? undefined
      : { clientId, clientSecret };
  return createMusicService({
    catalog: createDeezer(),
    services: {
      spotify: createSpotify(credentials),
      apple: createAppleMusic({
        country: read(env.APPLE_MUSIC_COUNTRY)?.toLowerCase() ?? 'us',
      }),
      youtube: createYouTube(read(env.YOUTUBE_API_KEY)),
    },
    store,
    fetchCoverHue,
    onServiceError: (error) => {
      console.warn(error);
    },
  });
}
