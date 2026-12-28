import { type ReleasePage, type ServiceLink } from '@/shared/api';

/**
 * Puts the link that someone pasted on the page it led to, instead of the one
 * that was found.
 *
 * @param page - The page.
 * @param source - The pasted link, if any.
 */
export function withSource(
  page: ReleasePage,
  source: ServiceLink | null,
): ReleasePage {
  if (source === null) {
    return page;
  }
  const links = page.links.map((link) =>
    link.service === source.service ? source : link,
  );
  return { ...page, links };
}
