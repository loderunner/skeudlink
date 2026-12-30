import { z } from 'zod';

/** Longest accepted search, so the field and the API agree. */
export const QUERY_LIMIT = 500;

/** What a page can be about. */
export const RELEASE_KINDS = ['song', 'album'] as const;

/** What a page can be about. */
export type ReleaseKind = (typeof RELEASE_KINDS)[number];

/** Music services a page links to, in display order. */
export const SERVICES = [
  'spotify',
  'apple',
  'soundcloud',
  'youtube',
  'deezer',
  'bandcamp',
] as const;

/** A music service. */
export type Service = (typeof SERVICES)[number];

/** What each service is called. */
export const SERVICE_NAMES: Record<Service, string> = {
  spotify: 'Spotify',
  apple: 'Apple Music',
  youtube: 'YouTube',
  deezer: 'Deezer',
  soundcloud: 'SoundCloud',
  bandcamp: 'Bandcamp',
};

/** A song or an album. */
export type Release = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /**
   * Deezer ID, unique for its kind. `null` for what isn't on Deezer, and is only
   * known through a link to another service.
   */
  id: string | null;
  /** Title. */
  title: string;
  /** Main artist. */
  artist: string;
  /** Address of the cover. `null` when there is none. */
  cover: string | null;
};

const releaseShape = {
  kind: z.enum(RELEASE_KINDS).describe('Whether it is a song or an album.'),
  id: z
    .string()
    .nullable()
    .describe('Deezer ID, unique for its kind. `null` if not on Deezer.'),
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

/** Everything on a shared page. */
export type ReleasePage = Release & {
  /** OKLCH hue of the cover. `null` when the cover is gray or missing. */
  hue: number | null;
  /** One link per service that was chosen, in display order. */
  links: ServiceLink[];
};

export const releasePageSchema: z.ZodType<ReleasePage> = z.strictObject({
  ...releaseShape,
  hue: z.number().nullable().describe('OKLCH hue of the cover, if any.'),
  links: z.array(serviceLinkSchema).describe('One link per chosen service.'),
});

/** Something found on a service, for people to choose. */
export type Candidate = {
  /** Address on the service. */
  url: string;
  /** Title, as the service writes it. */
  title: string;
  /** Artist or channel, as the service writes it. */
  artist: string;
  /** Address of the cover. `null` when there is none. */
  cover: string | null;
  /** Length in seconds. `null` when unknown. */
  duration: number | null;
};

const candidateShape = {
  url: z.string().describe('Address on the service.'),
  title: z.string().describe('Title, as the service writes it.'),
  artist: z.string().describe('Artist or channel.'),
  cover: z.string().nullable().describe('Address of the cover, if any.'),
  duration: z.number().nullable().describe('Length in seconds, if known.'),
};

export const candidateSchema: z.ZodType<Candidate> =
  z.strictObject(candidateShape);

/** What was found on one service, before a page is shared. */
export type PreviewLink = {
  /** The service. */
  service: Service;
  /** Address of the release. `null` when there is no certain match. */
  url: string | null;
  /** Address of a search for the release. */
  searchURL: string;
  /** Whether the service answered that it has nothing like it. */
  missing: boolean;
  /** Everything the service found. `null` when it wasn't searched. */
  candidates: Candidate[] | null;
};

export const previewLinkSchema: z.ZodType<PreviewLink> = z.strictObject({
  service: z.enum(SERVICES).describe('The service.'),
  url: z.string().nullable().describe('Address of the release, if certain.'),
  searchURL: z.string().describe('Address of a search for the release.'),
  missing: z.boolean().describe('Whether the service has nothing like it.'),
  candidates: z
    .array(candidateSchema)
    .nullable()
    .describe('What the service found. `null` when it was not searched.'),
});

/** What a page can be made of, before it is shared. */
export type Preview = Release & {
  /** OKLCH hue of the cover. `null` when the cover is gray or missing. */
  hue: number | null;
  /** One entry per service, in display order. */
  links: PreviewLink[];
};

export const previewSchema: z.ZodType<Preview> = z.strictObject({
  ...releaseShape,
  hue: z.number().nullable().describe('OKLCH hue of the cover, if any.'),
  links: z.array(previewLinkSchema).describe('One entry per service.'),
});

/** A service to put on a page. */
export type ChosenLink = {
  /** The service. */
  service: Service;
  /** Address of the release there. `null` to link to a search. */
  url: string | null;
};

/** Body of `POST /api/v1/pages`. */
export type ShareRequest = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** Deezer ID of the release. `null` if it isn't on Deezer. */
  id: string | null;
  /**
   * Address of the pasted link, if any. The page takes its cover, and everything
   * else for a release without a Deezer ID.
   */
  source: string | null;
  /** The services to link to. At most one link for each. */
  links: ChosenLink[];
};

const addressSchema = z.url({ protocol: /^https?$/ }).max(QUERY_LIMIT);

const chosenLinksSchema: z.ZodType<ChosenLink[], ChosenLink[]> = z
  .array(
    z.strictObject({
      service: z.enum(SERVICES).describe('The service.'),
      url: addressSchema
        .nullable()
        .describe('Address of the release. `null` to link to a search.'),
    }),
  )
  .min(1)
  .refine(
    (links) =>
      new Set(links.map(({ service }) => service)).size === links.length,
    { message: 'Only one link per service' },
  )
  .describe('The services to link to.');

export const shareRequestSchema: z.ZodType<ShareRequest, ShareRequest> = z
  .strictObject({
    kind: z.enum(RELEASE_KINDS).describe('Whether it is a song or an album.'),
    id: z
      .string()
      .regex(/^\d{1,20}$/)
      .nullable()
      .describe('Deezer ID of the release, if it is on Deezer.'),
    source: addressSchema
      .nullable()
      .describe('The pasted link, if any. Required without a Deezer ID.'),
    links: chosenLinksSchema,
  })
  .refine(({ id, source }) => id !== null || source !== null, {
    path: ['source'],
    message: 'Required without an ID',
  });

/** Body of `PUT /api/v1/pages/:shareId`. */
export type PageUpdate = {
  /** The key that came with the page when it was created. */
  editKey: string;
  /** The services to link to. At most one link for each. */
  links: ChosenLink[];
};

export const pageUpdateSchema: z.ZodType<PageUpdate, PageUpdate> =
  z.strictObject({
    editKey: z
      .string()
      .min(1)
      .max(QUERY_LIMIT)
      .describe('The key that came with the page when it was created.'),
    links: chosenLinksSchema,
  });

/** A page that was just created. */
export type CreatedPage = {
  /** ID of the page. Its address is `/:shareId`. */
  shareId: string;
  /** The page. */
  page: ReleasePage;
  /** Lets its creator change the page, for a day. Keep it private. */
  editKey: string;
};

export const createdPageSchema: z.ZodType<CreatedPage> = z.strictObject({
  shareId: z.string().describe('ID of the page. Its address is `/:shareId`.'),
  page: releasePageSchema.describe('The page.'),
  editKey: z.string().describe('Lets its creator change the page, for a day.'),
});

/** What was found for a search or a pasted link. */
export type SearchResult = {
  /** The release a pasted link is about, when there is no doubt. */
  match: Release | null;
  /** The pasted link itself. `null` for a title, or for a Deezer link. */
  source: ServiceLink | null;
  /** What the pasted link is about, when Deezer doesn't seem to have it. */
  pasted: Release | null;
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
  pasted: releaseSchema
    .nullable()
    .describe('What the pasted link is about, when Deezer lacks it.'),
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

/** Query string of `GET /api/v1/candidates`. */
export type CandidatesQuery = {
  /** The service to search. */
  service: Service;
  /** Whether to look for songs or albums. */
  kind: ReleaseKind;
  /** Title of the release. */
  title: string;
  /** Main artist. */
  artist: string;
};

export const candidatesQuerySchema: z.ZodType<
  CandidatesQuery,
  CandidatesQuery
> = z.strictObject({
  service: z.enum(SERVICES).describe('The service to search.'),
  kind: z.enum(RELEASE_KINDS).describe('Whether to look for songs or albums.'),
  title: z.string().min(1).max(QUERY_LIMIT).describe('Title of the release.'),
  artist: z.string().max(QUERY_LIMIT).describe('Main artist.'),
});

/** Query string of `GET /api/v1/songs/:id` and `GET /api/v1/albums/:id`. */
export type PreviewQuery = {
  /** Address of the pasted link that led there, if any, for its cover. */
  source?: string;
};

export const previewQuerySchema: z.ZodType<PreviewQuery, PreviewQuery> =
  z.strictObject({
    source: addressSchema
      .optional()
      .describe('The pasted link that led there, if any, for its cover.'),
  });

/** Query string of `GET /api/v1/previews` and `GET /api/v1/links`. */
export type LinkQuery = {
  /** A link to a song or an album. */
  url: string;
};

export const linkQuerySchema: z.ZodType<LinkQuery, LinkQuery> = z.strictObject({
  url: z
    .string()
    .trim()
    .min(1)
    .max(QUERY_LIMIT)
    .describe('A link to a song or an album.'),
});

/** What a link is about. */
export type LinkDescription = Candidate & {
  /** The service it opens. */
  service: Service;
};

export const linkDescriptionSchema: z.ZodType<LinkDescription> = z.strictObject(
  {
    ...candidateShape,
    service: z.enum(SERVICES).describe('The service it opens.'),
  },
);
