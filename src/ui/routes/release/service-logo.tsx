import { type Service } from '@/shared/api';
import { SERVICE_LOGOS } from '@/shared/logos';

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
      <path d={SERVICE_LOGOS[service]} fill="currentColor" />
    </svg>
  );
}
