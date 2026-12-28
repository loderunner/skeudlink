import { ArrowUpRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import {
  siApplemusic,
  siDeezer,
  type SimpleIcon,
  siSpotify,
  siYoutube,
} from 'simple-icons';

import { type Service, type ServiceLink, SERVICES } from '@/shared/api';

const LOGOS: Record<Service, SimpleIcon> = {
  spotify: siSpotify,
  apple: siApplemusic,
  youtube: siYoutube,
  deezer: siDeezer,
};

type RowProps = {
  service: Service;
  link: ServiceLink | undefined;
};

function Row({ service, link }: RowProps) {
  const { title, path } = LOGOS[service];
  const Icon = link?.exact === false ? MagnifyingGlassIcon : ArrowUpRightIcon;
  return (
    <a
      href={link?.url}
      aria-label={link?.exact === false ? `Search on ${title}` : title}
      aria-disabled={link === undefined}
      className="group flex min-h-15 items-center gap-4 rounded-full bg-card px-6 text-xl font-semibold transition hover:scale-102 active:scale-98 aria-disabled:animate-pulse"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7">
        <path d={path} fill="currentColor" />
      </svg>
      <span className="flex-1">{title}</span>
      {link !== undefined && (
        <Icon
          weight="bold"
          aria-hidden="true"
          className="size-5 text-soft transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
        />
      )}
    </a>
  );
}

/** Props of `ServiceLinks`. */
export type ServiceLinksProps = {
  /** The links. `undefined` while they load. */
  links: ServiceLink[] | undefined;
};

/** One large link per service. A magnifying glass marks the ones that search. */
export function ServiceLinks({ links }: ServiceLinksProps) {
  return (
    <ul className="flex flex-col gap-2.5">
      {SERVICES.map((service) => (
        <li key={service}>
          <Row
            service={service}
            link={links?.find((link) => link.service === service)}
          />
        </li>
      ))}
    </ul>
  );
}
