import {
  BlobNotFoundError,
  BlobPreconditionFailedError,
  get,
  head,
  put,
} from '@vercel/blob';

import { type PageStore, parseFile, serializeFile } from './store';

const MAX_ATTEMPTS = 5;

const readETag = async (pathname: string): Promise<string | undefined> => {
  try {
    return (await head(pathname)).etag;
  } catch (error) {
    if (error instanceof BlobNotFoundError) {
      return undefined;
    }
    throw error;
  }
};

const readPage = async (pathname: string) => {
  // The CDN may serve the previous version for a minute after a write.
  const result = await get(pathname, { access: 'private', useCache: false });
  if (result === null || result.statusCode !== 200) {
    return null;
  }
  return parseFile(await new Response(result.stream).text());
};

// Whether the write went through. `false`: someone else wrote first.
const write = async (
  pathname: string,
  body: string,
  etag: string | undefined,
) => {
  try {
    await put(pathname, body, {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      ...(etag === undefined
        ? { allowOverwrite: false }
        : { allowOverwrite: true, ifMatch: etag }),
    });
    return true;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) {
      return false;
    }
    // The SDK has no dedicated error for a blob that already exists.
    if (etag === undefined && (await readETag(pathname)) !== undefined) {
      return false;
    }
    throw error;
  }
};

/**
 * Keeps each shared page in its own private Vercel Blob, such as
 * `production/song/3135556.json`. Writes are conditional on the ETag, so two
 * people who share the same page at once can't undo each other's. Credentials
 * come from the environment variables Vercel sets for the store.
 *
 * @param prefix - First folder of the blobs' pathnames.
 */
export function createBlobStore(prefix: string): PageStore {
  return {
    read: async (kind, id) => readPage(`${prefix}/${kind}/${id}.json`),
    update: async (kind, id, change) => {
      const pathname = `${prefix}/${kind}/${id}.json`;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        // ETag first: if the content changes before it is read, the write is
        // refused and retried.
        const etag = await readETag(pathname);
        const current = etag === undefined ? null : await readPage(pathname);
        const next = change(current);
        if (
          next === current ||
          (await write(pathname, serializeFile(next), etag))
        ) {
          return next;
        }
      }
      throw new Error(`${pathname} changed during ${MAX_ATTEMPTS} attempts`);
    },
  };
}
