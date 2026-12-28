import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMusicFromEnv, type MusicEnv } from '@/server/music';
import { createPages } from '@/server/page';
import { createFileStore } from '@/server/shared-pages';
import {
  PROBLEM_TYPES,
  problemSchema,
  type ReleasePage,
  releasePageSchema,
  searchResultSchema,
  sharedPageSchema,
} from '@/shared/api';

import { createApiV1 } from '.';

const track = {
  id: 1,
  title: 'Hung Up <3',
  duration: 337,
  isrc: 'USWB10503596',
  artist: { name: 'Madonna' },
  album: {
    id: 2,
    cover_medium: 'https://covers/m',
    cover_xl: 'https://covers/xl',
  },
};
const album = {
  id: 2,
  title: 'Confessions on a Dance Floor',
  upc: '093624946021',
  artist: { name: 'Madonna' },
  tracks: { data: [{ title: 'Hung Up <3' }] },
  cover_medium: null,
  cover_xl: null,
};
const appleSong = {
  wrapperType: 'track',
  trackName: 'Hung Up <3',
  artistName: 'Madonna',
  trackTimeMillis: 337_000,
  trackViewUrl: 'https://music.apple.com/us/album/x/1?i=2&uo=4',
};
const appleAlbum = {
  wrapperType: 'collection',
  collectionName: 'Confessions on a Dance Floor',
  artistName: 'Madonna',
  collectionViewUrl: 'https://music.apple.com/us/album/x/1?uo=4',
};
const nothing = { match: null, source: null, songs: [], albums: [] };

const listenBrainz = 'labs.api.listenbrainz.org/spotify-id-from-metadata/json';

type Answers = Record<string, unknown>;

const answers: Answers = {
  'api.deezer.com/search/track': { data: [track, { ...track, id: 9 }] },
  'api.deezer.com/search/album': { data: [album] },
  'api.deezer.com/track/1': track,
  'api.deezer.com/album/2': album,
  'itunes.apple.com/search': { results: [appleSong] },
  'itunes.apple.com/lookup': { results: [] },
  [listenBrainz]: [],
};

const env: MusicEnv = {
  YOUTUBE_API_KEY: 'key',
};

const spotifyPlayer = (name: string) => {
  const entity = { name, artists: [{ name: 'Madonna' }] };
  const data = { props: { pageProps: { state: { data: { entity } } } } };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
};

describe('the site', () => {
  const mockFetch = vi.fn<typeof fetch>();
  const mockOnUnexpectedError = vi.fn();
  let directory: string;

  /** Answers requests by host and path. Anything else fails. */
  const serve = (extra: Answers = {}) => {
    const all = new Map(Object.entries({ ...answers, ...extra }));
    mockFetch.mockImplementation(async (input) => {
      const { host, pathname } = new URL(new Request(input).url);
      const answer = all.get(`${host}${pathname}`);
      if (answer === undefined) {
        throw new TypeError('fetch failed');
      }
      return answer instanceof Response ? answer : Response.json(answer);
    });
  };

  const createMusic = (variables: MusicEnv = {}) =>
    createMusicFromEnv(variables, createFileStore(directory));

  const createAPI = (variables: MusicEnv = {}) =>
    createApiV1({
      music: createMusic(variables),
      onUnexpectedError: mockOnUnexpectedError,
    });

  const get = async (path: string, variables: MusicEnv = {}) =>
    createAPI(variables).request(`/api/v1${path}`);

  type ShareParams = { kind?: string; id?: string; source?: string | null };

  const share = async ({ kind = 'song', id = '1', source }: ShareParams = {}) =>
    createAPI().request('/api/v1/pages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, id, source: source ?? null }),
    });

  const search = async (q: string) => {
    const response = await get(
      `/search?${new URLSearchParams({ q }).toString()}`,
    );
    return searchResultSchema.parse(await response.json());
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    directory = await mkdtemp(join(tmpdir(), 'skeudlink-'));
    vi.stubGlobal('fetch', mockFetch);
    vi.spyOn(console, 'warn').mockReturnValue(undefined);
    serve();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true });
  });

  describe('GET /search', () => {
    it('returns songs and albums, without duplicates', async () => {
      const { match, songs, albums } = await search('hung up');
      expect(match).toBeNull();
      expect(songs.map(({ id }) => id)).toEqual(['1']);
      expect(albums.map(({ id }) => id)).toEqual(['2']);
    });

    it('opens a Deezer link', async () => {
      const { match } = await search('https://www.deezer.com/album/2');
      expect(match).toMatchObject({ kind: 'album', id: '2' });
    });

    it('opens a Spotify link', async () => {
      const html = spotifyPlayer('Hung Up <3');
      serve({ 'open.spotify.com/embed/track/abc': new Response(html) });
      const { match } = await search('https://open.spotify.com/track/abc');
      expect(match).toMatchObject({ kind: 'song', id: '1' });
    });

    it('finds nothing for a Spotify link that does not exist', async () => {
      const missing = { props: { pageProps: { status: 404 } } };
      const html = `<script id="__NEXT_DATA__">${JSON.stringify(missing)}</script>`;
      serve({ 'open.spotify.com/embed/track/abc': new Response(html) });
      const result = await search('https://open.spotify.com/track/abc');
      expect(result).toEqual(nothing);
    });

    it('opens an Apple Music link', async () => {
      serve({ 'itunes.apple.com/lookup': { results: [appleSong] } });
      const { match } = await search('https://music.apple.com/fr/song/x/2');
      expect(match).toMatchObject({ kind: 'song', id: '1' });
    });

    it('opens a YouTube link', async () => {
      serve({
        'www.youtube.com/oembed': {
          title: 'Madonna - Hung Up <3 (Official Video) [HD]',
          author_name: 'Madonna',
        },
      });
      const { match } = await search('https://youtu.be/dQw4w9WgXcQ');
      expect(match).toMatchObject({ kind: 'song', id: '1' });
    });

    it('lists results for a link in doubt', async () => {
      serve({
        'www.youtube.com/oembed': { title: 'my cat', author_name: 'Bob' },
      });
      const { match, songs } = await search('https://youtu.be/dQw4w9WgXcQ');
      expect(match).toBeNull();
      expect(songs).toHaveLength(1);
    });

    it('follows short links, but only to known services', async () => {
      const redirect = (location: string) =>
        new Response(null, { status: 302, headers: { location } });
      serve({
        'link.deezer.com/s/good': redirect('https://www.deezer.com/track/1'),
        'link.deezer.com/s/bad': redirect('https://internal/secret'),
      });
      const good = await search('https://link.deezer.com/s/good');
      expect(good.match).toMatchObject({ id: '1' });

      mockFetch.mockClear();
      const bad = await search('https://link.deezer.com/s/bad');
      expect(bad).toEqual(nothing);
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it('answers 422 without a query', async () => {
      const response = await get('/search?q=');
      expect(response.status).toBe(422);
    });

    it('answers 502, never cached, when Deezer fails', async () => {
      serve({ 'api.deezer.com/search/track': { error: { code: 4 } } });
      const response = await get('/search?q=x');
      expect(response.status).toBe(502);
      expect(response.headers.get('cache-control')).toBeNull();
      const problem = problemSchema.parse(await response.json());
      expect(problem.type).toBe(PROBLEM_TYPES.upstream);
      expect(mockOnUnexpectedError).toHaveBeenCalledOnce();
    });
  });

  describe('GET /songs/:id', () => {
    const links = async (response: Response) => {
      const page = releasePageSchema.parse(await response.json());
      return page.links.map(({ service, url, exact }) => [service, exact, url]);
    };

    it('links to every service', async () => {
      serve({
        [listenBrainz]: [{ spotify_track_ids: ['abc'] }],
        'open.spotify.com/embed/track/abc': new Response(
          spotifyPlayer('Hung Up <3'),
        ),
        'www.googleapis.com/youtube/v3/search': {
          items: [
            {
              id: { videoId: 'dQw4w9WgXcQ' },
              snippet: {
                title: 'Madonna - Hung Up &lt;3 (Official Video)',
                channelTitle: 'Madonna',
              },
            },
          ],
        },
      });
      expect(await links(await get('/songs/1', env))).toEqual([
        ['spotify', true, 'https://open.spotify.com/track/abc'],
        ['apple', true, 'https://geo.music.apple.com/us/album/x/1?i=2'],
        ['youtube', true, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
        ['deezer', true, 'https://www.deezer.com/track/1'],
      ]);
    });

    it('finds a song on Apple Music through its album, without a search', async () => {
      serve({
        'itunes.apple.com/lookup': { results: [appleAlbum, appleSong] },
        'itunes.apple.com/search': new Response(null, { status: 403 }),
      });
      const [, song] = await links(await get('/songs/1'));
      expect(song[2]).toBe('https://geo.music.apple.com/us/album/x/1?i=2');
      const [, found] = await links(await get('/albums/2'));
      expect(found[2]).toBe('https://geo.music.apple.com/us/album/x/1');
    });

    it('asks Apple again when it refuses once', async () => {
      serve({ 'itunes.apple.com/lookup': { results: [appleAlbum] } });
      mockFetch.mockImplementationOnce(async () => Response.json(album));
      mockFetch.mockImplementationOnce(
        async () => new Response(null, { status: 403 }),
      );
      const [, found] = await links(await get('/albums/2'));
      expect(found[1]).toBe(true);
    });

    it('only links to Spotify when its page confirms the song', async () => {
      serve({
        [listenBrainz]: [{ spotify_track_ids: ['live', 'abc'] }],
        'open.spotify.com/embed/track/live': new Response(
          spotifyPlayer('Hung Up <3 (Live)'),
        ),
        'open.spotify.com/embed/track/abc': new Response(
          spotifyPlayer('Hung Up <3'),
        ),
      });
      const [spotify] = await links(await get('/songs/1'));
      expect(spotify[2]).toBe('https://open.spotify.com/track/abc');

      serve({
        [listenBrainz]: [{ spotify_track_ids: ['live'] }],
        'open.spotify.com/embed/track/live': new Response(
          spotifyPlayer('Hung Up <3 (Live)'),
        ),
      });
      const [other] = await links(await get('/songs/1'));
      expect(other[1]).toBe(false);
    });

    it('finds an album on Spotify through one of its songs', async () => {
      serve({
        [listenBrainz]: [{ spotify_track_ids: ['abc'] }],
        'open.spotify.com/track/abc': new Response(
          '<meta name="music:album" content="https://open.spotify.com/album/xyz"/>',
        ),
        'open.spotify.com/embed/album/xyz': new Response(
          spotifyPlayer('Confessions on a Dance Floor'),
        ),
      });
      const [spotify] = await links(await get('/albums/2'));
      expect(spotify[2]).toBe('https://open.spotify.com/album/xyz');
    });

    describe('with an Apple Music key', () => {
      const { privateKey, publicKey } = generateKeyPairSync('ec', {
        namedCurve: 'P-256',
      });
      const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
      const key: MusicEnv = {
        APPLE_MUSIC_TEAM_ID: 'TEAM',
        APPLE_MUSIC_KEY_ID: 'KEY',
        // As some dashboards store it.
        APPLE_MUSIC_PRIVATE_KEY: String(pem).replaceAll('\n', String.raw`\n`),
      };
      const song = {
        attributes: {
          name: 'Hung Up <3',
          artistName: 'Madonna',
          durationInMillis: 337_000,
          url: 'https://music.apple.com/us/album/x/1?i=2',
        },
      };
      const catalog = 'api.music.apple.com/v1/catalog/us';

      it('finds a song by its code, with a signed request', async () => {
        serve({ [`${catalog}/songs`]: { data: [song] } });
        const [, apple] = await links(await get('/songs/1', key));
        expect(apple[2]).toBe('https://geo.music.apple.com/us/album/x/1?i=2');

        const { url, headers } = mockFetch.mock.calls
          .map(([input, init]) => new Request(input, init))
          .find((request) => request.url.includes(catalog))!;
        expect(new URL(url).searchParams.get('filter[isrc]')).toBe(
          'USWB10503596',
        );
        const token = headers.get('authorization') ?? '';
        const [header, claims, signature] = token
          .replace('Bearer ', '')
          .split('.');
        const read = (part: string): unknown =>
          JSON.parse(Buffer.from(part, 'base64url').toString());
        expect(read(header)).toEqual({ alg: 'ES256', kid: 'KEY' });
        expect(read(claims)).toMatchObject({ iss: 'TEAM' });
        const valid = verify(
          'sha256',
          Buffer.from(`${header}.${claims}`),
          { key: publicKey, dsaEncoding: 'ieee-p1363' },
          Buffer.from(signature, 'base64url'),
        );
        expect(valid).toBe(true);
      });

      it('searches when the code is unknown', async () => {
        serve({
          [`${catalog}/songs`]: { data: [] },
          [`${catalog}/search`]: { results: { songs: { data: [song] } } },
        });
        const [, apple] = await links(await get('/songs/1', key));
        expect(apple[1]).toBe(true);
      });

      it('finds nothing for a link that does not exist', async () => {
        serve({ [`${catalog}/songs/7`]: new Response(null, { status: 404 }) });
        const q = encodeURIComponent('https://music.apple.com/us/song/x/7');
        const response = await get(`/search?q=${q}`, key);
        expect(await response.json()).toEqual(nothing);
      });

      it('opens the page even when the key is wrong', async () => {
        const wrong = { ...key, APPLE_MUSIC_PRIVATE_KEY: 'oops' };
        const [, apple] = await links(await get('/songs/1', wrong));
        expect(apple[1]).toBe(false);
      });
    });

    it('links to a search when it cannot find a link', async () => {
      const found = await links(await get('/songs/1'));
      expect(found[0]).toEqual([
        'spotify',
        false,
        'https://open.spotify.com/search/Madonna%20Hung%20Up%20%3C3',
      ]);
      expect(found[2].slice(0, 2)).toEqual(['youtube', false]);
    });

    it('caches a page only briefly when a service failed', async () => {
      const incomplete = await get('/albums/2', env);
      expect(incomplete.headers.get('cache-control')).toContain('s-maxage=300');
      const complete = await get('/albums/2');
      expect(complete.headers.get('cache-control')).toContain('s-maxage=86400');
    });

    it('answers 404 to an unknown ID', async () => {
      serve({ 'api.deezer.com/track/5': { error: { code: 800 } } });
      expect((await get('/songs/5')).status).toBe(404);
      expect((await get('/songs/abc')).status).toBe(404);
      expect(mockOnUnexpectedError).not.toHaveBeenCalled();
    });
  });

  describe('/pages', () => {
    const video = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const madonna = {
      'www.youtube.com/oembed': {
        title: 'Madonna - Hung Up <3 (Official Video)',
        author_name: 'Madonna',
      },
    };

    const create = async (params?: ShareParams) => {
      const response = await share(params);
      expect(response.status).toBe(201);
      return sharedPageSchema.parse(await response.json());
    };

    const open = async (shareId: string) => {
      const response = await get(`/pages/${shareId}`);
      expect(response.status).toBe(200);
      return releasePageSchema.parse(await response.json());
    };

    const linkTo = (page: ReleasePage, service: string) =>
      page.links.find((link) => link.service === service);

    it('stores nothing until a page is shared', async () => {
      await search('hung up');
      await get('/songs/1');
      expect(await readdir(directory)).toEqual([]);

      const { shareId, page } = await create();
      expect(await readdir(directory)).toEqual([`${shareId}.json`]);
      expect(await open(shareId)).toEqual(page);
    });

    it('creates another page each time', async () => {
      const first = await create();
      const second = await create();
      expect(second.shareId).not.toBe(first.shareId);
      expect(second.page).toEqual(first.page);
    });

    it('keeps the link that led to the page', async () => {
      serve(madonna);
      const { source } = await search('https://youtu.be/dQw4w9WgXcQ?si=me');
      expect(source).toEqual({ service: 'youtube', url: video, exact: true });

      const { shareId } = await create({ source: video });
      expect(linkTo(await open(shareId), 'youtube')).toEqual(source);
    });

    it.each([
      ['about something else', video],
      ['from an unknown site', 'https://example.com/watch?v=dQw4w9WgXcQ'],
    ])('ignores a link %s', async (_name, source) => {
      serve({
        'www.youtube.com/oembed': { title: 'my cat', author_name: 'Bob' },
      });
      const { page } = await create({ source });
      expect(linkTo(page, 'youtube')?.exact).toBe(false);
    });

    it('looks again for links that were missing', async () => {
      const refused = {
        'itunes.apple.com/lookup': new Response(null, { status: 403 }),
        'itunes.apple.com/search': new Response(null, { status: 403 }),
      };
      serve(refused);
      const { shareId, page } = await create();
      expect(linkTo(page, 'apple')?.exact).toBe(false);
      serve();
      expect(linkTo(await open(shareId), 'apple')?.exact).toBe(true);
    });

    it('still opens after Deezer has removed the release', async () => {
      const { shareId } = await create();
      serve({ 'api.deezer.com/track/1': { error: { code: 800 } } });
      const page = await open(shareId);
      expect(page.title).toBe('Hung Up <3');
      expect(linkTo(page, 'apple')?.exact).toBe(true);
    });

    it('caches a shared page for longer than a preview', async () => {
      const { shareId } = await create({ kind: 'album', id: '2' });
      const response = await get(`/pages/${shareId}`);
      expect(response.headers.get('cache-control')).toContain(
        's-maxage=2592000',
      );
    });

    it('shares nothing that does not exist', async () => {
      serve({ 'api.deezer.com/track/5': { error: { code: 800 } } });
      expect((await share({ id: '5' })).status).toBe(404);
      expect((await share({ id: '../5' })).status).toBe(422);
      expect(await readdir(directory)).toEqual([]);
    });

    it.each(['k7Rmq6', '..%2Fx', 'favicon.ico'])(
      'answers 404 to %s',
      async (shareId) => {
        expect((await get(`/pages/${shareId}`)).status).toBe(404);
      },
    );

    describe('as HTML', () => {
      const html =
        '<head><!-- preview -->\n<title>Skeud.link</title>\n<!-- /preview --></head>';

      const openHTML = async (shareId: string) =>
        createPages({
          music: createMusic(),
          html,
          onUnexpectedError: mockOnUnexpectedError,
        }).request(`/${shareId}`);

      it('writes an escaped preview, without asking any service', async () => {
        const { shareId } = await create();
        mockFetch.mockClear();
        const body = await (await openHTML(shareId)).text();
        expect(body).toContain('<title>Hung Up &lt;3 · Madonna</title>');
        expect(body).toContain('og:image" content="https://covers/xl"');
        expect(body).not.toContain('Skeud.link');
        expect(mockFetch).not.toHaveBeenCalled();
      });

      it('answers 404 to an unknown ID', async () => {
        const response = await openHTML('k7Rmq6');
        expect(response.status).toBe(404);
        expect(response.headers.get('cache-control')).toBeNull();
      });
    });
  });
});
