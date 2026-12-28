import { type ReleasePage, type ServiceLink } from '@/shared/api';

/**
 * Puts the link that someone pasted on the page it led to. It replaces the link
 * that was found, except on a saved page: saved links never change.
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
  const replaced = (link: ServiceLink) =>
    link.service === source.service && !(page.saved && link.exact);
  return {
    ...page,
    links: page.links.map((link) => (replaced(link) ? source : link)),
  };
}
