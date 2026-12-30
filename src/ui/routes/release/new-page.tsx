import { Navigate, useLocation } from 'react-router';
import useSWR, { useSWRConfig } from 'swr';

import { createPage, fetchPreview } from '@/ui/api';

import {
  chooseLinks,
  type EditorState,
  type NewPageState,
  newPageStateSchema,
  settleEdits,
} from './edits';
import { pageKey, previewKey } from './page-key';
import { ReleaseView } from './release-view';
import { ServiceLinks } from './service-links';
import { ShareButton } from './share-button';

type Creation = {
  shareId: string;
  state: EditorState;
};

function Creator({ release, source, edits }: NewPageState) {
  const { kind, id } = release;
  const { key } = useLocation();
  const { mutate: mutateKey } = useSWRConfig();

  const create = async (): Promise<Creation> => {
    const about = { kind, id, source };
    const preview = await fetchPreview(about);
    const settled = settleEdits(preview, edits);
    const links = chooseLinks(settled);
    const { shareId, page, editKey } = await createPage({ ...about, links });
    const known = { revalidate: false };
    await mutateKey(previewKey(about), preview, known);
    await mutateKey(pageKey(shareId), page, known);
    return { shareId, state: { release, source, edits: settled, editKey } };
  };

  // Each visit creates a page of its own, but only one.
  const { data, error, isValidating, mutate } = useSWR<Creation, unknown>(
    ['new', key],
    create,
    { shouldRetryOnError: false, revalidateIfStale: false },
  );

  if (data !== undefined) {
    return <Navigate to={`/${data.shareId}`} state={data.state} replace />;
  }
  return (
    <ReleaseView
      release={release}
      hue={undefined}
      loading
      error={isValidating ? undefined : error}
      onRetry={() => void mutate()}
      action={<ShareButton disabled />}
    >
      <ServiceLinks links={undefined} />
    </ReleaseView>
  );
}

/** Creates a page about a release, then goes there. */
export function NewPage() {
  const { state } = useLocation();
  const parsed = newPageStateSchema.safeParse(state);
  return parsed.success ? (
    <Creator {...parsed.data} />
  ) : (
    <Navigate to="/" replace />
  );
}
