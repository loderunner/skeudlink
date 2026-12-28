/** Reads a file of a Fontsource package, such as `rubik/index.css`. */
export type ReadFont = (path: string) => Uint8Array;

/** A file with some of a font's characters, as Takumi takes it. */
export type FontSlice = {
  /** The font's family. */
  name: string;
  /** Identifies the file. */
  key: string;
  /** The characters it has: first and last code points. */
  unicodeRange: [number, number][];
  /** Reads the file. Only called when a text needs it. */
  data: () => Uint8Array;
};

/** The fonts of cards. */
export type Fonts = {
  /** Every file of every font. */
  slices: FontSlice[];
  /**
   * Lists families to draw a text with, in order.
   *
   * @param text - The text.
   */
  chooseFamilies: (text: string) => string[];
  /**
   * Whether there is a font for each letter of a text.
   *
   * @param text - The text.
   */
  drawable: (text: string) => boolean;
};

// Gabarito is the site's font. The next ones complete it: Rubik has Cyrillic,
// Hebrew and Arabic, and Noto Sans has Greek, Devanagari and Vietnamese.
const COMMON = ['gabarito', 'rubik', 'noto-sans', 'noto-sans-thai'];

// These draw the same characters in different ways.
const EAST_ASIAN = ['noto-sans-jp', 'noto-sans-sc', 'noto-sans-kr'];

const FACE = /url\(\.\/([^)]+)\)[^}]*unicode-range:\s*([^;}]+)/g;

const parseRange = (range: string): [number, number] => {
  const [first, last = first] = range.trim().slice('U+'.length).split('-');
  return [Number.parseInt(first, 16), Number.parseInt(last, 16)];
};

/**
 * Lists the fonts of cards. Together they weigh several megabytes, but they are
 * split by characters, and a text only needs a few files.
 *
 * @param read - Reads the fonts' files.
 */
export function createFonts(read: ReadFont): Fonts {
  const readSlices = (name: string): FontSlice[] => {
    const css = Buffer.from(read(`${name}/index.css`)).toString();
    return [...css.matchAll(FACE)].map(([, file, ranges]) => ({
      name,
      key: file,
      unicodeRange: ranges.split(',').map(parseRange),
      data: () => read(`${name}/${file}`),
    }));
  };
  const families = new Map(
    [...COMMON, ...EAST_ASIAN].map((name) => [name, readSlices(name)]),
  );

  const covers = (names: string[], text: string) => {
    const ranges = names
      .flatMap((name) => families.get(name) ?? [])
      .flatMap(({ unicodeRange }) => unicodeRange);
    return (text.match(/\p{L}/gu) ?? []).every((letter) => {
      const code = letter.codePointAt(0) ?? 0;
      return ranges.some(([first, last]) => first <= code && code <= last);
    });
  };

  return {
    slices: [...families.values()].flat(),
    // One font for a whole text, if possible: Japanese, then Chinese.
    chooseFamilies: (text) => {
      const best = EAST_ASIAN.find((name) => covers([...COMMON, name], text));
      const others = EAST_ASIAN.filter((name) => name !== best);
      return [...COMMON, ...(best === undefined ? [] : [best]), ...others];
    },
    drawable: (text) => covers([...families.keys()], text),
  };
}
