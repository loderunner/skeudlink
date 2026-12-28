import { ArrowUpRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { type ReactNode } from 'react';

import { type Service, SERVICE_NAMES, type ServiceLink } from '@/shared/api';

import { ServiceLogo } from './service-logo';

/** Props of `ServiceRow`. */
export type ServiceRowProps = {
  /** The service. */
  service: Service;
  /** Where it goes. `undefined` while it loads. */
  link: ServiceLink | undefined;
  /** Whether to fade it, because it won't be on the page. */
  faded?: boolean;
  /** Something to say about the link. */
  children?: ReactNode;
};

/** A large link to a service. A magnifying glass marks the ones that search. */
export function ServiceRow({
  service,
  link,
  faded = false,
  children,
}: ServiceRowProps) {
  const name = SERVICE_NAMES[service];
  const Icon = link?.exact === false ? MagnifyingGlassIcon : ArrowUpRightIcon;
  return (
    <a
      href={link?.url}
      aria-label={link?.exact === false ? `Search on ${name}` : name}
      aria-disabled={link === undefined}
      className={`group flex min-h-15 min-w-0 flex-1 items-center gap-4 rounded-full bg-card px-6 text-xl font-semibold transition hover:scale-102 active:scale-98 aria-disabled:animate-pulse ${faded ? 'opacity-50' : ''}`}
    >
      <ServiceLogo service={service} className="size-7 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{name}</span>
        {children}
      </span>
      {link !== undefined && (
        <Icon
          weight="bold"
          aria-hidden="true"
          className="size-5 shrink-0 text-soft transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
        />
      )}
    </a>
  );
}
