import {
  type ReleaseKind,
  type ReleasePage,
  releasePageSchema,
  type SearchResult,
  searchResultSchema,
} from '@/shared/api';
import { createSkeudlinkClient } from '@/shared/client';

const client = createSkeudlinkClient('');

/** The API answered with an error status. */
export class ApiError extends Error {
  override name = 'ApiError';

  /** HTTP status code. */
  readonly status: number;

  /** @param status - HTTP status code. */
  constructor(status: number) {
    super(`Request failed with status ${status}`);
    this.status = status;
  }
}

type JSONResponse = { ok: boolean; status: number; json(): Promise<unknown> };

const read = async (response: JSONResponse): Promise<unknown> => {
  if (!response.ok) {
    throw new ApiError(response.status);
  }
  return response.json();
};

/**
 * `GET /api/v1/search`.
 *
 * @param q - A title, or a link to a song or an album.
 */
export async function fetchSearch(q: string): Promise<SearchResult> {
  const response = await client.search.$get({ query: { q } });
  return searchResultSchema.parse(await read(response));
}

/**
 * `GET /api/v1/songs/:id` or `GET /api/v1/albums/:id`.
 *
 * @param kind - Whether it is a song or an album.
 * @param id - ID of the release.
 */
export async function fetchRelease(
  kind: ReleaseKind,
  id: string,
): Promise<ReleasePage> {
  const routes = kind === 'song' ? client.songs : client.albums;
  const response = await routes[':id{[0-9]+}'].$get({ param: { id } });
  return releasePageSchema.parse(await read(response));
}

/** Params of `saveRelease`. */
export type SaveReleaseParams = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** ID of the release. */
  id: string;
  /** Address of the link that led to the page, if any. */
  source: string | null;
};

/**
 * `PUT /api/v1/songs/:id` or `PUT /api/v1/albums/:id`. The request outlives the
 * page, since sharing often leaves for another app.
 *
 * @param params - The page to save.
 */
export async function saveRelease({
  kind,
  id,
  source,
}: SaveReleaseParams): Promise<ReleasePage> {
  const routes = kind === 'song' ? client.songs : client.albums;
  const response = await routes[':id{[0-9]+}'].$put(
    { param: { id }, json: { source } },
    { init: { keepalive: true } },
  );
  return releasePageSchema.parse(await read(response));
}
