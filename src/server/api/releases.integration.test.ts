import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type PaintCard } from '@/server/card';
import { createMusicFromEnv, type MusicEnv } from '@/server/music';
import { createPages } from '@/server/page';
import { createFileStore } from '@/server/shared-pages';
import {
  PROBLEM_TYPES,
  problemSchema,
  previewSchema,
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
const nothing = {
  match: null,
  source: null,
  pasted: null,
  songs: [],
  albums: [],
};

const listenBrainz = 'labs.api.listenbrainz.org/spotify-id-from-metadata/json';

const soundCloudSong = {
  title: 'Flickermood by Forss',
  author_name: 'Forss',
  thumbnail_url: 'https://i1/cover.jpg',
};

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

const spotifyEnv: MusicEnv = {
  SPOTIFY_CLIENT_ID: 'ID',
  SPOTIFY_CLIENT_SECRET: 'SECRET',
};
const spotifyToken = 'accounts.spotify.com/api/token';
const spotifySearch = 'api.spotify.com/v1/search';
const spotifySong = {
  id: 'abc',
  name: 'Hung Up <3',
  artists: [{ name: 'Madonna' }],
  duration_ms: 337_000,
  album: { images: [{ url: 'https://covers/spotify' }] },
};
const spotifyAnswers: Answers = {
  [spotifyToken]: { access_token: 'TOKEN', expires_in: 3600 },
  [spotifySearch]: { tracks: { items: [null, spotifySong] } },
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

  const share = async (request: Record<string, unknown> = {}) =>
    createAPI().request('/api/v1/pages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'song',
        id: '1',
        source: null,
        links: [{ service: 'spotify', url: null }],
        ...request,
      }),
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

    it('lists results for a link in doubt, with the link itself', async () => {
      serve({
        'www.youtube.com/oembed': { title: 'my cat', author_name: 'Bob' },
      });
      const result = await search('https://youtu.be/dQw4w9WgXcQ');
      expect(result.match).toBeNull();
      expect(result.songs).toHaveLength(1);
      expect(result.pasted).toMatchObject({ id: null, title: 'my cat' });
      expect(result.source?.service).toBe('youtube');
    });

    it('opens a link that Deezer has nothing like', async () => {
      serve({
        'api.deezer.com/search/track': { data: [] },
        'api.deezer.com/search/album': { data: [] },
        'soundcloud.com/oembed': soundCloudSong,
      });
      const { match, source } = await search(
        'https://soundcloud.com/forss/flickermood?si=me',
      );
      expect(match).toEqual({
        kind: 'song',
        id: null,
        title: 'Flickermood',
        artist: 'Forss',
        cover: 'https://i1/cover.jpg',
      });
      expect(source?.url).toBe('https://soundcloud.com/forss/flickermood');
    });

    it('opens a Bandcamp link', async () => {
      const html = `
        <meta property="og:title" content="Hung Up &lt;3, by Madonna">
        <meta property="og:image" content="https://f4/cover.jpg">`;
      serve({ 'madonna.bandcamp.com/track/hung-up': new Response(html) });
      const { match } = await search(
        'https://madonna.bandcamp.com/track/hung-up',
      );
      expect(match).toMatchObject({ kind: 'song', id: '1' });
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
      const preview = previewSchema.parse(await response.json());
      return preview.links.map(({ service, url }) => [service, url]);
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
        ['spotify', 'https://open.spotify.com/track/abc'],
        ['apple', 'https://geo.music.apple.com/us/album/x/1?i=2'],
        ['soundcloud', null],
        ['youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
        ['deezer', 'https://www.deezer.com/track/1'],
        ['bandcamp', null],
      ]);
    });

    it('finds a song on Apple Music through its album, without a search', async () => {
      serve({
        'itunes.apple.com/lookup': { results: [appleAlbum, appleSong] },
        'itunes.apple.com/search': new Response(null, { status: 403 }),
      });
      const [, song] = await links(await get('/songs/1'));
      expect(song[1]).toBe('https://geo.music.apple.com/us/album/x/1?i=2');
      const [, found] = await links(await get('/albums/2'));
      expect(found[1]).toBe('https://geo.music.apple.com/us/album/x/1');
    });

    it('asks Apple again when it refuses once', async () => {
      serve({ 'itunes.apple.com/lookup': { results: [appleAlbum] } });
      mockFetch.mockImplementationOnce(async () => Response.json(album));
      mockFetch.mockImplementationOnce(
        async () => new Response(null, { status: 403 }),
      );
      const [, found] = await links(await get('/albums/2'));
      expect(found[1]).not.toBeNull();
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
      expect(spotify[1]).toBe('https://open.spotify.com/track/abc');

      serve({
        [listenBrainz]: [{ spotify_track_ids: ['live'] }],
        'open.spotify.com/embed/track/live': new Response(
          spotifyPlayer('Hung Up <3 (Live)'),
        ),
      });
      const [other] = await links(await get('/songs/1'));
      expect(other[1]).toBeNull();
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
      expect(spotify[1]).toBe('https://open.spotify.com/album/xyz');
    });

    it('looks up the songs of an album by full title and every artist', async () => {
      const single = {
        ...album,
        contributors: [{ name: 'Madonna' }, { name: 'Stuart Price' }],
        tracks: { data: [{ title: "Hung Up (We're Waiting)" }] },
      };
      serve({ 'api.deezer.com/album/2': single });
      await get('/albums/2');
      const requests = mockFetch.mock.calls
        .map(([input, init]) => new Request(input, init))
        .filter(({ url }) => url.includes(listenBrainz));
      expect(await requests.at(0)?.json()).toContainEqual({
        artist_name: 'Madonna, Stuart Price',
        release_name: 'Confessions on a Dance Floor',
        track_name: "Hung Up (We're Waiting)",
      });
    });

    describe('with a Spotify app', () => {
      it('finds a song by its code', async () => {
        serve(spotifyAnswers);
        const [spotify] = await links(await get('/songs/1', spotifyEnv));
        expect(spotify[1]).toBe('https://open.spotify.com/track/abc');

        const requests = mockFetch.mock.calls.map(
          ([input, init]) => new Request(input, init),
        );
        const token = requests.find(({ url }) => url.includes('/api/token'))!;
        expect(token.headers.get('authorization')).toBe(
          `Basic ${Buffer.from('ID:SECRET').toString('base64')}`,
        );
        expect(await token.text()).toBe('grant_type=client_credentials');
        const { url, headers } = requests.find(({ url: address }) =>
          address.includes(spotifySearch),
        )!;
        expect(headers.get('authorization')).toBe('Bearer TOKEN');
        const { searchParams } = new URL(url);
        expect(searchParams.get('q')).toBe('isrc:USWB10503596');
        expect(searchParams.get('market')).toBe('US');
      });

      it('finds an album', async () => {
        const items = [
          {
            id: 'xyz',
            name: 'Confessions on a Dance Floor',
            artists: [{ name: 'Madonna' }],
          },
        ];
        serve({ ...spotifyAnswers, [spotifySearch]: { albums: { items } } });
        const [spotify] = await links(await get('/albums/2', spotifyEnv));
        expect(spotify[1]).toBe('https://open.spotify.com/album/xyz');
      });

      it.each([
        ['refuses', { [spotifySearch]: new Response(null, { status: 429 }) }],
        [
          'rejects the secret',
          { [spotifyToken]: new Response(null, { status: 400 }) },
        ],
      ])('does without the API when it %s', async (_, failure) => {
        serve({
          ...spotifyAnswers,
          ...failure,
          [listenBrainz]: [{ spotify_track_ids: ['free'] }],
          'open.spotify.com/embed/track/free': new Response(
            spotifyPlayer('Hung Up <3'),
          ),
        });
        const [spotify] = await links(await get('/songs/1', spotifyEnv));
        expect(spotify[1]).toBe('https://open.spotify.com/track/free');
      });

      it('opens a Spotify link even with a wrong secret', async () => {
        serve({
          [spotifyToken]: new Response(null, { status: 400 }),
          'open.spotify.com/embed/track/abc': new Response(
            spotifyPlayer('Hung Up <3'),
          ),
        });
        const q = encodeURIComponent('https://open.spotify.com/track/abc');
        const response = await get(`/search?q=${q}`, spotifyEnv);
        const { match } = searchResultSchema.parse(await response.json());
        expect(match).toMatchObject({ kind: 'song', id: '1' });
      });
    });

    const readLinks = async (path: string, variables?: MusicEnv) => {
      const response = await get(path, variables);
      const { links: found } = previewSchema.parse(await response.json());
      return new Map(found.map((link) => [link.service, link]));
    };

    it('offers a search when it cannot tell', async () => {
      const found = await readLinks('/songs/1');
      expect(found.get('spotify')).toEqual({
        service: 'spotify',
        url: null,
        temporary: false,
        searchURL: 'https://open.spotify.com/search/Madonna%20Hung%20Up%20%3C3',
        missing: false,
        candidates: null,
      });
      expect(found.get('bandcamp')?.missing).toBe(false);
    });

    it('tells a missing release from a doubt and from a failure', async () => {
      const other = { ...appleSong, trackName: 'Hung Up <3 (Live)' };
      serve({ 'itunes.apple.com/search': { results: [other] } });
      const doubt = (await readLinks('/songs/1')).get('apple');
      expect(doubt).toMatchObject({ url: null, missing: false });
      expect(doubt?.candidates).toHaveLength(1);

      serve({ 'itunes.apple.com/search': { results: [] } });
      const missing = (await readLinks('/songs/1')).get('apple');
      expect(missing).toMatchObject({ url: null, missing: true });

      serve({
        'itunes.apple.com/search': new Response(null, { status: 403 }),
      });
      const failed = (await readLinks('/songs/1')).get('apple');
      expect(failed).toMatchObject({ url: null, missing: false });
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

  describe('GET /previews', () => {
    it('previews what is not on Deezer', async () => {
      serve({
        'soundcloud.com/oembed': soundCloudSong,
        'api.deezer.com/search/track': { data: [] },
      });
      const url = 'https://soundcloud.com/forss/flickermood';
      const response = await get(`/previews?url=${encodeURIComponent(url)}`);
      const preview = previewSchema.parse(await response.json());
      expect(preview).toMatchObject({ id: null, title: 'Flickermood' });
      const found = new Map(preview.links.map((link) => [link.service, link]));
      expect(found.get('soundcloud')?.url).toBe(url);
      expect(found.get('deezer')?.missing).toBe(true);
    });
  });

  describe('GET /candidates', () => {
    const find = async (query: Record<string, string>) =>
      get(
        `/candidates?${new URLSearchParams({ kind: 'song', title: 'Hung Up <3', artist: 'Madonna', ...query }).toString()}`,
        env,
      );

    it('lists every version, not only the match', async () => {
      const video = (id: string, title: string) => ({
        id: { videoId: id },
        snippet: { title, channelTitle: 'Madonna' },
      });
      serve({
        'www.googleapis.com/youtube/v3/search': {
          items: [video('a', 'Hung Up &lt;3'), video('b', 'Hung Up (Live)')],
        },
      });
      const response = await find({ service: 'youtube' });
      expect(await response.json()).toEqual([
        expect.objectContaining({
          url: 'https://www.youtube.com/watch?v=a',
          title: 'Hung Up <3',
        }),
        expect.objectContaining({ title: 'Hung Up (Live)' }),
      ]);
    });

    it('has none where searching is not possible', async () => {
      const response = await find({ service: 'bandcamp' });
      expect(await response.json()).toEqual([]);
    });

    it('answers 422 for an unknown service', async () => {
      expect((await find({ service: 'napster' })).status).toBe(422);
    });
  });

  describe('GET /links', () => {
    const read = async (url: string) =>
      get(`/links?url=${encodeURIComponent(url)}`);

    it('describes a link', async () => {
      serve({ 'soundcloud.com/oembed': soundCloudSong });
      const response = await read('https://soundcloud.com/forss/flickermood');
      expect(await response.json()).toMatchObject({
        service: 'soundcloud',
        title: 'Flickermood',
      });
    });

    it('answers 404 to a link that leads nowhere', async () => {
      serve({ 'soundcloud.com/oembed': new Response(null, { status: 404 }) });
      const gone = await read('https://soundcloud.com/forss/gone');
      expect(gone.status).toBe(404);
      expect((await read('https://example.com/song')).status).toBe(404);
      expect((await read('hello')).status).toBe(404);
    });

    it('does not follow a Bandcamp page to another site', async () => {
      const moved = new Response(null, {
        status: 302,
        headers: { location: 'https://internal/secret' },
      });
      serve({ 'madonna.bandcamp.com/track/x': moved });
      const response = await read('https://madonna.bandcamp.com/track/x');
      expect(response.status).toBe(502);
      expect(mockFetch).toHaveBeenCalledOnce();
    });
  });

  describe('/pages', () => {
    const video = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

    const create = async (request?: Record<string, unknown>) => {
      const response = await share(request);
      expect(response.status).toBe(201);
      return sharedPageSchema.parse(await response.json());
    };

    const open = async (shareId: string) => {
      const response = await get(`/pages/${shareId}`);
      expect(response.status).toBe(200);
      return releasePageSchema.parse(await response.json());
    };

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

    it('only links to the chosen services, as chosen', async () => {
      const { page } = await create({
        links: [
          { service: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ?si=me' },
          { service: 'spotify', url: null },
        ],
      });
      expect(page.links).toEqual([
        {
          service: 'spotify',
          url: 'https://open.spotify.com/search/Madonna%20Hung%20Up%20%3C3',
          exact: false,
        },
        { service: 'youtube', url: video, exact: true },
      ]);
    });

    it.each([
      ['to another site', [{ service: 'youtube', url: 'https://evil.com/x' }]],
      ['to another service', [{ service: 'spotify', url: video }]],
      ['that runs', [{ service: 'youtube', url: 'javascript:alert(1)' }]],
      [
        'twice',
        [
          { service: 'youtube', url: video },
          { service: 'youtube', url: null },
        ],
      ],
      ['to nothing', []],
    ])('refuses links %s', async (_name, links) => {
      expect((await share({ links })).status).toBe(422);
      expect(await readdir(directory)).toEqual([]);
    });

    it('shares what is not on Deezer', async () => {
      serve({ 'soundcloud.com/oembed': soundCloudSong });
      const source = 'https://soundcloud.com/forss/flickermood';
      const { page } = await create({
        id: null,
        source,
        links: [{ service: 'soundcloud', url: source }],
      });
      expect(page).toMatchObject({ id: null, title: 'Flickermood' });
      expect((await share({ id: null })).status).toBe(422);
    });

    it('opens without asking any service', async () => {
      const { shareId } = await create();
      mockFetch.mockClear();
      expect((await open(shareId)).title).toBe('Hung Up <3');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('caches a shared page for longer than a preview', async () => {
      const { shareId } = await create({ kind: 'album', id: '2' });
      const response = await get(`/pages/${shareId}`);
      expect(response.headers.get('cache-control')).toContain(
        's-maxage=2592000',
      );
    });

    describe('with a link that must not be saved', () => {
      const url = 'https://open.spotify.com/track/abc';
      const links = [{ service: 'spotify', url, temporary: true }];

      it('shows it, but saves a search', async () => {
        const response = await share({ links });
        const { shareId, page } = sharedPageSchema.parse(await response.json());
        expect(page.links).toEqual([{ service: 'spotify', url, exact: true }]);

        const [file] = await readdir(directory);
        const saved = await readFile(join(directory, file), 'utf8');
        expect(saved).not.toContain(url);

        serve(spotifyAnswers);
        const opened = await get(`/pages/${shareId}`, spotifyEnv);
        const found = releasePageSchema.parse(await opened.json());
        expect(found.links).toEqual(page.links);
        expect(opened.headers.get('cache-control')).toContain('s-maxage=86400');
      });

      it('opens a search for a while when it cannot be found again', async () => {
        const response = await share({ links });
        const { shareId } = sharedPageSchema.parse(await response.json());
        mockFetch.mockRejectedValue(new TypeError('fetch failed'));
        const opened = await get(`/pages/${shareId}`, spotifyEnv);
        const { links: found } = releasePageSchema.parse(await opened.json());
        expect(found[0].exact).toBe(false);
        expect(opened.headers.get('cache-control')).toContain('s-maxage=300');
      });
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

      const mockPaintCard = vi.fn<PaintCard>();

      beforeEach(() => {
        mockPaintCard.mockResolvedValue(Uint8Array.of(1, 2, 3));
      });

      const openPage = async (path: string) =>
        createPages({
          music: createMusic(),
          paintCard: mockPaintCard,
          html,
          origin: 'https://skeud.link',
          onUnexpectedError: mockOnUnexpectedError,
        }).request(path);

      const openHTML = async (shareId: string) => openPage(`/${shareId}`);
      const openCard = async (shareId: string) =>
        openPage(`/${shareId}/card.jpg`);

      it('writes an escaped preview, without asking any service', async () => {
        const { shareId } = await create();
        mockFetch.mockClear();
        const body = await (await openHTML(shareId)).text();
        expect(body).toContain('<title>Hung Up &lt;3 · Madonna</title>');
        expect(body).toContain('og:title" content="Hung Up &lt;3 · Madonna"');
        expect(body).toContain('og:description" content="Song on Spotify"');
        expect(body).toContain(
          `og:image" content="https://skeud.link/${shareId}/card.jpg"`,
        );
        expect(body).toContain(
          `og:url" content="https://skeud.link/${shareId}"`,
        );
        expect(body).not.toContain('<title>Skeud.link</title>');
        expect(mockFetch).not.toHaveBeenCalled();
      });

      it('draws a card with the cover', async () => {
        const { shareId, page } = await create();
        const headers = { 'content-type': 'image/jpeg' };
        serve({ 'covers/xl': new Response(Uint8Array.of(9), { headers }) });
        const response = await openCard(shareId);
        expect(response.headers.get('content-type')).toBe('image/jpeg');
        expect(response.headers.get('cache-control')).toContain('2592000');
        expect(await response.bytes()).toEqual(Uint8Array.of(1, 2, 3));
        expect(mockPaintCard).toHaveBeenCalledExactlyOnceWith(
          page,
          Uint8Array.of(9),
        );
      });

      it.each([
        ['fails', {}],
        ['is not an image', { 'covers/xl': new Response('<html>') }],
      ])('does without a cover that %s, for a while', async (_name, extra) => {
        const { shareId, page } = await create();
        serve(extra);
        const response = await openCard(shareId);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toContain('s-maxage=300');
        expect(mockPaintCard).toHaveBeenCalledExactlyOnceWith(page, null);
      });

      it('does not cache a card that cannot be drawn', async () => {
        const { shareId } = await create();
        mockPaintCard.mockRejectedValue(new Error('no'));
        const response = await openCard(shareId);
        expect(response.status).toBe(500);
        expect(response.headers.get('cache-control')).toBeNull();
      });

      it('has no card for an unknown ID', async () => {
        const response = await openCard('k7Rmq6');
        expect(response.status).toBe(404);
        expect(response.headers.get('cache-control')).toBeNull();
      });

      it('answers 404 to an unknown ID', async () => {
        const response = await openHTML('k7Rmq6');
        expect(response.status).toBe(404);
        expect(response.headers.get('cache-control')).toBeNull();
      });
    });
  });
});
