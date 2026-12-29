import { z } from 'zod';

import {
  type ReleasePage,
  releasePageSchema,
  type Service,
  SERVICES,
} from '@/shared/api';

/** A shared page, as it is kept. */
export type SavedPage = {
  /** The page. */
  page: ReleasePage;
  /**
   * Services whose terms forbid saving the link that was found. The page links
   * to a search instead, until the link is found again.
   */
  temporary: Service[];
};

/**
 * Where shared pages are kept. A page is written once and never changes.
 */
export type PageStore = {
  /** Reads a page. `null` when it doesn't exist. */
  read: (shareId: string) => Promise<SavedPage | null>;
  /** Writes a new page. Fails if the ID is taken. */
  create: (shareId: string, saved: SavedPage) => Promise<void>;
};

const fileSchema = z.strictObject({
  version: z.literal(1),
  page: releasePageSchema,
  // Older files don't have it.
  temporary: z.array(z.enum(SERVICES)).default([]),
});

/**
 * Parses a stored page.
 *
 * @param text - Contents of the stored file.
 */
export function parseFile(text: string): SavedPage {
  const { page, temporary } = fileSchema.parse(JSON.parse(text));
  return { page, temporary };
}

/**
 * Serializes a page for storage.
 *
 * @param saved - The page to store.
 */
export function serializeFile(saved: SavedPage): string {
  return JSON.stringify(fileSchema.parse({ version: 1, ...saved }));
}
