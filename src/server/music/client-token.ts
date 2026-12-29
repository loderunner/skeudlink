import { z } from 'zod';

import { requestJSON } from './http';

const MARGIN = 60;

const schema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
});

/** What identifies an app to a service. */
export type ClientCredentials = {
  /** The app's client ID. */
  id: string;
  /** The app's client secret. */
  secret: string;
};

/**
 * Creates a function that gets the token of an app, with the OAuth Client
 * Credentials flow. The token is kept until it expires.
 *
 * @param url - Where the service gives tokens.
 * @param credentials - What identifies the app.
 */
export function createClientToken(
  url: string,
  { id, secret }: ClientCredentials,
): () => Promise<string> {
  let current: Promise<string> | undefined;
  let expiry = 0;

  const ask = async () => {
    const basic = Buffer.from(`${id}:${secret}`).toString('base64');
    const answer = await requestJSON(url, schema, {
      method: 'POST',
      headers: {
        authorization: `Basic ${basic}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    expiry = Date.now() + (answer.expires_in - MARGIN) * 1000;
    return answer.access_token;
  };

  return async () => {
    if (current === undefined || Date.now() >= expiry) {
      // Requests sent meanwhile wait for the same token.
      expiry = Infinity;
      current = ask();
    }
    try {
      return await current;
    } catch (error) {
      current = undefined;
      throw error;
    }
  };
}
