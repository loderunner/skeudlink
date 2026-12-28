import { z } from 'zod';

import { type ReleasePage, releasePageSchema } from '@/shared/api';

/**
 * Where shared pages are kept. A page is written once and never changes. It only
 * has exact links, so there can be fewer than services.
 */
export type PageStore = {
  /** Reads a page. `null` when it doesn't exist. */
  read: (shareId: string) => Promise<ReleasePage | null>;
  /** Writes a new page. Fails if the ID is taken. */
  create: (shareId: string, page: ReleasePage) => Promise<void>;
};

const fileSchema = z.strictObject({
  version: z.literal(1),
  page: releasePageSchema,
});

/**
 * Parses a stored page.
 *
 * @param text - Contents of the stored file.
 */
export function parseFile(text: string): ReleasePage {
  return fileSchema.parse(JSON.parse(text)).page;
}

/**
 * Serializes a page for storage.
 *
 * @param page - The page to store.
 */
export function serializeFile(page: ReleasePage): string {
  return JSON.stringify(fileSchema.parse({ version: 1, page }));
}
