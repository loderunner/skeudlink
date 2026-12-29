import { z } from 'zod';

import { type Candidate, type ReleaseKind } from '@/shared/api';

import { type ClientCredentials, createClientToken } from './client-token';
import { requestJSON, unlessMissing } from './http';
import { type Clue, findMatch, searchText } from './matching';
import {
  type StreamingService,
  summarize,
  type WantedRelease,
} from './streaming-service';
import { readUploadTitle } from './upload-title';

const embedSchema = z.object({
  title: z.string(),
  author_name: z.string(),
  thumbnail_url: z.string().nullish(),
});

const uploadSchema = z.object({
  title: z.string(),
  permalink_url: z.string(),
  artwork_url: z.string().nullish(),
  duration: z.number(),
  isrc: z.string().nullish(),
  metadata_artist: z.string().nullish(),
  user: z.object({ username: z.string() }),
});

const searchSchema = z.object({ collection: z.array(uploadSchema) });

type Upload = z.infer<typeof uploadSchema>;

const API = 'https://api.soundcloud.com';
const TOKENS = 'https://secure.soundcloud.com/oauth/token';
const PATHS = { song: 'tracks', album: 'playlists' } as const;
const MAX_RESULTS = '20';
const MAX_GAP = 5;

// SoundCloud adds parameters that count visits.
const toURL = ({ permalink_url: address }: Upload) => {
  const { origin, pathname } = new URL(address);
  return `${origin}${pathname}`;
};

const toCandidate = (upload: Upload): Candidate => ({
  url: toURL(upload),
  title: upload.title,
  artist: upload.metadata_artist ?? upload.user.username,
  cover: upload.artwork_url ?? null,
  duration: upload.duration / 1000,
});

const readClues = (upload: Upload): (Clue & { url: string })[] => {
  const { title, artist, url, duration } = toCandidate(upload);
  const clues = readUploadTitle(title, artist);
  return clues.map((clue) => ({ ...clue, duration, url }));
};

// Anyone can upload anything under any title: excerpts, edits, sped up songs.
const findUpload = (uploads: Upload[], release: WantedRelease) => {
  const { kind, code, duration } = release;
  if (kind === 'album') {
    return findMatch(uploads.flatMap(readClues), release)?.url;
  }
  const same =
    code === null ? undefined : uploads.find(({ isrc }) => isrc === code);
  if (same !== undefined) {
    return toURL(same);
  }
  const close = uploads.filter(
    (upload) =>
      duration === null ||
      Math.abs(upload.duration / 1000 - duration) <= MAX_GAP,
  );
  return findMatch(close.flatMap(readClues), release)?.url;
};

/**
 * Creates the SoundCloud client. Reading a link needs no key.
 *
 * @param credentials - What identifies the app to SoundCloud's API, to find
 *   releases. It needs an Artist Pro plan. Without it, nothing is found.
 */
export function createSoundCloud(
  credentials: ClientCredentials | undefined,
): StreamingService {
  const getToken =
    credentials === undefined
      ? undefined
      : createClientToken(TOKENS, credentials);

  const query = async (
    kind: ReleaseKind,
    text: string,
  ): Promise<Upload[] | undefined> => {
    if (getToken === undefined) {
      return undefined;
    }
    const params = new URLSearchParams({
      q: text,
      limit: MAX_RESULTS,
      linked_partitioning: 'true',
    });
    if (kind === 'album') {
      params.set('show_tracks', 'false');
    }
    const { collection } = await requestJSON(
      `${API}/${PATHS[kind]}?${params.toString()}`,
      searchSchema,
      { headers: { authorization: `OAuth ${await getToken()}` } },
    );
    return collection;
  };

  return {
    describe: async ({ url }) => {
      const params = new URLSearchParams({ url, format: 'json' });
      const embed = await unlessMissing(
        requestJSON(
          `https://soundcloud.com/oembed?${params.toString()}`,
          embedSchema,
        ),
      );
      const { title, author_name: author, thumbnail_url: cover } = embed;
      const suffix = ` by ${author}`;
      const name = title.endsWith(suffix)
        ? title.slice(0, -suffix.length)
        : title;
      return { clues: readUploadTitle(name, author), cover: cover ?? null };
    },
    find: async (release) => {
      const uploads = await query(release.kind, searchText(release));
      return uploads === undefined
        ? { url: undefined, candidates: [], missing: false }
        : summarize(uploads.map(toCandidate), findUpload(uploads, release));
    },
    search: async ({ kind, title, artist }) => {
      const text = searchText({ title, artist, duration: null });
      return (await query(kind, text))?.map(toCandidate) ?? [];
    },
    searchURL: (text) =>
      `https://soundcloud.com/search?${new URLSearchParams({ q: text }).toString()}`,
  };
}
