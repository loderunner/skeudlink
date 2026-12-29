import { Navigate, useLocation, useNavigate } from 'react-router';
import useSWR, { useSWRConfig } from 'swr';

import { type Preview as FoundPreview, type Service } from '@/shared/api';
import { fetchPreview, sharePage } from '@/ui/api';

import {
  applyEdit,
  type Edit,
  type PreviewState,
  previewStateSchema,
} from './preview-state';
import { ReleaseView } from './release-view';
import { ServiceChoices } from './service-choices';
import { ServiceLinks } from './service-links';
import { share, type ShareOutcome } from './share';
import { ShareButton } from './share-button';
import { pageKey, type SharedState } from './shared-page';

function Preview({ release, source, edits }: PreviewState) {
  const { kind, id } = release;
  const navigate = useNavigate();
  const { mutate: mutateKey } = useSWRConfig();
  const { data, error, isValidating, mutate } = useSWR<FoundPreview, unknown>(
    ['preview', kind, id, source],
    async () => fetchPreview({ kind, id, source }),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  const links = data?.links
    .map((link) => applyEdit(link, edits[link.service]))
    .filter(({ enabled }) => enabled);

  const change = (service: Service, edit: Edit) => {
    const state: PreviewState = {
      release,
      source,
      edits: { ...edits, [service]: edit },
    };
    void navigate('/new', { replace: true, state });
  };

  // Sharing is what creates the page. Its address then replaces the preview's.
  const createAndShare = async (): Promise<ShareOutcome | null> => {
    try {
      const chosen = (links ?? []).map(
        ({ service, url, exact, temporary }) => ({
          service,
          url: exact ? url : null,
          temporary,
        }),
      );
      const created = await sharePage({ kind, id, source, links: chosen });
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

  const services =
    data === undefined ? (
      <ServiceLinks links={undefined} />
    ) : (
      <ServiceChoices preview={data} edits={edits} onEdit={change} />
    );
  return (
    <ReleaseView
      release={data ?? release}
      hue={data?.hue}
      loading={data === undefined}
      error={isValidating ? undefined : error}
      onRetry={() => void mutate()}
      action={
        <ShareButton
          onShare={createAndShare}
          disabled={links === undefined || links.length === 0}
        />
      }
    >
      {services}
    </ReleaseView>
  );
}

/** A page before it is shared, to change it. Only exists in this browser. */
export function PreviewPage() {
  const { state } = useLocation();
  const preview = previewStateSchema.safeParse(state);
  return preview.success ? (
    <Preview {...preview.data} />
  ) : (
    <Navigate to="/" replace />
  );
}
