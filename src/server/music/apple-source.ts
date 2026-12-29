import { type ReleaseKind } from '@/shared/api';

import { type Clue } from './matching';
import { type WantedRelease } from './streaming-service';

/** A song or an album on Apple Music. */
export type AppleRelease = Clue & {
  /** Its address in one country's store. */
  url: string;
  /** Address of the cover. `null` when there is none. */
  cover: string | null;
};

/** What `AppleSource.get` reads. */
export type AppleReleaseId = {
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** Its ID on Apple Music. */
  id: string;
  /** Two-letter country of the store to read. */
  country: string;
};

/** Where to find what is on Apple Music. */
export type AppleSource = {
  /** Reads a release. `undefined` when it doesn't exist. */
  get: (release: AppleReleaseId) => Promise<AppleRelease | undefined>;
  /** Finds a release by the codes it has everywhere (ISRC, UPC). */
  findByCode: (release: WantedRelease) => Promise<AppleRelease | undefined>;
  /** Searches releases of one kind. */
  search: (kind: ReleaseKind, text: string) => Promise<AppleRelease[]>;
};
