import { type FieldError } from '@/shared/api';

/** The input is invalid. Carries one entry per offending field. */
export class ValidationError extends Error {
  override name = 'ValidationError';

  /** Field-level errors, with dotted paths. */
  readonly errors: FieldError[];

  /** @param errors - Field-level errors, with dotted paths. */
  constructor(errors: FieldError[]) {
    super(errors.at(0)?.message ?? 'Invalid input');
    this.errors = errors;
  }
}

/** The song or album doesn't exist. */
export class NotFoundError extends Error {
  override name = 'NotFoundError';
}

/** The page can't be changed, or not with this key. */
export class ForbiddenError extends Error {
  override name = 'ForbiddenError';
}

/** Options of `UpstreamError`. */
export type UpstreamErrorOptions = ErrorOptions & {
  /** The HTTP status the service answered. */
  status?: number;
};

/** A music service failed, took too long or answered something unexpected. */
export class UpstreamError extends Error {
  override name = 'UpstreamError';

  /** The HTTP status it answered, when that is what went wrong. */
  readonly status: number | undefined;

  /**
   * @param message - What went wrong.
   * @param options - The cause, and the HTTP status if there is one.
   */
  constructor(message: string, options?: UpstreamErrorOptions) {
    super(message, options);
    this.status = options?.status;
  }
}
