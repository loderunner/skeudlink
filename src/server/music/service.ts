import { NotFoundError } from '@/server/errors';
import { createShareId, type PageStore } from '@/server/shared-pages';
import {
  type Release,
  type ReleaseKind,
  type ReleasePage,
  type SearchResult,
  type Service,
  type ServiceLink,
  SERVICES,
  type SharedPage,
  type ShareRequest,
} from '@/shared/api';
import { withSource } from '@/shared/release';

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
  type ReleaseDetails,
  type StreamingService,
} from './streaming-service';

const MAX_REDIRECTS = 5;
const MAX_SONGS = 8;
const MAX_ALBUMS = 8;

/** A release's page, and whether every service answered. */
export type FoundPage = {
  /** The page. */
  page: ReleasePage;
  /** Whether no service failed. If one did, try again soon. */
  complete: boolean;
};

/** What front-ends can do with music. */
export type MusicService = {
  /** Finds releases from a title or a link. */
  search: (text: string) => Promise<SearchResult>;
  /** Previews a release's page. Throws a `NotFoundError` if it doesn't exist. */
  getPreview: (kind: ReleaseKind, id: string) => Promise<FoundPage>;
  /** Creates a page with an ID of its own, however often it was shared. */
  sharePage: (request: ShareRequest) => Promise<SharedPage>;
  /** Reads a shared page. Throws a `NotFoundError` when it doesn't exist. */
  getSharedPage: (shareId: string) => Promise<FoundPage>;
  /** Reads what a shared page is about, without asking any service. */
  getSharedRelease: (shareId: string) => Promise<Release>;
};

/** What the music service needs. */
export type MusicServiceDeps = {
  /** Gives releases their ID. */
  catalog: Catalog;
  /** The other services. */
  services: Record<Exclude<Service, 'deezer'>, StreamingService>;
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

const deezerURL = ({ kind, id }: Release) =>
  `https://www.deezer.com/${kind === 'song' ? 'track' : 'album'}/${id}`;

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
    const { clues, url } = await services[service].describe(link);
    for (const clue of clues) {
      const candidates = await catalog.search(kind, searchText(clue));
      const match = findMatch(candidates, clue);
      if (match !== undefined) {
        const source = { service, url, exact: true };
        return { ...nothing, match: pickRelease(match), source };
      }
    }
    return clues.length === 0 ? nothing : searchCatalog(searchText(clues[0]));
  };

  // Anyone can call the API, so a link is only kept if it is about the release.
  const readSource = async (
    address: string,
    { kind, title, artist }: Release,
  ): Promise<ServiceLink | null> => {
    const link = parseMusicLink(new URL(address));
    if (link === undefined || link.service === 'deezer' || link.kind !== kind) {
      return null;
    }
    const { service } = link;
    const { clues, url } = await services[service].describe(link);
    const release: Clue = { title, artist, duration: null };
    return clues.some((clue) => findMatch([release], clue) !== undefined)
      ? { service, url, exact: true }
      : null;
  };

  const buildPage = async (
    kind: ReleaseKind,
    id: string,
    shared: ReleasePage | null,
  ): Promise<FoundPage> => {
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

    if (shared?.links.length === SERVICES.length) {
      return { page: shared, complete };
    }

    // A shared page still opens if Deezer has removed the release.
    const details =
      shared === null
        ? await catalog.get(kind, id)
        : ((await orUndefined(catalog.get(kind, id))) ?? {
            ...shared,
            duration: null,
            code: null,
            albumId: null,
            artists: [shared.artist],
            songs: [],
          });
    const album =
      details.albumId === null
        ? details
        : await orUndefined(catalog.get('album', details.albumId));
    const wanted = {
      ...details,
      albumCode: album?.code ?? null,
      albumTitle: album?.title ?? null,
    };

    const toLink = async (service: Service): Promise<ServiceLink> => {
      const kept = shared?.links.find((link) => link.service === service);
      if (kept !== undefined) {
        return kept;
      }
      if (service === 'deezer') {
        return { service, url: deezerURL(details), exact: true };
      }
      const { find, searchURL } = services[service];
      const url = await orUndefined(find(wanted));
      return url === undefined
        ? { service, url: searchURL(searchText(details)), exact: false }
        : { service, url, exact: true };
    };
    const findHue = async (cover: string | null) =>
      cover === null ? null : orUndefined(fetchCoverHue(cover));

    const [hue, links] = await Promise.all([
      shared?.hue ?? findHue(details.cover),
      Promise.all(SERVICES.map(toLink)),
    ]);
    return {
      page: {
        ...pickRelease(shared ?? details),
        hue: hue ?? null,
        links,
      },
      complete,
    };
  };

  const readShared = async (shareId: string) => {
    const page = await store.read(shareId);
    if (page === null) {
      throw new NotFoundError(`No page ${shareId}`);
    }
    return page;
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
    getPreview: async (kind, id) => buildPage(kind, id, null),
    sharePage: async ({ kind, id, source: address }) => {
      const { page: preview } = await buildPage(kind, id, null);
      let source: ServiceLink | null = null;
      if (address !== null) {
        try {
          source = await readSource(address, preview);
        } catch (error) {
          onServiceError(error);
        }
      }
      const page = withSource(preview, source);
      const shareId = createShareId();
      const links = page.links.filter((link) => link.exact);
      await store.create(shareId, { ...page, links });
      return { shareId, page };
    },
    getSharedPage: async (shareId) => {
      const shared = await readShared(shareId);
      return buildPage(shared.kind, shared.id, shared);
    },
    getSharedRelease: async (shareId) => pickRelease(await readShared(shareId)),
  };
}
