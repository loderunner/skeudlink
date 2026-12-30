import { useEffect } from 'react';

/**
 * Colors the whole page after a cover, until the component goes away.
 *
 * @param hue - OKLCH hue, `null` for gray. `undefined` keeps the usual color.
 */
export function useHue(hue: number | null | undefined): void {
  useEffect(() => {
    if (hue === undefined) {
      return undefined;
    }
    const { style, dataset } = document.documentElement;
    dataset.colored = '';
    if (hue === null) {
      style.setProperty('--vivid', '0');
    } else {
      style.setProperty('--hue', String(hue));
    }
    return () => {
      delete dataset.colored;
      style.removeProperty('--hue');
      style.removeProperty('--vivid');
    };
  }, [hue]);
}
