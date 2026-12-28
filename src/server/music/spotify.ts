import { z } from 'zod';

import { NotFoundError, UpstreamError } from '@/server/errors';
import { type ReleaseKind } from '@/shared/api';

import { request, requestJSON } from './http';
import { type Clue, findMatch, searchText } from './matching';
import {
  type ReleaseDetails,
  type WantedRelease,
  type StreamingService,
} from './streaming-service';

/** Keys of a Spotify app. */
export type SpotifyCredentials = {
  /** Client ID. */
  clientId: string;
  /** Client secret. */
  clientSecret: string;
};

const tokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
});

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  duration_ms: z.number().optional(),
  artists: z.array(z.object({ name: z.string() })),
});

const pageSchema = z.object({ items: z.array(itemSchema.nullable()) });
const searchSchema = z.object({
  tracks: pageSchema.optional(),
  albums: pageSchema.optional(),
});

const missingSchema = z.object({
  props: z.object({ pageProps: z.object({ status: z.literal(404) }) }),
});

// The data inside the page of Spotify's embedded player.
const embedSchema = z.object({
  props: z.object({
    pageProps: z.object({
      state: z.object({
        data: z.object({
          entity: z.object({
            name: z.string(),
            subtitle: z.string().optional(),
            artists: z.array(z.object({ name: z.string() })).optional(),
            duration: z.number().optional(),
          }),
        }),
      }),
    }),
  }),
});

const TYPES = { song: 'track', album: 'album' } as const;

const pageURL = (kind: ReleaseKind, id: string) =>
  `https://open.spotify.com/${TYPES[kind]}/${id}`;

const createTokenSource = ({ clientId, clientSecret }: SpotifyCredentials) => {
  let current = { value: '', expiry: 0 };
  return async () => {
    if (Date.now() >= current.expiry) {
      const token = await requestJSON(
        'https://accounts.spotify.com/api/token',
        tokenSchema,
        {
          method: 'POST',
          headers: {
            authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
          },
          body: new URLSearchParams({ grant_type: 'client_credentials' }),
        },
      );
      current = {
        value: token.access_token,
        expiry: Date.now() + (token.expires_in - 60) * 1000,
      };
    }
    return current.value;
  };
};

const createFinder = (credentials: SpotifyCredentials) => {
  const getToken = createTokenSource(credentials);

  const search = async (kind: ReleaseDetails['kind'], text: string) => {
    const params = new URLSearchParams({
      q: text,
      type: TYPES[kind],
      limit: '10',
    });
    const { tracks, albums } = await requestJSON(
      `https://api.spotify.com/v1/search?${params.toString()}`,
      searchSchema,
      { headers: { authorization: `Bearer ${await getToken()}` } },
    );
    return (tracks ?? albums)?.items.filter((item) => item !== null) ?? [];
  };

  return async (release: WantedRelease) => {
    const { kind, code } = release;
    if (code !== null) {
      const filter = kind === 'song' ? 'isrc' : 'upc';
      const found = await search(kind, `${filter}:${code}`);
      if (found.length > 0) {
        return pageURL(kind, found[0].id);
      }
    }
    const candidates = (await search(kind, searchText(release))).map(
      ({ id, name, duration_ms: duration, artists }) => ({
        id,
        title: name,
        artist: artists.map((artist) => artist.name).join(', '),
        duration: duration === undefined ? null : duration / 1000,
      }),
    );
    const match = findMatch(candidates, release);
    return match === undefined ? undefined : pageURL(kind, match.id);
  };
};

/**
 * Creates the Spotify client. Reading a link needs no key: it comes from the
 * page of the embedded player.
 *
 * @param credentials - Keys to find releases. Without them, `find` finds
 *   nothing.
 */
export function createSpotify(
  credentials: SpotifyCredentials | undefined,
): StreamingService {
  return {
    describe: async ({ kind, id }) => {
      const response = await request(
        `https://open.spotify.com/embed/${TYPES[kind]}/${id}`,
      );
      const html = await response.text();
      const data =
        /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.at(1) ??
        'null';
      const json: unknown = JSON.parse(data);
      if (missingSchema.safeParse(json).success) {
        throw new NotFoundError(`No ${kind} ${id} on Spotify`);
      }
      const embed = embedSchema.safeParse(json);
      if (!embed.success) {
        throw new UpstreamError('Unexpected Spotify player', {
          cause: embed.error,
        });
      }
      const { entity } = embed.data.props.pageProps.state.data;
      const artists = entity.artists?.map(({ name }) => name).join(', ');
      const clue: Clue = {
        title: entity.name,
        artist: artists ?? entity.subtitle ?? '',
        duration:
          kind === 'album' || entity.duration === undefined
            ? null
            : entity.duration / 1000,
      };
      return { clues: [clue], url: pageURL(kind, id) };
    },
    find:
      credentials === undefined
        ? async () => undefined
        : createFinder(credentials),
    searchURL: (text) =>
      `https://open.spotify.com/search/${encodeURIComponent(text)}`,
  };
}
