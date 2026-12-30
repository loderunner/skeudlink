/** How sharing ended, when there is something to say about it. */
export type ShareOutcome = 'copied' | 'failed' | undefined;

/**
 * Shares an address with the phone's share menu. Browsers without one copy it
 * instead. Browsers only allow it shortly after a tap.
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
    const closed = error instanceof DOMException && error.name === 'AbortError';
    return closed ? undefined : 'failed';
  }
}
