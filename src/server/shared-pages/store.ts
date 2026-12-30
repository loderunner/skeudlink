import { z } from 'zod';

import { type ReleasePage, releasePageSchema } from '@/shared/api';

/** Who can change a page, and for how long. */
export type EditRights = {
  /** SHA-256 of the key that its creator has, in hexadecimal. */
  keyHash: string;
  /** When the page becomes final, as an ISO 8601 date. */
  until: string;
};

/** A page as it is stored. */
export type StoredPage = {
  /** The page. */
  page: ReleasePage;
  /** Who can change it. `null` when nobody can. */
  edit: EditRights | null;
};

/** Where shared pages are kept. */
export type PageStore = {
  /** Reads a page, as it was last written. `null` when it doesn't exist. */
  read: (shareId: string) => Promise<StoredPage | null>;
  /** Writes a new page. Fails if the ID is taken. */
  create: (shareId: string, stored: StoredPage) => Promise<void>;
  /** Writes a page again. */
  update: (shareId: string, stored: StoredPage) => Promise<void>;
};

const fileSchema = z.strictObject({
  version: z.literal(1),
  page: releasePageSchema,
  // The first pages were final from the start.
  edit: z
    .strictObject({ keyHash: z.string(), until: z.iso.datetime() })
    .nullable()
    .default(null),
});

/**
 * Parses a stored page.
 *
 * @param text - Contents of the stored file.
 */
export function parseFile(text: string): StoredPage {
  const { page, edit } = fileSchema.parse(JSON.parse(text));
  return { page, edit };
}

/**
 * Serializes a page for storage.
 *
 * @param stored - The page to store.
 */
export function serializeFile(stored: StoredPage): string {
  return JSON.stringify(fileSchema.parse({ version: 1, ...stored }));
}
