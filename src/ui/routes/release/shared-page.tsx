import { useLocation, useParams } from 'react-router';
import useSWR from 'swr';
import { z } from 'zod';

import { type ReleasePage } from '@/shared/api';
import { fetchPage } from '@/ui/api';

import { ReleaseView } from './release-view';
import { ServiceLinks } from './service-links';
import { share, type ShareOutcome, shareOutcomeSchema } from './share';
import { ShareButton } from './share-button';

/** What the preview passes to the page it becomes. */
export type SharedState = {
  /** How sharing ended. */
  outcome?: ShareOutcome;
};

const sharedStateSchema: z.ZodType<SharedState> = z.strictObject({
  outcome: shareOutcomeSchema,
});

/**
 * SWR key of a shared page.
 *
 * @param shareId - ID of the page.
 */
export const pageKey = (shareId: string) => ['page', shareId];

/** A shared page, at an address of its own. */
export function SharedPage() {
  const { shareId = '' } = useParams();
  const { state } = useLocation();
  const { data, error, isValidating, mutate } = useSWR<ReleasePage, unknown>(
    pageKey(shareId),
    async () => fetchPage(shareId),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  const { origin, pathname } = window.location;
  return (
    <ReleaseView
      release={data}
      hue={data?.hue}
      loading={data === undefined}
      error={isValidating ? undefined : error}
      onRetry={() => void mutate()}
      action={
        <ShareButton
          onShare={async () => share(`${origin}${pathname}`)}
          initialOutcome={sharedStateSchema.safeParse(state).data?.outcome}
        />
      }
    >
      <ServiceLinks links={data?.links} />
    </ReleaseView>
  );
}
