import { useLocation, useParams } from 'react-router';
import useSWR from 'swr';

import { type ReleasePage } from '@/shared/api';
import { fetchPage } from '@/ui/api';

import { editorStateSchema } from './edits';
import { PageEditor } from './page-editor';
import { pageKey } from './page-key';
import { ReleaseView } from './release-view';
import { ServiceLinks } from './service-links';
import { share } from './share';
import { ShareButton } from './share-button';

type VisitProps = {
  shareId: string;
};

function Visit({ shareId }: VisitProps) {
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
        <ShareButton onShare={async () => share(`${origin}${pathname}`)} />
      }
    >
      <ServiceLinks links={data?.links} />
    </ReleaseView>
  );
}

/** A shared page, at an address of its own. Its creator can change it. */
export function SharedPage() {
  const { shareId = '' } = useParams();
  const { state } = useLocation();
  const creator = editorStateSchema.safeParse(state);
  return creator.success ? (
    <PageEditor key={shareId} shareId={shareId} {...creator.data} />
  ) : (
    <Visit shareId={shareId} />
  );
}
