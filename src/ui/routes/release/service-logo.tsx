import {
  siApplemusic,
  siBandcamp,
  siDeezer,
  type SimpleIcon,
  siSoundcloud,
  siSpotify,
  siYoutube,
} from 'simple-icons';

import { type Service } from '@/shared/api';

const LOGOS: Record<Service, SimpleIcon> = {
  spotify: siSpotify,
  apple: siApplemusic,
  youtube: siYoutube,
  deezer: siDeezer,
  soundcloud: siSoundcloud,
  bandcamp: siBandcamp,
};

/** Props of `ServiceLogo`. */
export type ServiceLogoProps = {
  /** The service. */
  service: Service;
  /** Size of the logo. */
  className: string;
};

/** A service's logo, for decoration: its name is always next to it. */
export function ServiceLogo({ service, className }: ServiceLogoProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d={LOGOS[service].path} fill="currentColor" />
    </svg>
  );
}
