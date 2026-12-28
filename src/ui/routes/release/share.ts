const canceled = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError';

/** How sharing ended, when there is something to say about it. */
export type ShareOutcome = 'copied' | 'failed' | undefined;

/**
 * Shares an address with the phone's share menu. Browsers without one copy it
 * instead. Browsers only allow it in response to a tap.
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
    return canceled(error) ? undefined : 'failed';
  }
}
