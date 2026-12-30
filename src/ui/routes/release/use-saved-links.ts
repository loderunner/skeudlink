import { useRef, useState } from 'react';
import { useSWRConfig } from 'swr';

import { ApiError, updatePage } from '@/ui/api';

import { chooseLinks, type Edits } from './edits';
import { pageKey } from './page-key';

/** Options of `useSavedLinks`. */
export type SavedLinksOptions = {
  /** ID of the page. */
  shareId: string;
  /** The key to change it. */
  editKey: string;
  /** Called when the page can't be changed any more. */
  onFinal: () => void;
};

/** How saving goes. */
export type SavedLinks = {
  /** Saves the links of a page, after any that are being saved. */
  save: (edits: Edits) => Promise<void>;
  /** Whether the last change wasn't saved. */
  failed: boolean;
};

/** Saves the links of a page, one change at a time, so the last one wins. */
export function useSavedLinks({
  shareId,
  editKey,
  onFinal,
}: SavedLinksOptions): SavedLinks {
  const { mutate } = useSWRConfig();
  const [failed, setFailed] = useState(false);
  const latest = useRef<Edits>(undefined);
  const queue = useRef(Promise.resolve());

  const send = async (edits: Edits) => {
    // A newer change is waiting, and has this one in it.
    if (latest.current !== edits) {
      return;
    }
    try {
      const links = chooseLinks(edits);
      const page = await updatePage(shareId, { editKey, links });
      await mutate(pageKey(shareId), page, { revalidate: false });
      setFailed(false);
    } catch (error) {
      if (error instanceof ApiError && [403, 404].includes(error.status)) {
        onFinal();
      } else {
        setFailed(true);
      }
    }
  };

  const save = async (edits: Edits) => {
    latest.current = edits;
    queue.current = queue.current.then(async () => send(edits));
    return queue.current;
  };

  return { save, failed };
}
