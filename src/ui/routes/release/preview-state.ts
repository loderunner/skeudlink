import { z } from 'zod';

import {
  type Release,
  releaseSchema,
  type ServiceLink,
  serviceLinkSchema,
} from '@/shared/api';

/**
 * What the search passes to the preview, in the browser's history. It survives a
 * refresh, but means nothing to anyone else.
 */
export type PreviewState = {
  /** The release. */
  release: Release;
  /** The pasted link that led to it. `null` when there was none. */
  source: ServiceLink | null;
};

export const previewStateSchema: z.ZodType<PreviewState> = z.strictObject({
  release: releaseSchema,
  source: serviceLinkSchema.nullable(),
});
