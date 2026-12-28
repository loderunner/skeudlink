import { CheckIcon, ExportIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import { Button } from '@/ui/components/button';

import { share, type ShareOutcome } from './share';

const LABELS = { copied: 'Link copied', failed: 'Copy the address instead' };

/** Props of `ShareButton`. */
export type ShareButtonProps = {
  /** Called at once when the button is tapped. */
  onShare: () => void;
};

/** Shares the address of the current page. */
export function ShareButton({ onShare }: ShareButtonProps) {
  const [outcome, setOutcome] = useState<ShareOutcome>();

  useEffect(() => {
    const timer = setTimeout(() => setOutcome(undefined), 2500);
    return () => clearTimeout(timer);
  }, [outcome]);

  const start = async () => {
    onShare();
    const { origin, pathname } = window.location;
    setOutcome(await share(`${origin}${pathname}`));
  };

  return (
    <Button onClick={start}>
      {outcome === 'copied' ? (
        <CheckIcon weight="bold" className="size-5" aria-hidden="true" />
      ) : (
        <ExportIcon weight="bold" className="size-5" aria-hidden="true" />
      )}
      <span aria-live="polite">
        {outcome === undefined ? 'Share' : LABELS[outcome]}
      </span>
    </Button>
  );
}
