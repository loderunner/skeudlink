import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import useSWR from 'swr';

import {
  type Release,
  type ReleaseKind,
  type ReleasePage as Page,
} from '@/shared/api';
import { withSource } from '@/shared/release';
import { ApiError, fetchRelease, saveRelease } from '@/ui/api';
import { Button } from '@/ui/components/button';
import { Cover } from '@/ui/components/cover';
import { Message } from '@/ui/components/message';
import { Record } from '@/ui/components/record';

import { pageStateSchema } from './page-state';
import { ServiceLinks } from './service-links';
import { ShareButton } from './share-button';
import { useHue } from './use-hue';

type FailureProps = {
  error: unknown;
  onRetry: () => void;
};

function Failure({ error, onRetry }: FailureProps) {
  const missing = error instanceof ApiError && error.status === 404;
  return (
    <Message className="pt-[25dvh]">
      {missing ? 'Nothing here.' : 'That didn’t work.'}
      {!missing && <Button onClick={onRetry}>Try again</Button>}
    </Message>
  );
}

type SleeveProps = {
  cover: string | null | undefined;
  loading: boolean;
};

function Sleeve({ cover, loading }: SleeveProps) {
  return (
    <div className="group relative mr-[24%] md:mr-[14%]">
      <div className="absolute inset-y-[3%] right-[-16%] animate-slide-out">
        <Record
          className={`h-full transition-transform duration-1000 group-hover:rotate-180 ${loading ? 'animate-spin-record' : ''}`}
        />
      </div>
      <Cover src={cover} className="relative rounded-lg shadow-xl" />
    </div>
  );
}

/** Props of `ReleasePage`. */
export type ReleasePageProps = {
  /** Whether the page is about a song or an album. */
  kind: ReleaseKind;
};

/** The page to share: a release, and where to listen to it. */
export function ReleasePage({ kind }: ReleasePageProps) {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const { data, error, isValidating, mutate } = useSWR<Page, unknown>(
    [kind, id],
    async () => fetchRelease(kind, id),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  // The search passes what it knows, to show it at once.
  const known = pageStateSchema.safeParse(state).data;
  const source = known?.source ?? null;
  const page = data === undefined ? undefined : withSource(data, source);
  const release: Release | undefined = page ?? known?.release;
  useHue(data?.hue);

  useEffect(() => {
    if (release !== undefined) {
      document.title = `${release.title} · ${release.artist}`;
    }
  }, [release]);

  // Sharing is what saves a page. The address works without it, so a failure
  // must not get in the way.
  const save = async () => {
    try {
      const saved = await saveRelease({
        kind,
        id,
        source: source?.url ?? null,
      });
      await mutate(saved, { revalidate: false });
    } catch {
      // The next share tries again.
    }
  };

  const failed = error !== undefined && !isValidating;
  const content = failed ? (
    <Failure error={error} onRetry={() => void mutate()} />
  ) : (
    <main className="mt-5 grid gap-6 md:mt-[12dvh] md:grid-cols-2 md:items-center md:gap-14">
      <Sleeve cover={release?.cover} loading={data === undefined} />
      <div>
        <h1 className="text-4xl leading-[1.05] font-bold tracking-tight text-balance wrap-break-word">
          {release?.title}
        </h1>
        <p className="mt-1.5 mb-6 text-xl text-soft">{release?.artist}</p>
        <ServiceLinks links={page?.links} />
      </div>
    </main>
  );

  return (
    <div className="mx-auto max-w-md px-5 pt-5 pb-12 md:max-w-4xl">
      <header className="flex items-center justify-between">
        <Link
          to="/"
          aria-label="New search"
          className="rounded-full transition-transform duration-500 hover:rotate-90"
        >
          <Record className="size-12" />
        </Link>
        {!failed && <ShareButton onShare={() => void save()} />}
      </header>
      {content}
    </div>
  );
}
