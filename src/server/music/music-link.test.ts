import { describe, expect, it } from 'vitest';

import { findURL, parseMusicLink, shortLink } from './music-link';

const parse = (text: string) => {
  const url = findURL(text);
  return url === undefined ? undefined : parseMusicLink(url);
};

describe('findURL', () => {
  it.each(['hello', 'AC/DC', 'Mr. Brightside', 'will.i.am', 'P.Y.T. (Pretty)'])(
    'takes "%s" for a title',
    (text) => {
      expect(findURL(text)).toBeUndefined();
    },
  );

  it('finds the address in a sentence', () => {
    const url = findURL('Listen to this! https://youtu.be/dQw4w9WgXcQ?si=x ok');
    expect(url?.href).toBe('https://youtu.be/dQw4w9WgXcQ?si=x');
  });
});

describe('parseMusicLink', () => {
  it.each([
    ['https://open.spotify.com/track/4uLU6h?si=1', 'spotify', 'song', '4uLU6h'],
    ['https://open.spotify.com/intl-fr/album/2n', 'spotify', 'album', '2n'],
    ['open.spotify.com/track/4uLU6h', 'spotify', 'song', '4uLU6h'],
    ['spotify:track:4uLU6h', 'spotify', 'song', '4uLU6h'],
    ['https://www.deezer.com/fr/track/3135556', 'deezer', 'song', '3135556'],
    ['https://deezer.com/album/302127', 'deezer', 'album', '302127'],
    [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3',
      'youtube',
      'song',
      'dQw4w9WgXcQ',
    ],
    ['https://youtu.be/dQw4w9WgXcQ', 'youtube', 'song', 'dQw4w9WgXcQ'],
    [
      'https://music.youtube.com/playlist?list=OLAK5uy_a',
      'youtube',
      'album',
      'OLAK5uy_a',
    ],
    [
      'https://m.soundcloud.com/forss/flickermood?si=1',
      'soundcloud',
      'song',
      'forss/flickermood',
    ],
    [
      'https://soundcloud.com/forss/sets/soulhack',
      'soundcloud',
      'album',
      'forss/sets/soulhack',
    ],
    [
      'https://kinggizzard.bandcamp.com/track/rattlesnake',
      'bandcamp',
      'song',
      'kinggizzard.bandcamp.com/track/rattlesnake',
    ],
  ])('reads %s', (text, service, kind, id) => {
    expect(parse(text)).toMatchObject({ service, kind, id });
  });

  it.each([
    [
      'https://music.apple.com/fr/album/hung-up/80815173?i=80815197',
      'song',
      '80815197',
      'fr',
    ],
    [
      'https://music.apple.com/gb/album/confessions/80815173',
      'album',
      '80815173',
      'gb',
    ],
    [
      'https://music.apple.com/us/song/hung-up/80815197',
      'song',
      '80815197',
      'us',
    ],
  ])('reads %s', (text, kind, id, country) => {
    expect(parse(text)).toMatchObject({ service: 'apple', kind, id, country });
  });

  it.each([
    [
      'https://youtu.be/dQw4w9WgXcQ?si=me',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    ],
    [
      'https://music.apple.com/fr/album/x/1?i=2&uo=4',
      'https://geo.music.apple.com/fr/album/x/1?i=2',
    ],
    [
      'https://open.spotify.com/intl-fr/track/4uLU6h?si=me',
      'https://open.spotify.com/track/4uLU6h',
    ],
    [
      'http://kinggizzard.bandcamp.com/album/x?from=me',
      'https://kinggizzard.bandcamp.com/album/x',
    ],
  ])('cleans %s', (text, url) => {
    expect(parse(text)?.url).toBe(url);
  });

  it.each([
    'https://open.spotify.com/artist/4gzpq5',
    'https://example.com/track/123',
    'https://www.youtube.com/@madonna',
    'https://soundcloud.com/forss',
    'https://soundcloud.com/forss/likes',
    'https://kinggizzard.bandcamp.com/music',
    'https://bandcamp.com.example.com/track/x',
    'https://a.b.bandcamp.com/track/x',
  ])('ignores %s', (text) => {
    expect(parse(text)).toBeUndefined();
  });
});

describe('shortLink', () => {
  it('only trusts known services over HTTPS', () => {
    expect(shortLink(new URL('https://link.deezer.com/s/abc'))).toBe(true);
    expect(shortLink(new URL('http://link.deezer.com/s/abc'))).toBe(false);
    expect(shortLink(new URL('https://link.deezer.com:8080/s'))).toBe(false);
    expect(shortLink(new URL('https://169.254.169.254/s/abc'))).toBe(false);
  });
});
