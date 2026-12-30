import { get, put } from '@vercel/blob';

import { validShareId } from './share-id';
import {
  type PageStore,
  parseFile,
  serializeFile,
  type StoredPage,
} from './store';

/**
 * Keeps each shared page in its own private Vercel Blob, such as
 * `production/k7Rmq6.json`. Credentials come from the environment variables
 * Vercel sets for the store.
 *
 * @param prefix - Folder of the blobs.
 */
export function createBlobStore(prefix: string): PageStore {
  const write = async (
    shareId: string,
    stored: StoredPage,
    allowOverwrite: boolean,
  ) => {
    await put(`${prefix}/${shareId}.json`, serializeFile(stored), {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite,
    });
  };

  return {
    read: async (shareId) => {
      if (!validShareId(shareId)) {
        return null;
      }
      const result = await get(`${prefix}/${shareId}.json`, {
        access: 'private',
        // It may have just changed.
        useCache: false,
      });
      return result === null || result.statusCode !== 200
        ? null
        : parseFile(await new Response(result.stream).text());
    },
    create: async (shareId, stored) => write(shareId, stored, false),
    update: async (shareId, stored) => write(shareId, stored, true),
  };
}
