import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { validShareId } from './share-id';
import {
  type PageStore,
  parseFile,
  serializeFile,
  type StoredPage,
} from './store';

const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Keeps shared pages in local files, for development.
 *
 * @param directory - Where to put the files. Created when needed.
 */
export function createFileStore(directory: string): PageStore {
  const write = async (shareId: string, stored: StoredPage, flag: string) => {
    await mkdir(directory, { recursive: true });
    const path = join(directory, `${shareId}.json`);
    await writeFile(path, serializeFile(stored), { flag });
  };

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
    create: async (shareId, stored) => write(shareId, stored, 'wx'),
    update: async (shareId, stored) => write(shareId, stored, 'w'),
  };
}
