import { type Release } from '@/shared/api';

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
  /** Ways to read the title and artist, most likely first. */
  clues: Clue[];
  /** The link's address, without tracking. */
  url: string;
};

/** A service whose links can be read, and where releases can be found. */
export type StreamingService = {
  /** Describes the song or album a link is about. */
  describe: (link: MusicLink) => Promise<Description>;
  /** Finds a release's address. `undefined` when it isn't there. */
  find: (release: WantedRelease) => Promise<string | undefined>;
  /** Address of a search on the service, for when `find` can't tell. */
  searchURL: (text: string) => string;
};
