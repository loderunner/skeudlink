import { z } from 'zod';

import { NotFoundError, UpstreamError } from '@/server/errors';
import { type Candidate, type ReleaseKind } from '@/shared/api';

import { requestJSON } from './http';
import { findMatch, searchText } from './matching';
import {
  type ReleaseDetails,
  type StreamingService,
  summarize,
} from './streaming-service';

const API = 'https://api.deezer.com';
const NOT_FOUND = 800;

/** Deezer's catalog, which gives releases their ID. Its API needs no key. */
export type Catalog = {
  /** Searches songs or albums. */
  search: (kind: ReleaseKind, text: string) => Promise<ReleaseDetails[]>;
  /** Reads a release. Throws a `NotFoundError` when it doesn't exist. */
  get: (kind: ReleaseKind, id: string) => Promise<ReleaseDetails>;
};

const coverShape = {
  cover_medium: z.string().nullish(),
  cover_xl: z.string().nullish(),
};
const artistSchema = z.object({ name: z.string() });

const trackSchema = z.object({
  id: z.number(),
  title: z.string(),
  duration: z.number(),
  isrc: z.string().optional(),
  artist: artistSchema,
  contributors: z.array(artistSchema).optional(),
  album: z.object({ id: z.number(), ...coverShape }),
});

const albumSchema = z.object({
  id: z.number(),
  title: z.string(),
  upc: z.string().optional(),
  artist: artistSchema,
  contributors: z.array(artistSchema).optional(),
  tracks: z
    .object({ data: z.array(z.object({ title: z.string() })) })
    .optional(),
  ...coverShape,
});

// Errors come with a 200 status.
const errorSchema = z.object({ error: z.object({ code: z.number() }) });

type Covers = { cover_medium?: string | null; cover_xl?: string | null };
type CoverSize = keyof Covers;

const fromTrack = (
  track: z.infer<typeof trackSchema>,
  size: CoverSize,
): ReleaseDetails => ({
  kind: 'song',
  id: String(track.id),
  title: track.title,
  artist: track.artist.name,
  cover: track.album[size] ?? null,
  duration: track.duration,
  code: track.isrc ?? null,
  albumId: String(track.album.id),
  artists: track.contributors?.map(({ name }) => name) ?? [track.artist.name],
  songs: [],
});

const fromAlbum = (
  album: z.infer<typeof albumSchema>,
  size: CoverSize,
): ReleaseDetails => ({
  kind: 'album',
  id: String(album.id),
  title: album.title,
  artist: album.artist.name,
  cover: album[size] ?? null,
  duration: null,
  code: album.upc ?? null,
  albumId: null,
  artists: album.contributors?.map(({ name }) => name) ?? [album.artist.name],
  songs: album.tracks?.data.map(({ title }) => title) ?? [],
});

const query = async <T>(path: string, schema: z.ZodType<T>): Promise<T> => {
  const answer = await requestJSON(
    `${API}${path}`,
    z.union([errorSchema, schema]),
  );
  const failure = errorSchema.safeParse(answer);
  if (failure.success) {
    const { code } = failure.data.error;
    throw code === NOT_FOUND
      ? new NotFoundError(`No ${path} on Deezer`)
      : new UpstreamError(`Deezer answered error ${code}`);
  }
  return schema.parse(answer);
};

/** Creates the client of Deezer's catalog. */
export function createDeezer(): Catalog {
  return {
    search: async (kind, text) => {
      const params = new URLSearchParams({ q: text, limit: '25' });
      if (kind === 'song') {
        const schema = z.object({ data: z.array(trackSchema) });
        const { data } = await query(
          `/search/track?${params.toString()}`,
          schema,
        );
        return data.map((track) => fromTrack(track, 'cover_medium'));
      }
      const schema = z.object({ data: z.array(albumSchema) });
      const { data } = await query(
        `/search/album?${params.toString()}`,
        schema,
      );
      return data.map((album) => fromAlbum(album, 'cover_medium'));
    },
    get: async (kind, id) =>
      kind === 'song'
        ? fromTrack(await query(`/track/${id}`, trackSchema), 'cover_xl')
        : fromAlbum(await query(`/album/${id}`, albumSchema), 'cover_xl'),
  };
}

const toURL = (kind: ReleaseKind, id: string) =>
  `https://www.deezer.com/${kind === 'song' ? 'track' : 'album'}/${id}`;

/**
 * Creates the Deezer client. Most releases come from its catalog, so finding
 * them again is easy.
 *
 * @param catalog - Deezer's catalog.
 */
export function createDeezerLinks(catalog: Catalog): StreamingService {
  const search = async (
    kind: ReleaseKind,
    text: string,
  ): Promise<Candidate[]> => {
    const found = await catalog.search(kind, text);
    return found.map(({ id, title, artist, cover, duration }) => ({
      url: toURL(kind, id ?? ''),
      title,
      artist,
      cover,
      duration,
    }));
  };
  return {
    describe: async ({ kind, id }) => {
      const release = await catalog.get(kind, id);
      return { clues: [release], cover: release.cover };
    },
    find: async (release) => {
      const { kind, id } = release;
      if (id !== null) {
        return { url: toURL(kind, id), candidates: null, missing: false };
      }
      const candidates = await search(kind, searchText(release));
      return summarize(candidates, findMatch(candidates, release)?.url);
    },
    search: async ({ kind, title, artist }) =>
      search(kind, searchText({ title, artist, duration: null })),
    searchURL: (text) =>
      `https://www.deezer.com/search/${encodeURIComponent(text)}`,
  };
}
