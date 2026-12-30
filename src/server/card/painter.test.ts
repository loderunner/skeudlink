import { readFileSync } from 'node:fs';

import { decode, encode } from 'jpeg-js';
import { describe, expect, it } from 'vitest';

import { type ReleasePage } from '@/shared/api';

import { createCardPainter } from '.';

const read = (path: string) => readFileSync(new URL(import.meta.resolve(path)));

const paintCard = createCardPainter(() => ({
  wasm: read('@takumi-rs/wasm/takumi_wasm_bg.wasm'),
  readFont: (path) => read(`@fontsource-variable/${path}`),
}));

const page: ReleasePage = {
  kind: 'song',
  id: '1',
  title: 'Hung Up',
  artist: 'Madonna',
  cover: null,
  hue: 143,
  links: [
    {
      service: 'spotify',
      url: 'https://open.spotify.com/track/1',
      exact: true,
    },
  ],
};

const TITLE = { top: 180, bottom: 300 };
const COVER_CENTER = { x: 100, y: 315 };
const RECORD_EDGE = { x: 600, y: 315 };

const paint = async (changes: Partial<ReleasePage>, cover?: Uint8Array) => {
  const image = await paintCard({ ...page, ...changes }, cover ?? null);
  const { data, width, height } = decode(image, { useTArray: true });
  const pixel = (x: number, y: number) => [
    ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3),
  ];
  /** Whether something dark is drawn where the title goes. */
  const readTitle = () => {
    for (let y = TITLE.top; y < TITLE.bottom; y += 2) {
      for (let x = 705; x < 1145; x += 2) {
        if (Math.max(...pixel(x, y)) < 80) {
          return true;
        }
      }
    }
    return false;
  };
  return { width, height, pixel, readTitle };
};

describe('createCardPainter', () => {
  it('draws the record alone, on the color of the page', async () => {
    const { width, height, pixel, readTitle } = await paint({});
    expect([width, height]).toEqual([1200, 630]);
    const [red, green, blue] = pixel(20, 20);
    expect(green).toBeGreaterThan(red + 30);
    expect(green).toBeGreaterThan(blue + 30);
    expect(pixel(COVER_CENTER.x, COVER_CENTER.y)).toEqual(pixel(20, 20));
    expect(Math.max(...pixel(RECORD_EDGE.x, RECORD_EDGE.y))).toBeLessThan(120);
    expect(readTitle()).toBe(true);
  });

  it('draws the cover of each page, even at the same time', async () => {
    const encodeColor = (...color: number[]) => {
      const data = Buffer.alloc(16 * 9 * 4, Uint8Array.of(...color, 255));
      return encode({ data, width: 16, height: 9 }, 100).data;
    };
    const [first, second] = await Promise.all([
      paint({}, encodeColor(255, 0, 0)),
      paint({}, encodeColor(0, 0, 255)),
    ]);
    const third = await paint({}, encodeColor(0, 0, 0));
    const { x, y } = COVER_CENTER;
    const colors = [first, second, third].map(({ pixel }) =>
      pixel(x, y).map((channel) => channel > 128),
    );
    expect(colors).toEqual([
      [true, false, false],
      [false, false, true],
      [false, false, false],
    ]);
  });

  it('is signed in the corner', async () => {
    const { pixel } = await paint({ title: '', artist: '', links: [] });
    const row = Array.from({ length: 164 }, (_, x) => pixel(981 + x, 590));
    const dark = row.filter((channels) => Math.max(...channels) < 130);
    expect(dark.length).toBeGreaterThan(40);
  });

  it('is gray when the cover is', async () => {
    const { pixel } = await paint({ hue: null });
    const channels = pixel(20, 20);
    expect(Math.max(...channels) - Math.min(...channels)).toBeLessThan(4);
  });

  it.each(['夜に駆ける', 'Группа крови'])('draws %s', async (title) => {
    const { readTitle } = await paint({ title, artist: '', links: [] });
    expect(readTitle()).toBe(true);
  });

  it('leaves out a title in letters that no font has', async () => {
    const { readTitle } = await paint({
      title: 'სულიკო (Live)',
      artist: '',
      links: [],
    });
    expect(readTitle()).toBe(false);
  });
});
