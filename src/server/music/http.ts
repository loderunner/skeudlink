import { type z } from 'zod';

import { NotFoundError, UpstreamError } from '@/server/errors';

const TIMEOUT = 6000;

/**
 * Sends a request to a music service. Failures and error statuses throw an
 * `UpstreamError`, which names the host only: some addresses contain a key.
 *
 * @param url - Address to request.
 * @param init - Options for `fetch`.
 */
export async function request(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const { host } = new URL(url);
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT),
      ...init,
    });
  } catch (error) {
    throw new UpstreamError(`${host} did not answer`, { cause: error });
  }
  if (response.status >= 400) {
    const { status } = response;
    throw new UpstreamError(`${host} answered ${status}`, { status });
  }
  return response;
}

/**
 * Requests JSON from a music service.
 *
 * @param url - Address to request.
 * @param schema - What the service should answer. Use `z.object`, not
 *   `z.strictObject`: services add fields without notice.
 * @param init - Options for `fetch`.
 */
export async function requestJSON<T>(
  url: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await request(url, init);
  const body: unknown = await response.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new UpstreamError(
      `${new URL(url).host} answered something unexpected`,
      { cause: result.error },
    );
  }
  return result.data;
}

/**
 * Turns the statuses that mean "this link leads nowhere" into a
 * `NotFoundError`. Some services answer 400 rather than 404.
 *
 * @param response - What reads the link.
 */
export async function unlessMissing<T>(response: Promise<T>): Promise<T> {
  try {
    return await response;
  } catch (error) {
    if (
      error instanceof UpstreamError &&
      (error.status === 404 || error.status === 400)
    ) {
      throw new NotFoundError('The link leads nowhere', { cause: error });
    }
    throw error;
  }
}
