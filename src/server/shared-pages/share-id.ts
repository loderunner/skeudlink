import { customAlphabet } from 'nanoid';

// No lookalikes, so an address can be read aloud, and no vowels, so it never
// spells a word. `vercel-output.ts` routes addresses of this length.
const ALPHABET = '6789BCDFGHJKLMNPQRTWbcdfghjkmnpqrtwz';
const LENGTH = 6;

const VALID = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);

/** Creates the ID of a shared page. */
export const createShareId = customAlphabet(ALPHABET, LENGTH);

/**
 * Tells whether a text can be the ID of a shared page. Check it before using it
 * in a path.
 *
 * @param text - Any text.
 */
export function validShareId(text: string): boolean {
  return VALID.test(text);
}
