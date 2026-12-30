import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import useSWR from 'swr';

import { type SearchResult } from '@/shared/api';
import { fetchSearch } from '@/ui/api';
import { Button } from '@/ui/components/button';
import { Logotype } from '@/ui/components/logotype';
import { Message } from '@/ui/components/message';
import { startPreview } from '@/ui/routes/release/preview-state';

import { Results } from './results';
import { SearchForm } from './search-form';

type OutcomeProps = {
  result: SearchResult | undefined;
  failed: boolean;
  onRetry: () => void;
};

function Outcome({ result, failed, onRetry }: OutcomeProps) {
  if (failed) {
    return (
      <Message>
        That didn’t work.
        <Button onClick={onRetry}>Try again</Button>
      </Message>
    );
  }
  if (result === undefined) {
    return null;
  }
  if (result.songs.length === 0 && result.albums.length === 0) {
    return <Message>Nothing found.</Message>;
  }
  return <Results result={result} />;
}

/**
 * The search field, and its results once `?q=` is set. A link to a release goes
 * straight to the preview of its page.
 */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q')?.trim() ?? '';
  const { data, error, isValidating, mutate } = useSWR<SearchResult, unknown>(
    query === '' ? null : ['search', query],
    async () => fetchSearch(query),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  const match = data?.match ?? null;

  useEffect(() => {
    document.title = 'Skeud.link';
  }, []);

  if (match !== null) {
    const state = startPreview(match, data?.source ?? null);
    return <Navigate to="/new" state={state} replace />;
  }
  const welcoming = query === '';
  return (
    <main
      className={`mx-auto max-w-2xl px-5 pb-12 transition-[padding] duration-500 ${welcoming ? 'pt-[24dvh]' : 'pt-6 sm:pt-10'}`}
    >
      <h1
        className={`grid transition-all duration-500 ${welcoming ? 'grid-rows-[1fr] pb-10 sm:pb-14' : 'invisible grid-rows-[0fr] opacity-0'}`}
      >
        <span className="sr-only">Skeud.link</span>
        <Logotype className="min-h-0" />
      </h1>
      <SearchForm
        key={query}
        query={query}
        loading={isValidating}
        onSearch={(q) => setParams({ q })}
      />
      <div className="mt-9">
        <Outcome
          result={data}
          failed={error !== undefined && !isValidating}
          onRetry={() => void mutate()}
        />
      </div>
    </main>
  );
}
