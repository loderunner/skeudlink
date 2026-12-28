import { encode } from 'jpeg-js';
import { describe, expect, it } from 'vitest';

import { findHue } from './cover-hue';

type RGB = [number, number, number];

const image = (...pixels: RGB[]) => {
  const size = 16;
  const data = Buffer.alloc(size * size * 4, 255);
  for (let index = 0; index < size * size; index++) {
    const row = Math.floor(index / size);
    const color = pixels[Math.floor((row * pixels.length) / size)];
    data.set(color, index * 4);
  }
  return encode({ data, width: size, height: size }, 95).data;
};

describe('findHue', () => {
  it('finds the hue of a plain color', () => {
    expect(findHue(image([255, 0, 0]))).toBeCloseTo(29, -1);
    expect(findHue(image([0, 0, 255]))).toBeCloseTo(264, -1);
  });

  it('prefers a vivid part to a larger dull one', () => {
    const hue = findHue(image([90, 90, 90], [90, 90, 90], [255, 0, 0]));
    expect(hue).toBeCloseTo(29, -1);
  });

  it('has none for a gray image', () => {
    expect(findHue(image([20, 20, 20], [200, 200, 200]))).toBeNull();
  });
});
