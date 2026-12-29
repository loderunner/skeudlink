import { sign } from 'node:crypto';

import { z } from 'zod';

import { UpstreamError } from '@/server/errors';

import { type AppleRelease, type AppleSource } from './apple-source';
import { requestJSON } from './http';
import { findMatch } from './matching';

const API = 'https://api.music.apple.com/v1/catalog';
const TOKEN_LIFETIME = 60 * 60;
const TYPES = { song: 'songs', album: 'albums' } as const;

/** A MusicKit key of an Apple developer account. */
export type AppleMusicKey = {
  /** The account's Team ID. */
  teamId: string;
  /** The key's ID. */
  keyId: string;
  /** Contents of the key's `.p8` file. */
  privateKey: string;
};

const listSchema = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        name: z.string(),
        artistName: z.string(),
        durationInMillis: z.number().optional(),
        url: z.string(),
        artwork: z.object({ url: z.string() }).optional(),
      }),
    }),
  ),
});

const searchSchema = z.object({
  results: z.object({
    songs: listSchema.optional(),
    albums: listSchema.optional(),
  }),
});

const toReleases = ({ data }: z.infer<typeof listSchema>): AppleRelease[] =>
  data.map(({ attributes }) => ({
    title: attributes.name,
    artist: attributes.artistName,
    duration:
      attributes.durationInMillis === undefined
        ? null
        : attributes.durationInMillis / 1000,
    url: attributes.url,
    cover:
      attributes.artwork?.url.replace('{w}', '600').replace('{h}', '600') ??
      null,
  }));

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const createTokenSource = ({ teamId, keyId, privateKey }: AppleMusicKey) => {
  let current = { value: '', expiry: 0 };
  return () => {
    const now = Math.floor(Date.now() / 1000);
    if (now >= current.expiry - 60) {
      const expiry = now + TOKEN_LIFETIME;
      const content = `${encode({ alg: 'ES256', kid: keyId })}.${encode({ iss: teamId, iat: now, exp: expiry })}`;
      const signature = sign('sha256', Buffer.from(content), {
        // Some dashboards store line breaks as "\n".
        key: privateKey.replaceAll(String.raw`\n`, '\n'),
        dsaEncoding: 'ieee-p1363',
      });
      current = {
        value: `${content}.${signature.toString('base64url')}`,
        expiry,
      };
    }
    return current.value;
  };
};

/**
 * Creates the client of the Apple Music API.
 *
 * @param key - Key that signs the requests.
 * @param country - Two-letter country of the store to search.
 */
export function createAppleMusicAPI(
  key: AppleMusicKey,
  country: string,
): AppleSource {
  const getToken = createTokenSource(key);

  const query = async <T>(path: string, schema: z.ZodType<T>) =>
    requestJSON(`${API}/${path}`, schema, {
      headers: { authorization: `Bearer ${getToken()}` },
    });

  return {
    get: async ({ kind, id, country: store }) => {
      try {
        const list = await query(`${store}/${TYPES[kind]}/${id}`, listSchema);
        return toReleases(list).at(0);
      } catch (error) {
        if (error instanceof UpstreamError && error.status === 404) {
          return undefined;
        }
        throw error;
      }
    },
    findByCode: async (release) => {
      const { kind, code } = release;
      if (code === null) {
        return undefined;
      }
      const filter = kind === 'song' ? 'filter[isrc]' : 'filter[upc]';
      const params = new URLSearchParams({ [filter]: code });
      const found = toReleases(
        await query(
          `${country}/${TYPES[kind]}?${params.toString()}`,
          listSchema,
        ),
      );
      // A recording can be on several albums, under slightly different titles.
      return findMatch(found, release) ?? found.at(0);
    },
    search: async (kind, text) => {
      const type = TYPES[kind];
      const params = new URLSearchParams({
        term: text,
        types: type,
        limit: '25',
      });
      const { results } = await query(
        `${country}/search?${params.toString()}`,
        searchSchema,
      );
      const list = results[type];
      return list === undefined ? [] : toReleases(list);
    },
  };
}
