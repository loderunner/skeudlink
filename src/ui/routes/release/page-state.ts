import { z } from 'zod';

import {
  type Release,
  releaseSchema,
  type ServiceLink,
  serviceLinkSchema,
} from '@/shared/api';

/** What the search passes to a release's page, in the browser's history. */
export type PageState = {
  /** The release. */
  release: Release;
  /** The pasted link that led to it. `null` when there was none. */
  source: ServiceLink | null;
};

export const pageStateSchema: z.ZodType<PageState> = z.strictObject({
  release: releaseSchema,
  source: serviceLinkSchema.nullable(),
});
