import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMusicFromEnv, type MusicEnv } from '@/server/music';
import { createPages } from '@/server/page';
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

  const get = async (path: string, variables: MusicEnv = {}) =>
    createApiV1({
      music: createMusicFromEnv(variables),
      onUnexpectedError: mockOnUnexpectedError,
    }).request(`/api/v1${path}`);

  const search = async (q: string) => {
    const response = await get(
      `/search?${new URLSearchParams({ q }).toString()}`,
    );
    return searchResultSchema.parse(await response.json());
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', mockFetch);
    vi.spyOn(console, 'warn').mockReturnValue(undefined);
    serve();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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
      expect(result).toEqual({ match: null, songs: [], albums: [] });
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
      expect(bad).toEqual({ match: null, songs: [], albums: [] });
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
      expect(complete.headers.get('cache-control')).toContain(
        's-maxage=2592000',
      );
    });

    it('answers 404 to an unknown ID', async () => {
      serve({ 'api.deezer.com/track/5': { error: { code: 800 } } });
      expect((await get('/songs/5')).status).toBe(404);
      expect((await get('/songs/abc')).status).toBe(404);
      expect(mockOnUnexpectedError).not.toHaveBeenCalled();
    });
  });

  describe('pages', () => {
    const html =
      '<head><!-- preview -->\n<title>Skeud.link</title>\n<!-- /preview --></head>';

    const open = async (path: string) =>
      createPages({
        music: createMusicFromEnv({}),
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
