import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { validShareId } from './share-id';
import { type PageStore, parseFile, serializeFile } from './store';

const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Keeps shared pages in local files, for development.
 *
 * @param directory - Where to put the files. Created when needed.
 */
export function createFileStore(directory: string): PageStore {
  return {
    read: async (shareId) => {
      if (!validShareId(shareId)) {
        return null;
      }
      try {
        return parseFile(
          await readFile(join(directory, `${shareId}.json`), 'utf8'),
        );
      } catch (error) {
        if (missing(error)) {
          return null;
        }
        throw error;
      }
    },
    create: async (shareId, saved) => {
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, `${shareId}.json`),
        serializeFile(saved),
        {
          flag: 'wx',
        },
      );
    },
  };
}
