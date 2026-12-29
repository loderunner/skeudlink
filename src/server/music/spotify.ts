import { z } from 'zod';

import { NotFoundError, UpstreamError } from '@/server/errors';
import { type Candidate, type ReleaseKind } from '@/shared/api';

import { type ClientCredentials } from './client-token';
import { request } from './http';
import { findSpotifyIds, type SongQuery } from './listenbrainz';
import { type Clue, findMatch, mainTitle } from './matching';
import { createSpotifyAPI, type SpotifyAPI } from './spotify-api';
import {
  type CandidateSearch,
  type Description,
  type Finding,
  type WantedRelease,
  type StreamingService,
} from './streaming-service';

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
            visualIdentity: z
              .object({ image: z.array(z.object({ url: z.string() })) })
              .optional(),
          }),
        }),
      }),
    }),
  }),
});

const MAX_CANDIDATES = 4;
const MAX_CHOICES = 8;
const MAX_ALBUM_CANDIDATES = 8;
const MAX_ALBUM_SONGS = 5;
const TYPES = { song: 'track', album: 'album' } as const;

const pageURL = (kind: ReleaseKind, id: string) =>
  `https://open.spotify.com/${TYPES[kind]}/${id}`;

const describe = async (
  kind: ReleaseKind,
  id: string,
): Promise<Description> => {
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
  return {
    clues: [clue],
    cover: entity.visualIdentity?.image.at(0)?.url ?? null,
  };
};

// The page of a song names its album.
const findAlbumId = async (songId: string) => {
  const response = await request(pageURL('song', songId));
  const html = await response.text();
  return /<meta name="music:album" content="[^"]*\/album\/(\w+)"/
    .exec(html)
    ?.at(1);
};

const songQueries = (release: WantedRelease): SongQuery[] => {
  const { title, artist, artists, albumTitle } = release;
  const everyone = artists.join(', ');
  const main = mainTitle(title);
  return [
    { artist, album: albumTitle ?? '', title },
    { artist, album: '', title },
    { artist, album: '', title: main },
    { artist: everyone, album: '', title },
    { artist: everyone, album: '', title: main },
  ];
};

// Full titles come first: without "(Live)", they lead to other albums.
const albumQueries = (release: WantedRelease): SongQuery[] => {
  const { title: album, artist, artists } = release;
  const songs = release.songs.slice(0, MAX_ALBUM_SONGS);
  const query = (by: string, titles: string[]) =>
    titles.map((title) => ({ artist: by, album, title }));
  const everyone = artists.join(', ');
  return [
    ...query(artist, songs),
    ...query(everyone, songs),
    ...query(artist, songs.map(mainTitle)),
    ...query(everyone, songs.map(mainTitle)),
  ];
};

const unique = <T>(items: T[]) => [...new Set(items)];

const findAlbumIds = async (release: WantedRelease) => {
  const found = await findSpotifyIds(albumQueries(release));
  // The best answer for each song, then the second best, and so on.
  const depth = Math.max(0, ...found.map((ids) => ids.length));
  const ranked = Array.from({ length: depth }, (_, rank) =>
    found.flatMap((ids) => ids.slice(rank, rank + 1)),
  );
  const songIds = unique(ranked.flat()).slice(0, MAX_ALBUM_CANDIDATES);
  const albumIds = await Promise.all(songIds.map(findAlbumId));
  return unique(albumIds.filter((id) => id !== undefined));
};

const findSongIds = async (release: WantedRelease) => {
  const found = await findSpotifyIds(songQueries(release));
  return unique(found.flat()).slice(0, MAX_CANDIDATES);
};

// ListenBrainz only compares titles, so Spotify's own pages have the last word.
const findURL = async (release: WantedRelease) => {
  const { kind } = release;
  if (kind === 'album' && release.songs.length === 0) {
    return undefined;
  }
  const ids = await (kind === 'song'
    ? findSongIds(release)
    : findAlbumIds(release));
  for (const id of ids) {
    const { clues } = await describe(kind, id);
    if (findMatch(clues, release) !== undefined) {
      return pageURL(kind, id);
    }
  }
  return undefined;
};

// Songs with the same title are often on several albums.
const search = async ({ kind, title, artist }: CandidateSearch) => {
  // Albums can only be found through their songs, which aren't known here.
  if (kind === 'album') {
    return [];
  }
  const found = await findSpotifyIds([
    { artist, album: '', title },
    { artist, album: '', title: mainTitle(title) },
  ]);
  const ids = [...new Set(found.flat())].slice(0, MAX_CHOICES);
  const read = async (id: string): Promise<Candidate[]> => {
    try {
      const { clues, cover } = await describe('song', id);
      return [{ ...clues[0], cover, url: pageURL('song', id) }];
    } catch {
      return [];
    }
  };
  return (await Promise.all(ids.map(read))).flat();
};

/** Options of `createSpotify`. */
export type SpotifyOptions = {
  /** What identifies the app to Spotify's API. Without it, the API isn't used. */
  credentials: ClientCredentials | undefined;
  /** Two-letter country where releases must be available. */
  country: string;
  /** Called when the API fails, and something else is used instead. */
  onError: (error: unknown) => void;
};

/**
 * Creates the Spotify client. Without Spotify's API, or when it fails, it finds
 * releases with ListenBrainz and Spotify's public pages.
 *
 * @param options - How to use Spotify's API.
 */
export function createSpotify({
  credentials,
  country,
  onError,
}: SpotifyOptions): StreamingService {
  const api =
    credentials === undefined
      ? undefined
      : createSpotifyAPI(credentials, country);

  const ask = async <T>(
    withAPI: (api: SpotifyAPI) => Promise<T>,
    without: () => Promise<T>,
  ): Promise<T> => {
    if (api === undefined) {
      return without();
    }
    try {
      return await withAPI(api);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      onError(error);
      return without();
    }
  };

  // ListenBrainz doesn't know every song, so nothing is ever surely missing.
  const findWithoutAPI = async (release: WantedRelease): Promise<Finding> => ({
    url: await findURL(release),
    candidates: null,
    missing: false,
  });

  return {
    temporary: api !== undefined,
    describe: async ({ kind, id }) =>
      ask(
        async (spotify) => spotify.describe(kind, id),
        async () => describe(kind, id),
      ),
    find: async (release) =>
      ask(
        async (spotify) => spotify.find(release),
        async () => findWithoutAPI(release),
      ),
    search: async (release) =>
      ask(
        async (spotify) => spotify.search(release),
        async () => search(release),
      ),
    searchURL: (text) =>
      `https://open.spotify.com/search/${encodeURIComponent(text)}`,
  };
}
