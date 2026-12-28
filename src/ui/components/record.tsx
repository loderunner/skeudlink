import { type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * A vinyl record, for decoration. Give it a size with `className`, which is
 * merged over its styles; `ref` is the `<span>`.
 */
export function Record({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      aria-hidden="true"
      className={twMerge('block aspect-square record', className)}
      {...props}
    />
  );
}
