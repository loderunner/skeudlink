import { useNavigate } from 'react-router';
import useSWR from 'swr';

import { type Preview, type Service } from '@/shared/api';
import { fetchPreview } from '@/ui/api';
import { Button } from '@/ui/components/button';

import { type Edit, type EditorState } from './edits';
import { previewKey } from './page-key';
import { ReleaseView } from './release-view';
import { ServiceChoices } from './service-choices';
import { ServiceLinks } from './service-links';
import { share } from './share';
import { ShareButton } from './share-button';
import { useSavedLinks } from './use-saved-links';

/** Props of `PageEditor`. */
export type PageEditorProps = EditorState & {
  /** ID of the page. */
  shareId: string;
};

/** A shared page for its creator, who can still change it. */
export function PageEditor({ shareId, ...state }: PageEditorProps) {
  const { release, source, edits, editKey } = state;
  const about = { kind: release.kind, id: release.id, source };
  const address = `/${shareId}`;
  const navigate = useNavigate();
  const { data, error, isValidating, mutate } = useSWR<Preview, unknown>(
    previewKey(about),
    async () => fetchPreview(about),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  const { save, failed } = useSavedLinks({
    shareId,
    editKey,
    onFinal: () => void navigate(address, { replace: true, state: null }),
  });

  const change = (service: Service, edit: Edit) => {
    const next: EditorState = {
      ...state,
      edits: { ...edits, [service]: edit },
    };
    void navigate(address, { replace: true, state: next });
    void save(next.edits);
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
          onShare={async () => share(`${window.location.origin}${address}`)}
        />
      }
    >
      {failed && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 font-medium"
        >
          Your change wasn’t saved.
          <Button onClick={() => void save(edits)}>Try again</Button>
        </div>
      )}
      {services}
    </ReleaseView>
  );
}
