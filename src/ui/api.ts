import {
  type ReleaseKind,
  type ReleasePage,
  releasePageSchema,
  type SearchResult,
  searchResultSchema,
  type SharedPage,
  sharedPageSchema,
  type ShareRequest,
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
export async function fetchPreview(
  kind: ReleaseKind,
  id: string,
): Promise<ReleasePage> {
  const routes = kind === 'song' ? client.songs : client.albums;
  const response = await routes[':id{[0-9]+}'].$get({ param: { id } });
  return releasePageSchema.parse(await read(response));
}

/**
 * `POST /api/v1/pages`.
 *
 * @param request - What to share.
 * @returns The new page, with its ID.
 */
export async function sharePage(request: ShareRequest): Promise<SharedPage> {
  const response = await client.pages.$post({ json: request });
  return sharedPageSchema.parse(await read(response));
}

/**
 * `GET /api/v1/pages/:shareId`.
 *
 * @param shareId - ID of the page.
 */
export async function fetchPage(shareId: string): Promise<ReleasePage> {
  const response = await client.pages[':shareId'].$get({ param: { shareId } });
  return releasePageSchema.parse(await read(response));
}
