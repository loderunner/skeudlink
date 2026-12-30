import { z } from 'zod';

import {
  type Candidate,
  candidateSchema,
  type CandidatesQuery,
  type LinkDescription,
  linkDescriptionSchema,
  type Preview,
  previewSchema,
  type ReleaseKind,
  type ReleasePage,
  releasePageSchema,
  type SearchResult,
  searchResultSchema,
  type CreatedPage,
  createdPageSchema,
  type PageUpdate,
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

/** What to preview: a release on Deezer, or what a link is about. */
export type PreviewSource = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** ID of the release. `null` if it isn't on Deezer. */
  id: string | null;
  /** Address of the pasted link, if any. Required without an ID. */
  source: string | null;
};

/**
 * `GET /api/v1/songs/:id`, `GET /api/v1/albums/:id` or `GET /api/v1/previews`.
 *
 * @param source - What to preview.
 */
export async function fetchPreview({
  kind,
  id,
  source,
}: PreviewSource): Promise<Preview> {
  if (id === null) {
    const query = { url: source ?? '' };
    const response = await client.previews.$get({ query });
    return previewSchema.parse(await read(response));
  }
  const routes = kind === 'song' ? client.songs : client.albums;
  const response = await routes[':id{[0-9]+}'].$get({
    param: { id },
    query: source === null ? {} : { source },
  });
  return previewSchema.parse(await read(response));
}

/**
 * `GET /api/v1/candidates`.
 *
 * @param query - What to look for, and on which service.
 */
export async function fetchCandidates(
  query: CandidatesQuery,
): Promise<Candidate[]> {
  const response = await client.candidates.$get({ query });
  return z.array(candidateSchema).parse(await read(response));
}

/**
 * `GET /api/v1/links`.
 *
 * @param url - A link to a song or an album.
 */
export async function fetchLink(url: string): Promise<LinkDescription> {
  const response = await client.links.$get({ query: { url } });
  return linkDescriptionSchema.parse(await read(response));
}

/**
 * `POST /api/v1/pages`.
 *
 * @param request - What the page is about.
 * @returns The new page, with its ID, and the key to change it.
 */
export async function createPage(request: ShareRequest): Promise<CreatedPage> {
  const response = await client.pages.$post({ json: request });
  return createdPageSchema.parse(await read(response));
}

/**
 * `PUT /api/v1/pages/:shareId`. It goes on if the tab is closed.
 *
 * @param shareId - ID of the page.
 * @param update - What to change, and the key to do so.
 */
export async function updatePage(
  shareId: string,
  update: PageUpdate,
): Promise<ReleasePage> {
  const response = await client.pages[':shareId'].$put(
    { param: { shareId }, json: update },
    { init: { keepalive: true } },
  );
  return releasePageSchema.parse(await read(response));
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
