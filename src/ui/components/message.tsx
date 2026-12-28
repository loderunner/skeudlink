import { type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * A short centered message, announced by screen readers. `className` is merged
 * over its styles; `ref` is the `<output>`.
 */
export function Message({ className, ...props }: ComponentProps<'output'>) {
  return (
    <output
      className={twMerge(
        'flex flex-col items-center gap-4 text-center text-xl font-medium',
        className,
      )}
      {...props}
    />
  );
}
