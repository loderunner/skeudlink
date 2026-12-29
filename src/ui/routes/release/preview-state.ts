import { z } from 'zod';

import {
  type PreviewLink,
  type Release,
  releaseSchema,
  type Service,
  type ServiceLink,
  SERVICES,
} from '@/shared/api';

/** What someone changed about one service. */
export type Edit = {
  /** Whether to link to it. By default, unless the release is missing there. */
  enabled?: boolean;
  /** The address they chose. `null` for a search. */
  url?: string | null;
};

/** What someone changed about each service. */
export type Edits = Partial<Record<Service, Edit>>;

/**
 * What the preview is about, in the browser's history. It survives a refresh,
 * but means nothing to anyone else.
 */
export type PreviewState = {
  /** The release. */
  release: Release;
  /** Address of the link that describes a release that isn't on Deezer. */
  source: string | null;
  /** What was changed since. */
  edits: Edits;
};

export const previewStateSchema: z.ZodType<PreviewState> = z.strictObject({
  release: releaseSchema,
  source: z.string().nullable(),
  edits: z.partialRecord(
    z.enum(SERVICES),
    z.strictObject({
      enabled: z.boolean().optional(),
      url: z.string().nullable().optional(),
    }),
  ),
});

/**
 * Starts the preview of a release.
 *
 * @param release - The release.
 * @param source - The pasted link that led to it, if any. It is used as is.
 */
export function startPreview(
  release: Release,
  source: ServiceLink | null,
): PreviewState {
  return {
    release,
    source: release.id === null ? (source?.url ?? null) : null,
    edits: source === null ? {} : { [source.service]: { url: source.url } },
  };
}

/** A service as it will be on the page. */
export type EditedLink = ServiceLink & {
  /** Whether it will be on the page at all. */
  enabled: boolean;
  /** Whether the service's terms forbid saving the address. */
  temporary: boolean;
  /** Whether nothing was found there. */
  missing: boolean;
};

/**
 * Applies someone's changes to what was found on a service.
 *
 * @param link - What was found.
 * @param edit - What they changed.
 */
export function applyEdit(link: PreviewLink, edit: Edit = {}): EditedLink {
  const url = edit.url === undefined ? link.url : edit.url;
  const missing = link.missing && url === null;
  return {
    service: link.service,
    url: url ?? link.searchURL,
    exact: url !== null,
    enabled: edit.enabled ?? !missing,
    temporary: link.temporary && url === link.url,
    missing,
  };
}
