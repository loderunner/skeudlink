import { z } from 'zod';

import {
  type ChosenLink,
  type Preview,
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

/** What a new page is about, in the browser's history. */
export type NewPageState = {
  /** The release. */
  release: Release;
  /** Address of the pasted link that led to it, if any. */
  source: string | null;
  /** What was changed since. */
  edits: Edits;
};

/**
 * What makes someone the creator of a page, in the browser's history. It
 * survives a refresh, but not closing the tab.
 */
export type EditorState = NewPageState & {
  /** The key to change the page. */
  editKey: string;
};

const newPageShape = {
  release: releaseSchema,
  source: z.string().nullable(),
  edits: z.partialRecord(
    z.enum(SERVICES),
    z.strictObject({
      enabled: z.boolean().optional(),
      url: z.string().nullable().optional(),
    }),
  ),
};

export const newPageStateSchema: z.ZodType<NewPageState> =
  z.strictObject(newPageShape);

export const editorStateSchema: z.ZodType<EditorState> = z.strictObject({
  ...newPageShape,
  editKey: z.string(),
});

/**
 * Starts a new page.
 *
 * @param release - The release.
 * @param source - The pasted link that led to it, if any. It is used as is.
 */
export function startPage(
  release: Release,
  source: ServiceLink | null,
): NewPageState {
  return {
    release,
    source: source?.url ?? null,
    edits: source === null ? {} : { [source.service]: { url: source.url } },
  };
}

/** A service as it will be on the page. */
export type EditedLink = ServiceLink & {
  /** Whether it will be on the page at all. */
  enabled: boolean;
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
    missing,
  };
}

/**
 * Chooses every link for good. Services don't always find the same, so what is
 * on the page doesn't depend on asking them again.
 *
 * @param preview - What was found.
 * @param edits - What was changed since.
 */
export function settleEdits({ links }: Preview, edits: Edits): Edits {
  const settled: Edits = {};
  for (const link of links) {
    const { service, enabled, exact, url } = applyEdit(
      link,
      edits[link.service],
    );
    settled[service] = { enabled, url: exact ? url : null };
  }
  return settled;
}

/**
 * Lists the links to put on the page.
 *
 * @param edits - Settled edits.
 */
export function chooseLinks(edits: Edits): ChosenLink[] {
  return SERVICES.flatMap((service) => {
    const { enabled = false, url = null } = edits[service] ?? {};
    return enabled ? [{ service, url }] : [];
  });
}
