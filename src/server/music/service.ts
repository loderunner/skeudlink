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

/** A shared page with all of its links. */
export type OpenedPage = {
  /** The page. */
  page: ReleasePage;
  /** Whether some links were found just now, and may only be kept briefly. */
  temporary: boolean;
  /** Whether no service failed. If one did, try again soon. */
  complete: boolean;
};

/** What front-ends can do with music. */
export type MusicService = {
  /** Finds releases from a title or a link. */
  search: (text: string) => Promise<SearchResult>;
  /** Previews a release's page. Throws a `NotFoundError` if it doesn't exist. */
  getPreview: (kind: ReleaseKind, id: string) => Promise<FoundPreview>;
  /** Previews a page about what a link opens, for what isn't on Deezer. */
  getLinkPreview: (address: string) => Promise<FoundPreview>;
  /** Lists what looks like a release on one service. */
  getCandidates: (query: CandidatesQuery) => Promise<Candidate[]>;
  /** Describes a link. Throws a `NotFoundError` if it isn't about music. */
  getLink: (address: string) => Promise<LinkDescription>;
  /** Creates a page with an ID of its own, however often it was shared. */
  sharePage: (request: ShareRequest) => Promise<SharedPage>;
  /**
   * Reads a shared page as it was saved: links that couldn't be saved open a
   * search. Throws a `NotFoundError` when it doesn't exist.
   */
  getSharedPage: (shareId: string) => Promise<ReleasePage>;
  /** Reads a shared page, and finds the links that couldn't be saved. */
  openSharedPage: (shareId: string) => Promise<OpenedPage>;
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

// Deezer doesn't have the release, so nothing else is known about it.
const withoutDetails = (
  release: Release,
  duration: number | null,
): ReleaseDetails => ({
  ...pickRelease(release),
  duration,
  code: null,
  albumId: null,
  artists: [release.artist],
  songs: [],
});

// A release that is only known through a link.
const fromDescription = (
  { kind }: MusicLink,
  { clues: [clue], cover }: Description,
): ReleaseDetails => {
  const { title, artist, duration } = clue;
  return withoutDetails({ kind, id: null, title, artist, cover }, duration);
};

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
        return { ...nothing, match: pickRelease(match), source };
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

  const createPreview = async (
    details: ReleaseDetails,
    source: MusicLink | null,
  ): Promise<FoundPreview> => {
    let complete = true;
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
      const { find, searchURL, temporary = false } = services[service];
      const pasted = source?.service === service;
      const finding = pasted
        ? { url: source.url, candidates: null, missing: false }
        : await orUndefined(find(wanted));
      return {
        service,
        url: finding?.url ?? null,
        temporary: temporary && !pasted && finding?.url !== undefined,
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

  const getDetails = async ({ kind, id, source }: ShareRequest) => {
    if (id !== null) {
      return catalog.get(kind, id);
    }
    const { link, description } = await readLink(source ?? '');
    return fromDescription(link, description);
  };

  const readPage = async (shareId: string) => {
    const saved = await store.read(shareId);
    if (saved === null) {
      throw new NotFoundError(`No page ${shareId}`);
    }
    return saved;
  };

  const findAgain = async (page: ReleasePage, temporary: Service[]) => {
    const details =
      page.id === null
        ? withoutDetails(page, null)
        : await catalog.get(page.kind, page.id);
    const wanted = { ...details, albumCode: null, albumTitle: null };
    const toLink = async (link: ServiceLink): Promise<ServiceLink> => {
      const { service } = link;
      if (!temporary.includes(service)) {
        return link;
      }
      const { url } = await services[service].find(wanted);
      return url === undefined ? link : { service, url, exact: true };
    };
    return { ...page, links: await Promise.all(page.links.map(toLink)) };
  };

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
    getPreview: async (kind, id) =>
      createPreview(await catalog.get(kind, id), null),
    getLinkPreview: async (address) => {
      const { link, description } = await readLink(address);
      return createPreview(fromDescription(link, description), link);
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
      const details = await getDetails(shared);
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
      const temporary = shared.links
        .filter(({ url, temporary: found }) => found === true && url !== null)
        .map(({ service }) => service);
      const search = (link: ServiceLink): ServiceLink => ({
        service: link.service,
        url: services[link.service].searchURL(searchText(details)),
        exact: false,
      });
      const saved = links.map((link) =>
        temporary.includes(link.service) ? search(link) : link,
      );
      const shareId = createShareId();
      await store.create(shareId, {
        page: { ...page, links: saved },
        temporary,
      });
      return { shareId, page };
    },
    getSharedPage: async (shareId) => (await readPage(shareId)).page,
    openSharedPage: async (shareId) => {
      const { page, temporary } = await readPage(shareId);
      if (temporary.length === 0) {
        return { page, temporary: false, complete: true };
      }
      try {
        const found = await findAgain(page, temporary);
        return { page: found, temporary: true, complete: true };
      } catch (error) {
        onServiceError(error);
        return { page, temporary: true, complete: false };
      }
    },
  };
}
