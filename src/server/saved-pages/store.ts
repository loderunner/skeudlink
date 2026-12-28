import { z } from 'zod';

import {
  type ReleaseKind,
  type ReleasePage,
  releasePageSchema,
} from '@/shared/api';

/** A page as it is kept. It only has exact links, so there can be fewer. */
export type SavedPage = Omit<ReleasePage, 'saved'>;

/** Where shared pages are kept. */
export type PageStore = {
  /** Reads a page. `null` when nobody has shared it. */
  read: (kind: ReleaseKind, id: string) => Promise<SavedPage | null>;
  /**
   * Replaces a page with `update(latest)`. If someone else writes in between, it
   * calls `update` again. Nothing is written if `update` returns what it got.
   *
   * @returns The page as stored.
   */
  update: (
    kind: ReleaseKind,
    id: string,
    update: (page: SavedPage | null) => SavedPage,
  ) => Promise<SavedPage>;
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
export function parseFile(text: string): SavedPage {
  const { saved: _saved, ...page } = fileSchema.parse(JSON.parse(text)).page;
  return page;
}

/**
 * Serializes a page for storage.
 *
 * @param page - The page to store.
 */
export function serializeFile(page: SavedPage): string {
  return JSON.stringify(
    fileSchema.parse({ version: 1, page: { ...page, saved: true } }),
  );
}

/**
 * Adds to a saved page the exact links it lacks. Links it has never change.
 *
 * @param current - The page as stored. `null` when it isn't yet.
 * @param found - The page to save.
 * @returns `current` itself when there is nothing to add.
 */
export function fillPage(
  current: SavedPage | null,
  { saved: _saved, ...found }: ReleasePage,
): SavedPage {
  const exact = found.links.filter((link) => link.exact);
  if (current === null) {
    return { ...found, links: exact };
  }
  const kept = new Set(current.links.map(({ service }) => service));
  const added = exact.filter(({ service }) => !kept.has(service));
  if (added.length === 0) {
    return current;
  }
  const all = new Map(
    [...added, ...current.links].map((link) => [link.service, link]),
  );
  const links = found.links.flatMap(({ service }) => all.get(service) ?? []);
  return { ...current, links };
}
