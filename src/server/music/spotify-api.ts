import { z } from 'zod';

import { type Candidate, type ReleaseKind } from '@/shared/api';

import { type ClientCredentials, createClientToken } from './client-token';
import { requestJSON, unlessMissing } from './http';
import { type Clue, findMatch, searchText } from './matching';
import {
  type CandidateSearch,
  type Description,
  type Finding,
  summarize,
  type WantedRelease,
} from './streaming-service';

const API = 'https://api.spotify.com/v1';
const TOKENS = 'https://accounts.spotify.com/api/token';
const TYPES = { song: 'track', album: 'album' } as const;
const MAX_RESULTS = '10';
const MAX_QUERY = 250;

const imagesSchema = z.array(z.object({ url: z.string() })).optional();

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  duration_ms: z.number().optional(),
  images: imagesSchema,
  album: z.object({ images: imagesSchema }).optional(),
});

const listSchema = z.object({ items: z.array(itemSchema.nullable()) });

const searchSchema = z.object({
  tracks: listSchema.optional(),
  albums: listSchema.optional(),
});

/** Spotify's own API. */
export type SpotifyAPI = {
  /** Describes a release. Throws a `NotFoundError` if it doesn't exist. */
  describe: (kind: ReleaseKind, id: string) => Promise<Description>;
  /** Finds a release, by its code or else by its title. */
  find: (release: WantedRelease) => Promise<Finding>;
  /** Lists what looks like a release, best first. */
  search: (release: CandidateSearch) => Promise<Candidate[]>;
};

const toClue = ({ name, artists, duration_ms }: z.infer<typeof itemSchema>) =>
  ({
    title: name,
    artist: artists.map((artist) => artist.name).join(', '),
    duration: duration_ms === undefined ? null : duration_ms / 1000,
  }) satisfies Clue;

const findCover = ({ images, album }: z.infer<typeof itemSchema>) =>
  (images ?? album?.images)?.at(0)?.url ?? null;

/**
 * Creates the client of Spotify's API. The app's owner needs Spotify Premium.
 *
 * @param credentials - What identifies the app.
 * @param country - Two-letter country where releases must be available.
 */
export function createSpotifyAPI(
  credentials: ClientCredentials,
  country: string,
): SpotifyAPI {
  const getToken = createClientToken(TOKENS, credentials);

  const query = async <T>(token: string, path: string, schema: z.ZodType<T>) =>
    requestJSON(`${API}/${path}`, schema, {
      headers: { authorization: `Bearer ${token}` },
    });

  const searchFor = async (
    kind: ReleaseKind,
    text: string,
  ): Promise<Candidate[]> => {
    const params = new URLSearchParams({
      q: text.slice(0, MAX_QUERY),
      type: TYPES[kind],
      // Without a country, Spotify considers that nothing is available.
      market: country,
      limit: MAX_RESULTS,
    });
    const { tracks, albums } = await query(
      await getToken(),
      `search?${params.toString()}`,
      searchSchema,
    );
    const items = (kind === 'song' ? tracks : albums)?.items ?? [];
    return items
      .filter((item) => item !== null)
      .map((item) => ({
        ...toClue(item),
        cover: findCover(item),
        url: `https://open.spotify.com/${TYPES[kind]}/${item.id}`,
      }));
  };

  const findByCode = async (release: WantedRelease) => {
    const { kind, code } = release;
    if (code === null) {
      return undefined;
    }
    const filter = kind === 'song' ? 'isrc' : 'upc';
    const found = await searchFor(kind, `${filter}:${code}`);
    // A recording can be on several albums, under slightly different titles.
    return findMatch(found, release) ?? found.at(0);
  };

  return {
    describe: async (kind, id) => {
      const path = `${TYPES[kind]}s/${id}?market=${country}`;
      // Outside of `unlessMissing`: Spotify answers 400 to a wrong secret.
      const token = await getToken();
      const item = await unlessMissing(query(token, path, itemSchema));
      return { clues: [toClue(item)], cover: findCover(item) };
    },
    find: async (release) => {
      const same = await findByCode(release);
      if (same !== undefined) {
        return { url: same.url, candidates: null, missing: false };
      }
      const candidates = await searchFor(release.kind, searchText(release));
      return summarize(candidates, findMatch(candidates, release)?.url);
    },
    search: async ({ kind, title, artist }) =>
      searchFor(kind, searchText({ title, artist, duration: null })),
  };
}
