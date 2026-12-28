import { Navigate, useLocation, useNavigate } from 'react-router';
import useSWR, { useSWRConfig } from 'swr';

import { type ReleasePage } from '@/shared/api';
import { withSource } from '@/shared/release';
import { fetchPreview, sharePage } from '@/ui/api';

import { type PreviewState, previewStateSchema } from './preview-state';
import { ReleaseView } from './release-view';
import { share, type ShareOutcome } from './share';
import { ShareButton } from './share-button';
import { pageKey, type SharedState } from './shared-page';

function Preview({ release, source }: PreviewState) {
  const { kind, id } = release;
  const navigate = useNavigate();
  const { mutate: mutateKey } = useSWRConfig();
  const { data, error, isValidating, mutate } = useSWR<ReleasePage, unknown>(
    [kind, id],
    async () => fetchPreview(kind, id),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  const page = data === undefined ? undefined : withSource(data, source);

  // Sharing is what creates the page. Its address then replaces the preview's.
  const createAndShare = async (): Promise<ShareOutcome | null> => {
    try {
      const created = await sharePage({
        kind,
        id,
        source: source?.url ?? null,
      });
      const { shareId } = created;
      await mutateKey(pageKey(shareId), created.page, { revalidate: false });
      const outcome = await share(`${window.location.origin}/${shareId}`);
      const state: SharedState = { outcome };
      await navigate(`/${shareId}`, { replace: true, state });
      return null;
    } catch {
      return 'failed';
    }
  };

  return (
    <ReleaseView
      release={page ?? release}
      page={page}
      error={isValidating ? undefined : error}
      onRetry={() => void mutate()}
    >
      <ShareButton onShare={createAndShare} />
    </ReleaseView>
  );
}

/** What a page will look like once shared. Only exists in this browser. */
export function PreviewPage() {
  const { state } = useLocation();
  const preview = previewStateSchema.safeParse(state);
  return preview.success ? (
    <Preview {...preview.data} />
  ) : (
    <Navigate to="/" replace />
  );
}
