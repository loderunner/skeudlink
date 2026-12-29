import { type Candidate, type Release } from '@/shared/api';

import { type Clue } from './matching';
import { type MusicLink } from './music-link';

/** A release with what helps to find it on other services. */
export type ReleaseDetails = Release &
  Clue & {
    /** The recording's (ISRC) or album's (UPC) code. `null` when unknown. */
    code: string | null;
    /** Deezer ID of the album a song is on. `null` for albums. */
    albumId: string | null;
    /** Every credited artist, the main one first. */
    artists: string[];
    /** Titles of an album's songs. Empty for songs and in search results. */
    songs: string[];
  };

/** A release to find on another service. */
export type WantedRelease = ReleaseDetails & {
  /** UPC of the album, or of the album a song is on. `null` when unknown. */
  albumCode: string | null;
  /** Title of the album, or of the album a song is on. `null` when unknown. */
  albumTitle: string | null;
};

/** What a service knows about one of its links. */
export type Description = {
  /** Ways to read the title and artist, most likely first. Never empty. */
  clues: [Clue, ...Clue[]];
  /** Address of the cover. `null` when there is none. */
  cover: string | null;
};

/** How looking for a release went. */
export type Finding = {
  /** Its address. `undefined` without a certain match. */
  url: string | undefined;
  /** Everything that was found. `null` when nothing was searched. */
  candidates: Candidate[] | null;
  /** Whether the service surely has nothing like it. */
  missing: boolean;
};

/** What to search for when people choose by themselves. */
export type CandidateSearch = Pick<Release, 'kind' | 'title' | 'artist'>;

/** A service whose links can be read, and where releases can be found. */
export type StreamingService = {
  /**
   * Whether the service's terms forbid saving the links it finds. They are then
   * found again when a page is opened. Links that people choose are saved.
   */
  temporary?: boolean;
  /** Describes the song or album a link is about. */
  describe: (link: MusicLink) => Promise<Description>;
  /** Finds a release's address. */
  find: (release: WantedRelease) => Promise<Finding>;
  /** Lists what looks like a release, best first. */
  search: (release: CandidateSearch) => Promise<Candidate[]>;
  /** Address of a search on the service, for when `find` can't tell. */
  searchURL: (text: string) => string;
};

/**
 * Sums up a search. Finding nothing at all means that the service doesn't have
 * the release; finding only other things leaves a doubt.
 *
 * @param candidates - Everything the service found.
 * @param url - Address of the one that is the release, if any.
 */
export function summarize(
  candidates: Candidate[],
  url: string | undefined,
): Finding {
  return { url, candidates, missing: candidates.length === 0 };
}
