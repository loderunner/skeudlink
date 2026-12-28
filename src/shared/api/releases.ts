import { z } from 'zod';

/** Longest accepted search, so the field and the API agree. */
export const QUERY_LIMIT = 500;

/** What a page can be about. */
export const RELEASE_KINDS = ['song', 'album'] as const;

/** What a page can be about. */
export type ReleaseKind = (typeof RELEASE_KINDS)[number];

/** Music services a page links to, in display order. */
export const SERVICES = ['spotify', 'apple', 'youtube', 'deezer'] as const;

/** A music service. */
export type Service = (typeof SERVICES)[number];

/** A song or an album. */
export type Release = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** Deezer ID, unique for its kind. */
  id: string;
  /** Title. */
  title: string;
  /** Main artist. */
  artist: string;
  /** Address of the cover. `null` when there is none. */
  cover: string | null;
};

const releaseShape = {
  kind: z.enum(RELEASE_KINDS).describe('Whether it is a song or an album.'),
  id: z.string().describe('Deezer ID, unique for its kind.'),
  title: z.string().describe('Title.'),
  artist: z.string().describe('Main artist.'),
  cover: z.string().nullable().describe('Address of the cover, if any.'),
};

export const releaseSchema: z.ZodType<Release> = z.strictObject(releaseShape);

/** Where to listen to a release on one service. */
export type ServiceLink = {
  /** The service. */
  service: Service;
  /** Address on the service. */
  url: string;
  /** Whether it opens the release itself, rather than a search for it. */
  exact: boolean;
};

export const serviceLinkSchema: z.ZodType<ServiceLink> = z.strictObject({
  service: z.enum(SERVICES).describe('The service.'),
  url: z.string().describe('Address on the service.'),
  exact: z
    .boolean()
    .describe('Whether it opens the release, rather than a search for it.'),
});

/** Everything on a release's page. */
export type ReleasePage = Release & {
  /** OKLCH hue of the cover. `null` when the cover is gray or missing. */
  hue: number | null;
  /** One link per service, in display order. */
  links: ServiceLink[];
};

export const releasePageSchema: z.ZodType<ReleasePage> = z.strictObject({
  ...releaseShape,
  hue: z.number().nullable().describe('OKLCH hue of the cover, if any.'),
  links: z.array(serviceLinkSchema).describe('One link per service.'),
});

/** Body of `POST /api/v1/pages`. */
export type ShareRequest = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** Deezer ID of the release. */
  id: string;
  /** Address of the link that led to the release. `null` without one. */
  source: string | null;
};

export const shareRequestSchema: z.ZodType<ShareRequest, ShareRequest> =
  z.strictObject({
    kind: z.enum(RELEASE_KINDS).describe('Whether it is a song or an album.'),
    id: z
      .string()
      .regex(/^\d{1,20}$/)
      .describe('Deezer ID of the release.'),
    source: z
      .url()
      .max(QUERY_LIMIT)
      .nullable()
      .describe('Address of the link that led to the release, if any.'),
  });

/** A page that was just shared. */
export type SharedPage = {
  /** ID of the page. Its address is `/:shareId`. */
  shareId: string;
  /** The page. */
  page: ReleasePage;
};

export const sharedPageSchema: z.ZodType<SharedPage> = z.strictObject({
  shareId: z.string().describe('ID of the page. Its address is `/:shareId`.'),
  page: releasePageSchema.describe('The page.'),
});

/** What was found for a search or a pasted link. */
export type SearchResult = {
  /** The release a pasted link is about, when there is no doubt. */
  match: Release | null;
  /** The pasted link itself. `null` without a match, or for a Deezer link. */
  source: ServiceLink | null;
  /** Songs, best first. */
  songs: Release[];
  /** Albums, best first. */
  albums: Release[];
};

export const searchResultSchema: z.ZodType<SearchResult> = z.strictObject({
  match: releaseSchema
    .nullable()
    .describe('The release a pasted link is about, when there is no doubt.'),
  source: serviceLinkSchema
    .nullable()
    .describe('The pasted link itself, unless it is a Deezer link.'),
  songs: z.array(releaseSchema).describe('Songs, best first.'),
  albums: z.array(releaseSchema).describe('Albums, best first.'),
});

/** Query string of `GET /api/v1/search`. */
export type SearchQuery = {
  /** A title, or a link to a song or an album. */
  q: string;
};

export const searchQuerySchema: z.ZodType<SearchQuery, SearchQuery> =
  z.strictObject({
    q: z
      .string()
      .trim()
      .min(1)
      .max(QUERY_LIMIT)
      .describe('A title, or a link to a song or an album.'),
  });
