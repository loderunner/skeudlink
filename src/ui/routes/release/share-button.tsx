import {
  CheckIcon,
  CircleNotchIcon,
  ExportIcon,
  type Icon,
} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import { Button } from '@/ui/components/button';

import { type ShareOutcome } from './share';

const LABELS = {
  copied: 'Link copied',
  blocked: 'Tap again to share',
  failed: 'That didn’t work',
};

/** Props of `ShareButton`. */
export type ShareButtonProps = {
  /**
   * Shares the page. `null` when another page takes over: this button then stays
   * disabled until it is gone.
   */
  onShare: () => Promise<ShareOutcome | null>;
  /** How sharing ended just before the button appeared, if it did. */
  initialOutcome?: ShareOutcome;
  /** Whether there is nothing to share yet. */
  disabled?: boolean;
};

/** The button that shares a page, and says how it went. */
export function ShareButton({
  onShare,
  initialOutcome,
  disabled = false,
}: ShareButtonProps) {
  const [outcome, setOutcome] = useState<ShareOutcome>(initialOutcome);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (outcome === undefined || outcome === 'blocked') {
      return undefined;
    }
    const timer = setTimeout(() => setOutcome(undefined), 2500);
    return () => clearTimeout(timer);
  }, [outcome]);

  const start = async () => {
    setSharing(true);
    const result = await onShare();
    if (result !== null) {
      setOutcome(result);
      setSharing(false);
    }
  };

  let ShareIcon: Icon = outcome === 'copied' ? CheckIcon : ExportIcon;
  if (sharing) {
    ShareIcon = CircleNotchIcon;
  }
  return (
    <Button
      onClick={start}
      className={disabled ? 'opacity-40' : ''}
      disabled={sharing || disabled}
    >
      <ShareIcon
        weight="bold"
        aria-hidden="true"
        className={`size-5 ${sharing ? 'animate-spin' : ''}`}
      />
      <span aria-live="polite">
        {outcome === undefined ? 'Share' : LABELS[outcome]}
      </span>
    </Button>
  );
}
