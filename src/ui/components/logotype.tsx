import { type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

import { LOGOTYPE } from '@/shared/logos';

/**
 * The name of the site, in letters from a 1970s record sleeve. Screen readers
 * need it as text too. `className` is merged over its styles; `ref` is the
 * `<svg>`.
 */
export function Logotype({ className, ...props }: ComponentProps<'svg'>) {
  const { viewBox, letters, dot } = LOGOTYPE;
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      className={twMerge('block w-full', className)}
      {...props}
    >
      <path d={letters} fill="currentColor" />
      <circle {...dot} r="29" fill="currentColor" />
      <circle {...dot} r="14" className="fill-label" />
      <circle {...dot} r="3.5" className="fill-page" />
    </svg>
  );
}
