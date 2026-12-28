/** What identifies a release from one service to another. */
export type Clue = {
  /** Title, as the service writes it. */
  title: string;
  /** Artist, as the service writes it. */
  artist: string;
  /** Length in seconds. `null` when unknown. */
  duration: number | null;
};

// Same song title, different recording. Only looked for outside the main title,
// so that "Live Forever" isn't taken for a live version.
const VERSIONS =
  /\b(live|remix|acoustic|instrumental|karaoke|demo|cover|extended|sped up|slowed|a cappella|acapella)\b/g;

const QUALIFIER = /\([^)]*\)|\[[^\]]*\]|\s[-–|]\s.*$|\b(feat|ft)\b\.?.*$/gi;

const simplify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Removes mentions such as "Remastered 2011" or "feat. Someone" from a title.
 *
 * @param title - Title of a song or an album.
 */
export function mainTitle(title: string): string {
  const main = title.replace(QUALIFIER, ' ').replace(/\s+/g, ' ').trim();
  // Some titles are all in brackets.
  return simplify(main) === '' ? title : main;
}

const versions = (title: string) => {
  const qualifiers = (title.match(QUALIFIER) ?? []).map(simplify).join(' ');
  return [...new Set(qualifiers.match(VERSIONS) ?? [])].toSorted().join(' ');
};

const sameArtist = (a: string, b: string) => {
  // Some services list guests after "feat.", others after a comma.
  const [first, second] = [a, b].map((name) =>
    simplify(name.replace(/\b(feat|ft|featuring)\b\.?/gi, ' ')).replace(
      /^the /,
      '',
    ),
  );
  if (first === '' || second === '') {
    return false;
  }
  return (
    first.replaceAll(' ', '') === second.replaceAll(' ', '') ||
    ` ${first} `.includes(` ${second} `) ||
    ` ${second} `.includes(` ${first} `)
  );
};

const score = (candidate: Clue, wanted: Clue) => {
  const matching =
    sameArtist(candidate.artist, wanted.artist) &&
    simplify(mainTitle(candidate.title)) ===
      simplify(mainTitle(wanted.title)) &&
    versions(candidate.title) === versions(wanted.title);
  if (!matching) {
    return 0;
  }
  const sameTitle = simplify(candidate.title) === simplify(wanted.title);
  const gap =
    candidate.duration === null || wanted.duration === null
      ? Infinity
      : Math.abs(candidate.duration - wanted.duration);
  return 1 + (sameTitle ? 2 : 0) + (gap <= 3 ? 2 : 0);
};

/**
 * Finds the candidate that is the same release as `wanted`. Titles must be the
 * same apart from mentions such as "Remastered 2011", and so must artists. Live
 * versions, remixes and covers only match each other.
 *
 * @param candidates - Search results, best first.
 * @param wanted - The release to find.
 * @returns The best match, or `undefined` when none is the same release.
 */
export function findMatch<T extends Clue>(
  candidates: T[],
  wanted: Clue,
): T | undefined {
  return candidates
    .map((candidate) => ({ candidate, points: score(candidate, wanted) }))
    .filter(({ points }) => points > 0)
    .toSorted((a, b) => b.points - a.points)
    .at(0)?.candidate;
}

/**
 * Writes the text to search for a release, without the mentions that differ
 * between services.
 *
 * @param clue - The release to search for.
 */
export function searchText({ title, artist }: Clue): string {
  return [artist, mainTitle(title), versions(title)].join(' ').trim();
}
