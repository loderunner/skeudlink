import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { type ReleaseKind } from '@/shared/api';

import { type PageStore, parseFile, serializeFile } from './store';

const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Keeps shared pages in local files, for development. Updates run one at a time,
 * so only one process may use the directory.
 *
 * @param directory - Where to put the files. Created when needed.
 */
export function createFileStore(directory: string): PageStore {
  let queue: Promise<unknown> = Promise.resolve();
  const pathOf = (kind: ReleaseKind, id: string) =>
    join(directory, kind, `${id}.json`);

  const read: PageStore['read'] = async (kind, id) => {
    try {
      return parseFile(await readFile(pathOf(kind, id), 'utf8'));
    } catch (error) {
      if (missing(error)) {
        return null;
      }
      throw error;
    }
  };

  const update: PageStore['update'] = async (kind, id, change) => {
    const run = async () => {
      const current = await read(kind, id);
      const next = change(current);
      if (next !== current) {
        const path = pathOf(kind, id);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(`${path}.tmp`, serializeFile(next));
        await rename(`${path}.tmp`, path);
      }
      return next;
    };
    const result = queue.then(run, run);
    queue = result.catch(() => undefined);
    return result;
  };

  return { read, update };
}
