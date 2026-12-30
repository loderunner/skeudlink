import { type PreviewSource } from '@/ui/api';

/**
 * SWR key of a shared page.
 *
 * @param shareId - ID of the page.
 */
export const pageKey = (shareId: string) => ['page', shareId];

/**
 * SWR key of what services found for a page.
 *
 * @param source - What the page is about.
 */
export const previewKey = ({ kind, id, source }: PreviewSource) => [
  'preview',
  kind,
  id,
  source,
];
