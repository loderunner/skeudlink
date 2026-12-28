import { z } from 'zod';

import { NotFoundError, UpstreamError } from '@/server/errors';
import { type ReleaseKind } from '@/shared/api';

import { request } from './http';
import { findSpotifyIds, type SongQuery } from './listenbrainz';
import { type Clue, findMatch, mainTitle } from './matching';
import {
  type Description,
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
          }),
        }),
      }),
    }),
  }),
});

const MAX_CANDIDATES = 4;
const MAX_ALBUM_SONGS = 3;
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
  return { clues: [clue], url: pageURL(kind, id) };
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

const albumQueries = ({ title, artist, songs }: WantedRelease): SongQuery[] =>
  songs.slice(0, MAX_ALBUM_SONGS).flatMap((song) => [
    { artist, album: title, title: mainTitle(song) },
    { artist, album: mainTitle(title), title: mainTitle(song) },
  ]);

// ListenBrainz only compares titles, so Spotify's own pages have the last word.
const find = async (release: WantedRelease) => {
  const { kind } = release;
  const queries =
    kind === 'song' ? songQueries(release) : albumQueries(release);
  if (queries.length === 0) {
    return undefined;
  }
  const found = await findSpotifyIds(queries);
  const songIds =
    kind === 'song' ? found.flat() : found.flatMap((ids) => ids.slice(0, 1));
  const seen = new Set<string>();
  for (const songId of [...new Set(songIds)].slice(0, MAX_CANDIDATES)) {
    const id = kind === 'song' ? songId : await findAlbumId(songId);
    if (id !== undefined && !seen.has(id)) {
      seen.add(id);
      const { clues, url } = await describe(kind, id);
      if (findMatch(clues, release) !== undefined) {
        return url;
      }
    }
  }
  return undefined;
};

/** Creates the Spotify client. It needs no key, unlike Spotify's API. */
export function createSpotify(): StreamingService {
  return {
    describe: async ({ kind, id }) => describe(kind, id),
    find,
    searchURL: (text) =>
      `https://open.spotify.com/search/${encodeURIComponent(text)}`,
  };
}
