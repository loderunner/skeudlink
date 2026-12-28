import { Link } from 'react-router';

import { type Release, type SearchResult } from '@/shared/api';
import { Cover } from '@/ui/components/cover';
import { Record } from '@/ui/components/record';
import { type PageState } from '@/ui/routes/release/page-state';

const state = (release: Release): PageState => ({ release, source: null });

type ItemProps = {
  release: Release;
};

function Song({ release }: ItemProps) {
  const { id, title, artist, cover } = release;
  return (
    <Link
      to={`/song/${id}`}
      state={state(release)}
      className="flex items-center gap-4 rounded-2xl p-2 transition-colors hover:bg-card"
    >
      <Cover src={cover} className="size-15 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate text-lg/snug font-semibold">
          {title}
        </span>
        <span className="block truncate text-soft">{artist}</span>
      </span>
    </Link>
  );
}

function Album({ release }: ItemProps) {
  const { id, title, artist, cover } = release;
  return (
    <Link
      to={`/album/${id}`}
      state={state(release)}
      className="group block w-36"
    >
      <span className="relative block">
        <Record className="absolute inset-y-1 right-0 transition-transform duration-500 group-hover:translate-x-2 group-hover:rotate-90" />
        <Cover src={cover} className="relative w-31" />
      </span>
      <span className="mt-2 block truncate leading-snug font-semibold">
        {title}
      </span>
      <span className="block truncate text-sm text-soft">{artist}</span>
    </Link>
  );
}

/** Props of `Results`. */
export type ResultsProps = {
  /** What to show. */
  result: SearchResult;
};

/** Albums, which have a record sticking out, then songs. */
export function Results({ result: { songs, albums } }: ResultsProps) {
  return (
    <div className="flex flex-col gap-6">
      {albums.length > 0 && (
        <ul
          aria-label="Albums"
          className="-mx-5 flex scrollbar-none gap-5 overflow-x-auto px-5 py-1"
        >
          {albums.map((album) => (
            <li key={album.id} className="shrink-0">
              <Album release={album} />
            </li>
          ))}
        </ul>
      )}
      {songs.length > 0 && (
        <ul aria-label="Songs" className="-mx-2">
          {songs.map((song) => (
            <li key={song.id}>
              <Song release={song} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
