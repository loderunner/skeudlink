import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMusicFromEnv, type MusicEnv } from '@/server/music';
import { createPages } from '@/server/page';
import { createFileStore } from '@/server/saved-pages';
import {
  PROBLEM_TYPES,
  problemSchema,
  releasePageSchema,
  searchResultSchema,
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
const player = {
  props: {
    pageProps: {
      state: {
        data: {
          entity: { name: 'Hung Up <3', artists: [{ name: 'Madonna' }] },
        },
      },
    },
  },
};

const nothing = { match: null, source: null, songs: [], albums: [] };

type Answers = Record<string, unknown>;

const answers: Answers = {
  'api.deezer.com/search/track': { data: [track, { ...track, id: 9 }] },
  'api.deezer.com/search/album': { data: [album] },
  'api.deezer.com/track/1': track,
  'api.deezer.com/album/2': album,
  'itunes.apple.com/search': { results: [appleSong] },
  'itunes.apple.com/lookup': { results: [] },
};

const env: MusicEnv = {
  SPOTIFY_CLIENT_ID: 'id',
  SPOTIFY_CLIENT_SECRET: 'secret',
  YOUTUBE_API_KEY: 'key',
};

describe('the site', () => {
  const mockFetch = vi.fn<typeof fetch>();
  const mockOnUnexpectedError = vi.fn();
  const mockPurge = vi.fn<(tag: string) => Promise<void>>();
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
      purge: mockPurge,
      onUnexpectedError: mockOnUnexpectedError,
    });

  const get = async (path: string, variables: MusicEnv = {}) =>
    createAPI(variables).request(`/api/v1${path}`);

  const save = async (path: string, source: string | null = null) =>
    createAPI().request(`/api/v1${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source }),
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
      const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(player)}</script>`;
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
        'accounts.spotify.com/api/token': { access_token: 't', expires_in: 9 },
        'api.spotify.com/v1/search': {
          tracks: { items: [{ id: 'abc', name: 'Hung Up', artists: [] }] },
        },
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
        ['apple', true, 'https://music.apple.com/us/album/x/1?i=2'],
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
      expect(song[2]).toBe('https://music.apple.com/us/album/x/1?i=2');
      const [, found] = await links(await get('/albums/2'));
      expect(found[2]).toBe('https://music.apple.com/us/album/x/1');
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

    it('links to a search without keys', async () => {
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

  describe('PUT /songs/:id', () => {
    const video = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const madonna = {
      'www.youtube.com/oembed': {
        title: 'Madonna - Hung Up <3 (Official Video)',
        author_name: 'Madonna',
      },
    };

    const read = async (response: Response) => {
      expect(response.status).toBe(200);
      return releasePageSchema.parse(await response.json());
    };
    const find = async (response: Response, service: string) =>
      (await read(response)).links.find((link) => link.service === service);

    it('stores nothing until a page is saved', async () => {
      await search('hung up');
      expect((await read(await get('/songs/1'))).saved).toBe(false);
      expect(await readdir(directory)).toEqual([]);

      expect((await read(await save('/songs/1'))).saved).toBe(true);
      expect(await readdir(join(directory, 'song'))).toEqual(['1.json']);
      expect(mockPurge).toHaveBeenCalledExactlyOnceWith('song-1');
    });

    it('keeps the link that led to the page', async () => {
      serve(madonna);
      const { source } = await search('https://youtu.be/dQw4w9WgXcQ?si=me');
      expect(source).toEqual({ service: 'youtube', url: video, exact: true });

      await save('/songs/1', video);
      expect(await find(await get('/songs/1'), 'youtube')).toEqual(source);
    });

    it.each([
      ['about something else', video],
      ['from an unknown site', 'https://example.com/watch?v=dQw4w9WgXcQ'],
    ])('ignores a link %s', async (_name, source) => {
      serve({
        'www.youtube.com/oembed': { title: 'my cat', author_name: 'Bob' },
      });
      const link = await find(await save('/songs/1', source), 'youtube');
      expect(link?.exact).toBe(false);
    });

    it('never changes a saved link', async () => {
      serve(madonna);
      await save('/songs/1', video);
      await save('/songs/1', 'https://www.youtube.com/watch?v=aaaaaaaaaaa');
      const link = await find(await get('/songs/1'), 'youtube');
      expect(link?.url).toBe(video);
    });

    it('adds the links that were missing the first time', async () => {
      await save('/songs/1');
      serve(madonna);
      await save('/songs/1', video);
      const link = await find(await get('/songs/1'), 'youtube');
      expect(link?.url).toBe(video);
    });

    it('still opens after Deezer has removed the release', async () => {
      await save('/songs/1');
      serve({ 'api.deezer.com/track/1': { error: { code: 800 } } });
      const page = await read(await get('/songs/1'));
      expect(page).toMatchObject({ title: 'Hung Up <3', saved: true });
      expect(page.links.map(({ exact }) => exact)).toEqual([
        false,
        true,
        false,
        true,
      ]);
    });

    it('caches a saved page for longer', async () => {
      await save('/albums/2');
      const response = await get('/albums/2');
      expect(response.headers.get('cache-control')).toContain(
        's-maxage=2592000',
      );
      expect(response.headers.get('vercel-cache-tag')).toBe('album-2');
    });

    it('saves even if the cache cannot be purged', async () => {
      mockPurge.mockRejectedValue(new Error('purge failed'));
      expect((await read(await save('/albums/2'))).saved).toBe(true);
      expect(mockOnUnexpectedError).toHaveBeenCalledOnce();
    });

    it('does not save what does not exist', async () => {
      serve({ 'api.deezer.com/track/5': { error: { code: 800 } } });
      expect((await save('/songs/5')).status).toBe(404);
      expect(await readdir(directory)).toEqual([]);
    });
  });

  describe('without storage', () => {
    const failing = async () => Promise.reject(new Error('No store'));

    it('opens pages, cached only briefly, but cannot save them', async () => {
      const api = createApiV1({
        music: createMusicFromEnv({}, { read: failing, update: failing }),
        purge: mockPurge,
        onUnexpectedError: mockOnUnexpectedError,
      });
      const response = await api.request('/api/v1/songs/1');
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toContain('s-maxage=300');
      const saved = await api.request('/api/v1/songs/1', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: '{"source":null}',
      });
      expect(saved.status).toBe(500);
    });
  });

  describe('pages', () => {
    const html =
      '<head><!-- preview -->\n<title>Skeud.link</title>\n<!-- /preview --></head>';

    const open = async (path: string) =>
      createPages({
        music: createMusic(),
        html,
        onUnexpectedError: mockOnUnexpectedError,
      }).request(path);

    it('writes an escaped preview', async () => {
      const body = await (await open('/song/1')).text();
      expect(body).toContain('<title>Hung Up &lt;3 · Madonna</title>');
      expect(body).toContain('og:image" content="https://covers/xl"');
      expect(body).not.toContain('Skeud.link');
    });

    it('still opens when Deezer fails, and is not cached', async () => {
      serve({ 'api.deezer.com/track/1': { error: { code: 4 } } });
      const response = await open('/song/1');
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBeNull();
      expect(await response.text()).toBe(html);
    });
  });
});
