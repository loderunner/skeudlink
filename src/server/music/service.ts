import { NotFoundError } from '@/server/errors';
import {
  type Release,
  type ReleaseKind,
  type ReleasePage,
  type SearchResult,
  type Service,
  type ServiceLink,
  SERVICES,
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
  /** Reads a release. Throws a `NotFoundError` when it doesn't exist. */
  getRelease: (kind: ReleaseKind, id: string) => Promise<Release>;
  /** Finds a release on every service. */
  getPage: (kind: ReleaseKind, id: string) => Promise<FoundPage>;
};

/** What the music service needs. */
export type MusicServiceDeps = {
  /** Gives releases their ID. */
  catalog: Catalog;
  /** The other services. */
  services: Record<Exclude<Service, 'deezer'>, StreamingService>;
  /** Finds the hue of a cover. */
  fetchCoverHue: (cover: string) => Promise<number | null>;
  /** Called when a page is missing something because a service failed. */
  onServiceError: (error: unknown) => void;
};

const nothing: SearchResult = { match: null, songs: [], albums: [] };

const toRelease = ({
  kind,
  id,
  title,
  artist,
  cover,
}: ReleaseDetails): Release => ({ kind, id, title, artist, cover });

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
  fetchCoverHue,
  onServiceError,
}: MusicServiceDeps): MusicService {
  const searchCatalog = async (text: string): Promise<SearchResult> => {
    const [songs, albums] = await Promise.all([
      catalog.search('song', text),
      catalog.search('album', text),
    ]);
    return {
      match: null,
      songs: withoutDuplicates(songs).slice(0, MAX_SONGS).map(toRelease),
      albums: withoutDuplicates(albums).slice(0, MAX_ALBUMS).map(toRelease),
    };
  };

  const openLink = async (link: MusicLink): Promise<SearchResult> => {
    const { service, kind, id } = link;
    if (service === 'deezer') {
      const release = await catalog.get(kind, id);
      return { ...nothing, match: toRelease(release) };
    }
    const clues = await services[service].describe(link);
    for (const clue of clues) {
      const candidates = await catalog.search(kind, searchText(clue));
      const match = findMatch(candidates, clue);
      if (match !== undefined) {
        return { ...nothing, match: toRelease(match) };
      }
    }
    return clues.length === 0 ? nothing : searchCatalog(searchText(clues[0]));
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
    getRelease: async (kind, id) => toRelease(await catalog.get(kind, id)),
    getPage: async (kind, id) => {
      const details = await catalog.get(kind, id);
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
      const release = { ...details, albumCode: album?.code ?? null };

      const toLink = async (service: Service): Promise<ServiceLink> => {
        if (service === 'deezer') {
          return { service, url: deezerURL(release), exact: true };
        }
        const { find, searchURL } = services[service];
        const url = await orUndefined(find(release));
        return url === undefined
          ? { service, url: searchURL(searchText(release)), exact: false }
          : { service, url, exact: true };
      };
      const [hue, links] = await Promise.all([
        release.cover === null
          ? null
          : orUndefined(fetchCoverHue(release.cover)),
        Promise.all(SERVICES.map(toLink)),
      ]);
      return {
        page: { ...toRelease(release), hue: hue ?? null, links },
        complete,
      };
    },
  };
}
