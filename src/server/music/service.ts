import { NotFoundError, ValidationError } from '@/server/errors';
import { createShareId, type PageStore } from '@/server/shared-pages';
import {
  type Candidate,
  type CandidatesQuery,
  type LinkDescription,
  type Preview,
  type PreviewLink,
  type Release,
  type ReleaseKind,
  type ReleasePage,
  type SearchResult,
  type Service,
  SERVICE_NAMES,
  type ServiceLink,
  SERVICES,
  type SharedPage,
  type ShareRequest,
} from '@/shared/api';

import { type Catalog } from './deezer';
import { request } from './http';
import { type Clue, findMatch, searchText } from './matching';
import {
  findURL,
  type MusicLink,
  parseMusicLink,
  shortLink,
} from './music-link';
import {
  type Description,
  type ReleaseDetails,
  type StreamingService,
} from './streaming-service';

const MAX_REDIRECTS = 5;
const MAX_SONGS = 8;
const MAX_ALBUMS = 8;

/** A preview, and whether every service answered. */
export type FoundPreview = {
  /** The preview. */
  preview: Preview;
  /** Whether no service failed. If one did, try again soon. */
  complete: boolean;
};

/** What front-ends can do with music. */
export type MusicService = {
  /** Finds releases from a title or a link. */
  search: (text: string) => Promise<SearchResult>;
  /**
   * Previews a release's page, with the cover of the link that led to it, if
   * any. Throws a `NotFoundError` if the release doesn't exist.
   */
  getPreview: (
    kind: ReleaseKind,
    id: string,
    source: string | null,
  ) => Promise<FoundPreview>;
  /** Previews a page about what a link opens, for what isn't on Deezer. */
  getLinkPreview: (address: string) => Promise<FoundPreview>;
  /** Lists what looks like a release on one service. */
  getCandidates: (query: CandidatesQuery) => Promise<Candidate[]>;
  /** Describes a link. Throws a `NotFoundError` if it isn't about music. */
  getLink: (address: string) => Promise<LinkDescription>;
  /** Creates a page with an ID of its own, however often it was shared. */
  sharePage: (request: ShareRequest) => Promise<SharedPage>;
  /** Reads a shared page. Throws a `NotFoundError` when it doesn't exist. */
  getSharedPage: (shareId: string) => Promise<ReleasePage>;
};

/** What the music service needs. */
export type MusicServiceDeps = {
  /** Gives releases their ID. */
  catalog: Catalog;
  /** Where to find releases. */
  services: Record<Service, StreamingService>;
  /** Where shared pages are kept. */
  store: PageStore;
  /** Finds the hue of a cover. */
  fetchCoverHue: (cover: string) => Promise<number | null>;
  /** Called when something is missing because a service failed. */
  onServiceError: (error: unknown) => void;
};

type ReleaseSource = Pick<ShareRequest, 'kind' | 'id' | 'source'>;

type FoundRelease = {
  details: ReleaseDetails;
  // Where the release is from, when it isn't on Deezer.
  link: MusicLink | null;
  complete: boolean;
};

const nothing: SearchResult = {
  match: null,
  source: null,
  pasted: null,
  songs: [],
  albums: [],
};

const pickRelease = ({ kind, id, title, artist, cover }: Release): Release => ({
  kind,
  id,
  title,
  artist,
  cover,
});

// Deezer lists the same song once per album it is on.
const withoutDuplicates = (releases: ReleaseDetails[]) => {
  const key = ({ title, artist }: Clue) => `${title}\n${artist}`.toLowerCase();
  const seen = new Set<string>();
  return releases.filter((release) => {
    const added = !seen.has(key(release));
    seen.add(key(release));
    return added;
  });
};

const followShortLink = async (url: URL): Promise<MusicLink | undefined> => {
  let current: URL | null = url;
  for (let count = 0; count < MAX_REDIRECTS && current !== null; count++) {
    const link = parseMusicLink(current);
    if (link !== undefined || !shortLink(current)) {
      return link;
    }
    const response = await request(current.href, { redirect: 'manual' });
    const location = response.headers.get('location');
    current = location === null ? null : URL.parse(location, current.href);
  }
  return undefined;
};

// A release that is only known through a link.
const fromDescription = (
  { kind }: MusicLink,
  { clues: [clue], cover }: Description,
): ReleaseDetails => ({
  kind,
  id: null,
  title: clue.title,
  artist: clue.artist,
  duration: clue.duration,
  cover,
  code: null,
  albumId: null,
  artists: [clue.artist],
  songs: [],
});

// People expect the cover they saw where they copied the link. YouTube has none,
// only pictures of the video.
const withCoverOf = <T extends Release>(
  release: T,
  { service }: MusicLink,
  { cover }: Description,
): T =>
  service === 'youtube' || cover === null ? release : { ...release, cover };

// People may choose any version of a song, but anyone can call the API: a link
// must at least open music on the service it is for.
const readChosenURL = (service: Service, address: string) => {
  const link = parseMusicLink(new URL(address));
  if (link?.service !== service) {
    const message = `Not a link to ${SERVICE_NAMES[service]}`;
    throw new ValidationError([{ path: 'links', message }]);
  }
  return link.url;
};

/**
 * Creates the music service.
 *
 * @param deps - The catalog and the services to link to.
 */
export function createMusicService({
  catalog,
  services,
  store,
  fetchCoverHue,
  onServiceError,
}: MusicServiceDeps): MusicService {
  const searchCatalog = async (text: string): Promise<SearchResult> => {
    const [songs, albums] = await Promise.all([
      catalog.search('song', text),
      catalog.search('album', text),
    ]);
    return {
      ...nothing,
      songs: withoutDuplicates(songs).slice(0, MAX_SONGS).map(pickRelease),
      albums: withoutDuplicates(albums).slice(0, MAX_ALBUMS).map(pickRelease),
    };
  };

  const openLink = async (link: MusicLink): Promise<SearchResult> => {
    const { service, kind, id } = link;
    if (service === 'deezer') {
      const release = await catalog.get(kind, id);
      return { ...nothing, match: pickRelease(release) };
    }
    const description = await services[service].describe(link);
    const source = { service, url: link.url, exact: true };
    for (const clue of description.clues) {
      const candidates = await catalog.search(kind, searchText(clue));
      const match = findMatch(candidates, clue);
      if (match !== undefined) {
        const release = withCoverOf(match, link, description);
        return { ...nothing, match: pickRelease(release), source };
      }
    }
    const pasted = pickRelease(fromDescription(link, description));
    const similar = await searchCatalog(searchText(description.clues[0]));
    return similar.songs.length === 0 && similar.albums.length === 0
      ? { ...nothing, match: pasted, source }
      : { ...similar, pasted, source };
  };

  const readLink = async (address: string) => {
    const url = findURL(address);
    const link = url === undefined ? undefined : await followShortLink(url);
    if (link === undefined) {
      throw new NotFoundError('Not a link to a song or an album');
    }
    return {
      link,
      description: await services[link.service].describe(link),
    };
  };

  const findRelease = async ({
    kind,
    id,
    source,
  }: ReleaseSource): Promise<FoundRelease> => {
    if (id === null) {
      const { link, description } = await readLink(source ?? '');
      const details = fromDescription(link, description);
      return { details, link, complete: true };
    }
    if (source === null) {
      const details = await catalog.get(kind, id);
      return { details, link: null, complete: true };
    }
    const [details, read] = await Promise.all([
      catalog.get(kind, id),
      // Deezer's cover will do.
      readLink(source).catch((error: unknown) => {
        onServiceError(error);
        return null;
      }),
    ]);
    return {
      details:
        read === null
          ? details
          : withCoverOf(details, read.link, read.description),
      link: null,
      complete: read !== null,
    };
  };

  const createPreview = async (found: FoundRelease): Promise<FoundPreview> => {
    const { details, link: source } = found;
    let { complete } = found;
    const orUndefined = async <T>(promise: Promise<T>) => {
      try {
        return await promise;
      } catch (error) {
        complete = false;
        onServiceError(error);
        return undefined;
      }
    };

    const album =
      details.albumId === null
        ? details
        : await orUndefined(catalog.get('album', details.albumId));
    const wanted = {
      ...details,
      albumCode: album?.code ?? null,
      albumTitle: album?.title ?? null,
    };

    const toLink = async (service: Service): Promise<PreviewLink> => {
      const { find, searchURL } = services[service];
      const finding =
        source?.service === service
          ? { url: source.url, candidates: null, missing: false }
          : await orUndefined(find(wanted));
      return {
        service,
        url: finding?.url ?? null,
        searchURL: searchURL(searchText(details)),
        missing: finding?.missing ?? false,
        candidates: finding?.candidates ?? null,
      };
    };

    const [hue, links] = await Promise.all([
      orUndefined(findHue(details.cover)),
      Promise.all(SERVICES.map(toLink)),
    ]);
    return {
      preview: { ...pickRelease(details), hue: hue ?? null, links },
      complete,
    };
  };

  const findHue = async (cover: string | null) =>
    cover === null ? null : fetchCoverHue(cover);

  return {
    search: async (text) => {
      const url = findURL(text);
      if (url === undefined) {
        return searchCatalog(text);
      }
      try {
        const link = await followShortLink(url);
        return link === undefined ? nothing : await openLink(link);
      } catch (error) {
        if (error instanceof NotFoundError) {
          return nothing;
        }
        throw error;
      }
    },
    getPreview: async (kind, id, source) =>
      createPreview(await findRelease({ kind, id, source })),
    getLinkPreview: async (address) => {
      const { link, description } = await readLink(address);
      const details = fromDescription(link, description);
      return createPreview({ details, link, complete: true });
    },
    getCandidates: async ({ service, ...release }) =>
      services[service].search(release),
    getLink: async (address) => {
      const { link, description } = await readLink(address);
      const { title, artist, duration } = description.clues[0];
      return {
        service: link.service,
        url: link.url,
        title,
        artist,
        duration,
        cover: description.cover,
      };
    },
    sharePage: async (shared) => {
      const chosen = new Map(
        shared.links.map(({ service, url }) => [
          service,
          url === null ? null : readChosenURL(service, url),
        ]),
      );
      const { details } = await findRelease(shared);
      const hue = await findHue(details.cover).catch((error: unknown) => {
        onServiceError(error);
        return null;
      });
      const links = SERVICES.flatMap((service): ServiceLink[] => {
        const url = chosen.get(service);
        if (url === undefined) {
          return [];
        }
        const search = services[service].searchURL(searchText(details));
        return [{ service, url: url ?? search, exact: url !== null }];
      });
      const page = { ...pickRelease(details), hue, links };
      const shareId = createShareId();
      await store.create(shareId, page);
      return { shareId, page };
    },
    getSharedPage: async (shareId) => {
      const page = await store.read(shareId);
      if (page === null) {
        throw new NotFoundError(`No page ${shareId}`);
      }
      return page;
    },
  };
}
