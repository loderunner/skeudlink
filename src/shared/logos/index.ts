import {
  siApplemusic,
  siBandcamp,
  siDeezer,
  siSoundcloud,
  siSpotify,
  siYoutube,
} from 'simple-icons';

import { type Service } from '@/shared/api';

/** The logo of each service: an SVG path, in a square of 24. */
export const SERVICE_LOGOS: Record<Service, string> = {
  spotify: siSpotify.path,
  apple: siApplemusic.path,
  youtube: siYoutube.path,
  deezer: siDeezer.path,
  soundcloud: siSoundcloud.path,
  bandcamp: siBandcamp.path,
};
