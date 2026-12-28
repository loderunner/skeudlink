import { decode } from 'jpeg-js';

import { request } from './http';

const BINS = 24;
// Black and white covers average about 0.001, black ones with a vivid detail 0.01.
const GRAY = 0.006;

const toLinear = (value: number) => {
  const channel = value / 255;
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
};

type Color = { a: number; b: number };

// https://bottosson.github.io/posts/oklab/
const toOKLab = (red: number, green: number, blue: number): Color => {
  const [r, g, b] = [red, green, blue].map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
};

/**
 * Finds the color people would name first in an image: vivid pixels count more
 * than dull ones.
 *
 * @param jpeg - A small JPEG image.
 * @returns An OKLCH hue in degrees, or `null` for a gray image.
 */
export function findHue(jpeg: Uint8Array): number | null {
  const { data, width, height } = decode(jpeg, { useTArray: true });
  const bins = Array.from({ length: BINS }, () => ({ a: 0, b: 0, weight: 0 }));
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    const color = toOKLab(data[index], data[index + 1], data[index + 2]);
    const chroma = Math.hypot(color.a, color.b);
    const turn = Math.atan2(color.b, color.a) / (2 * Math.PI) + 1;
    const bin = bins[Math.floor(turn * BINS) % BINS];
    bin.a += color.a;
    bin.b += color.b;
    bin.weight += chroma;
    total += chroma;
  }
  if (total / (width * height) < GRAY) {
    return null;
  }
  const { a, b } = bins.reduce((best, bin) =>
    bin.weight > best.weight ? bin : best,
  );
  return Math.round((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

/**
 * Downloads a cover and finds its hue.
 *
 * @param cover - Address of a JPEG cover.
 */
export async function fetchCoverHue(cover: string): Promise<number | null> {
  // Smaller is faster. Deezer resizes covers to the size in their address.
  const response = await request(cover.replace(/\/\d+x\d+-/, '/56x56-'));
  return findHue(new Uint8Array(await response.arrayBuffer()));
}
