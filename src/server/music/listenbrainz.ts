import { z } from 'zod';

import { requestJSON } from './http';

const URL = 'https://labs.api.listenbrainz.org/spotify-id-from-metadata/json';
const TIMEOUT = 3500;

const schema = z.array(z.object({ spotify_track_ids: z.array(z.string()) }));

/** A song to look up. */
export type SongQuery = {
  /** Artists, as credited on Spotify. */
  artist: string;
  /** Title of the album. Empty for any album. */
  album: string;
  /** Title of the song. */
  title: string;
};

/**
 * Looks up songs' Spotify IDs on ListenBrainz, which is free and needs no key.
 * Check the answers: they come from titles alone.
 *
 * @param queries - Songs to look up, in a single request.
 * @returns For each query, the IDs of tracks with that title, best first.
 */
export async function findSpotifyIds(
  queries: SongQuery[],
): Promise<string[][]> {
  const ask = async () =>
    requestJSON(URL, schema, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        queries.map(({ artist, album, title }) => ({
          artist_name: artist,
          release_name: album,
          track_name: title,
        })),
      ),
      signal: AbortSignal.timeout(TIMEOUT),
    });
  // It answers fast, but connecting sometimes takes seconds. Trying again is
  // often faster than waiting.
  const rows = await ask().catch(ask);
  return rows.map((row) => row.spotify_track_ids);
}
