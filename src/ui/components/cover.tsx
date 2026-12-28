import { type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

/** Props of `Cover`. */
export type CoverProps = Omit<ComponentProps<'span'>, 'children'> & {
  /** Address of the image. `null` or `undefined` leaves a plain square. */
  src: string | null | undefined;
};

/**
 * A square cover. The title is always next to it, so it has no text of its own.
 * `className` is merged over its styles; `ref` is the `<span>`.
 */
export function Cover({ src, className, ...props }: CoverProps) {
  return (
    <span
      className={twMerge(
        'block aspect-square overflow-hidden rounded-md bg-card',
        className,
      )}
      {...props}
    >
      {typeof src === 'string' && (
        <img src={src} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}
