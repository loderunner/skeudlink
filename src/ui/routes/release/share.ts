import { z } from 'zod';

const named = (error: unknown, name: string) =>
  error instanceof DOMException && error.name === name;

/** How sharing ended, when there is something to say about it. */
export type ShareOutcome = 'copied' | 'blocked' | 'failed' | undefined;

export const shareOutcomeSchema: z.ZodType<ShareOutcome> = z
  .enum(['copied', 'blocked', 'failed'])
  .optional();

/**
 * Shares an address with the phone's share menu. Browsers without one copy it
 * instead. Browsers only allow it shortly after a tap: later, it is `blocked`,
 * and works with another tap.
 *
 * @param url - The address to share.
 */
export async function share(url: string): Promise<ShareOutcome> {
  try {
    if ('share' in navigator) {
      await navigator.share({ url });
      return undefined;
    }
    await window.navigator.clipboard.writeText(url);
    return 'copied';
  } catch (error) {
    if (named(error, 'AbortError')) {
      return undefined;
    }
    return named(error, 'NotAllowedError') ? 'blocked' : 'failed';
  }
}
