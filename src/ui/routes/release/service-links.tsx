import { type ServiceLink, SERVICES } from '@/shared/api';

import { ServiceRow } from './service-row';

/** Props of `ServiceLinks`. */
export type ServiceLinksProps = {
  /** The links. `undefined` while they load. */
  links: ServiceLink[] | undefined;
};

/** One large link per service. */
export function ServiceLinks({ links }: ServiceLinksProps) {
  const rows =
    links?.map((link) => ({ service: link.service, link })) ??
    SERVICES.map((service) => ({ service, link: undefined }));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map(({ service, link }) => (
        <li key={service} className="flex">
          <ServiceRow service={service} link={link} />
        </li>
      ))}
    </ul>
  );
}
