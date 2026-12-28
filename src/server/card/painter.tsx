import { fromJsx } from '@takumi-rs/helpers/jsx';
import { initSync, Renderer } from '@takumi-rs/wasm';

import { type ReleasePage } from '@/shared/api';

import { Card, CARD_HEIGHT, CARD_WIDTH } from './card';
import { createFonts, type ReadFont } from './fonts';

/** Files that drawing needs. */
export type CardAssets = {
  /** Takumi, compiled to WebAssembly. */
  wasm: Uint8Array;
  /** Reads the fonts. */
  readFont: ReadFont;
};

/**
 * Draws the card of a page, as a JPEG image.
 *
 * @param page - The shared page.
 * @param cover - The cover, or `null` to do without.
 */
export type PaintCard = (
  page: ReleasePage,
  cover: Uint8Array | null,
) => Promise<Uint8Array<ArrayBuffer>>;

// Stands for the cover's bytes.
const COVER = 'cover';

const load = ({ wasm, readFont }: CardAssets) => {
  initSync({ module: wasm });
  return { renderer: new Renderer(), fonts: createFonts(readFont) };
};

/**
 * Creates what draws cards. The first card takes longer, as it loads the files.
 *
 * @param loadAssets - Reads the files. Called once.
 */
export function createCardPainter(loadAssets: () => CardAssets): PaintCard {
  let tools: ReturnType<typeof load> | undefined;
  return async (page, cover) => {
    tools ??= load(loadAssets());
    const { renderer, fonts } = tools;
    // Half of a title would be worse than none: the app writes it anyway.
    const keepDrawable = (text: string) => {
      const composed = text.normalize('NFC');
      return fonts.drawable(composed) ? composed : '';
    };
    const title = keepDrawable(page.title);
    const artist = keepDrawable(page.artist);
    const { node } = await fromJsx(
      <Card
        page={{ ...page, title, artist }}
        cover={cover === null ? null : COVER}
        families={fonts.chooseFamilies(`${title} ${artist}`)}
      />,
    );
    return renderer.render(node, {
      fonts: fonts.slices,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      images:
        cover === null ? [] : [{ src: COVER, data: cover, cache: 'none' }],
      // WhatsApp ignores heavy images, and a PNG would be twice as heavy.
      format: 'jpeg',
      quality: 90,
    });
  };
}
