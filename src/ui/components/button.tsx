import { type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * A round-cornered `<button>`. Defaults to `type="button"`. `className` is
 * merged over the button's styles; `ref` is the `<button>`.
 */
export function Button({
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'>) {
  return (
    <button
      type={type}
      className={twMerge(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-lg font-semibold text-page transition-transform active:scale-95',
        className,
      )}
      {...props}
    />
  );
}
