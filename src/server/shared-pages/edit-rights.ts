import { createHash, timingSafeEqual } from 'node:crypto';

import { nanoid } from 'nanoid';

import { type EditRights } from './store';

const DAY = 24 * 60 * 60 * 1000;

const hash = (key: string) => createHash('sha256').update(key).digest();

/** The right to change a new page. */
export type NewEditRights = {
  /** The key, for the page's creator only. */
  editKey: string;
  /** What to store. It doesn't reveal the key. */
  rights: EditRights;
};

/**
 * Creates the right to change a page. It only lasts a day, so that the page can
 * then be cached for long.
 */
export function createEditRights(): NewEditRights {
  const editKey = nanoid();
  const until = new Date(Date.now() + DAY).toISOString();
  return { editKey, rights: { keyHash: hash(editKey).toString('hex'), until } };
}

/**
 * Tells whether a page can't change any more.
 *
 * @param rights - Who can change the page.
 */
export function final(rights: EditRights | null): boolean {
  return rights === null || Date.now() >= Date.parse(rights.until);
}

/**
 * Tells whether a key lets someone change a page now.
 *
 * @param rights - Who can change the page.
 * @param editKey - The key they have.
 */
export function editable(rights: EditRights | null, editKey: string): boolean {
  return (
    rights !== null &&
    !final(rights) &&
    timingSafeEqual(Buffer.from(rights.keyHash, 'hex'), hash(editKey))
  );
}
