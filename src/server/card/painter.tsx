import { fromJsx } from '@takumi-rs/helpers/jsx';
import { initSync, Renderer } from '@takumi-rs/wasm';

import { type ReleasePage } from '@/shared/api';

import { Card, CARD_HEIGHT, CARD_WIDTH } from './card';

/** Files that drawing needs. */
export type CardAssets = {
  /** Takumi, compiled to WebAssembly. */
  wasm: Uint8Array;
  /** The font, in one file or several that complete each other. */
  fonts: Uint8Array[];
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

// A letter that the font doesn't have: it only has Latin ones.
const FOREIGN = /[^\p{Script=Latin}\P{L}]/u;

// Half of a title would be worse than none: the app writes it under the card.
const keepReadable = (text: string) => (FOREIGN.test(text) ? '' : text);

const createRenderer = async ({ wasm, fonts }: CardAssets) => {
  initSync({ module: wasm });
  const renderer = new Renderer();
  for (const data of fonts) {
    await renderer.registerFont({ name: 'Gabarito', data });
  }
  return renderer;
};

/**
 * Creates what draws cards. The first card takes longer, as it loads the files.
 *
 * @param loadAssets - Reads the files. Called once.
 */
export function createCardPainter(loadAssets: () => CardAssets): PaintCard {
  let renderer: Promise<Renderer> | undefined;
  return async (page, cover) => {
    renderer ??= createRenderer(loadAssets());
    const { title, artist } = page;
    const readable = {
      ...page,
      title: keepReadable(title),
      artist: keepReadable(artist),
    };
    const { node } = await fromJsx(
      <Card page={readable} cover={cover === null ? null : COVER} />,
    );
    return (await renderer).render(node, {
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
