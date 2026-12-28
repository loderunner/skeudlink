import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { createFonts } from './fonts';

const fonts = createFonts((path) =>
  readFileSync(new URL(import.meta.resolve(`@fontsource-variable/${path}`))),
);

describe('createFonts', () => {
  it.each([
    'Ágætis byrjun',
    'Группа крови',
    'Ще не вмерла',
    '夜に駆ける',
    '강남스타일',
    '青花瓷',
    '鄧麗君',
    'إنت عمري',
    'ירושלים של זהב',
    'ก้อนหินก้อนนั้น',
    'तुम ही हो',
    'Το Πιο Όμορφο',
    'Chạy Ngay Đi (Tiếng Việt)',
  ])('can draw %s', (text) => {
    expect(fonts.drawable(text)).toBe(true);
  });

  it('knows what it cannot draw', () => {
    expect(fonts.drawable('სულიკო')).toBe(false);
    expect(fonts.drawable('Hung Up ♥ 😀 (1/2)')).toBe(true);
  });

  it.each([
    ['群青', 'noto-sans-jp'],
    ['青花瓷 周杰伦', 'noto-sans-sc'],
    ['강남스타일', 'noto-sans-kr'],
  ])('draws %s with %s first', (text, family) => {
    const families = fonts.chooseFamilies(text);
    expect(families[0]).toBe('gabarito');
    expect(families.find((name) => /-(?:jp|sc|kr)$/.test(name))).toBe(family);
  });
});
