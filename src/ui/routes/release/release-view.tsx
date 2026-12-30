import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';

import { type Release } from '@/shared/api';
import { ApiError } from '@/ui/api';
import { Button } from '@/ui/components/button';
import { Cover } from '@/ui/components/cover';
import { Message } from '@/ui/components/message';
import { Record } from '@/ui/components/record';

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
  // A new page was already on screen while it was being created.
  const [entering] = useState(loading);
  return (
    <div className="group relative mr-[24%] md:mr-[14%]">
      <div
        className={`absolute inset-y-[3%] right-[-16%] ${entering ? 'animate-slide-out' : ''}`}
      >
        <Record
          className={`h-full transition-transform duration-1000 group-hover:rotate-180 ${loading ? 'animate-spin-record' : ''}`}
        />
      </div>
      <Cover src={cover} className="relative rounded-lg shadow-xl" />
    </div>
  );
}

/** Props of `ReleaseView`. */
export type ReleaseViewProps = {
  /** What is known of the release. */
  release: Release | undefined;
  /** Hue of the page. `undefined` while it loads, `null` for gray. */
  hue: number | null | undefined;
  /** Whether the links are on their way. */
  loading: boolean;
  /** Why the page can't be shown, if so. */
  error: unknown;
  /** Loads the page again. */
  onRetry: () => void;
  /** The share button. */
  action: ReactNode;
  /** The links. */
  children: ReactNode;
};

/** A release, and where to listen to it. */
export function ReleaseView({
  release,
  hue,
  loading,
  error,
  onRetry,
  action,
  children,
}: ReleaseViewProps) {
  useHue(hue);

  useEffect(() => {
    if (release !== undefined) {
      document.title = `${release.title} · ${release.artist}`;
    }
  }, [release]);

  const failed = error !== undefined;
  const content = failed ? (
    <Failure error={error} onRetry={onRetry} />
  ) : (
    <main className="mt-2 grid gap-6 md:mt-[12dvh] md:grid-cols-2 md:items-center md:gap-14">
      <Sleeve cover={release?.cover} loading={loading} />
      <div>
        <h1 className="text-4xl leading-[1.05] font-bold tracking-tight text-balance wrap-break-word">
          {release?.title}
        </h1>
        <p className="mt-1.5 mb-6 text-xl text-soft">{release?.artist}</p>
        {children}
      </div>
    </main>
  );

  return (
    <div className="isolate mx-auto max-w-md px-5 pb-12 md:max-w-4xl md:pt-2">
      <header className="sticky top-0 z-10 -mx-5 flex items-center justify-between bg-page px-5 py-3 transition-colors duration-600 md:static">
        <Link
          to="/"
          aria-label="New search"
          className="rounded-full transition-transform duration-500 hover:rotate-90"
        >
          <Record className="size-12" />
        </Link>
        {!failed && action}
      </header>
      {content}
    </div>
  );
}
