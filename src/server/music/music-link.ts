import { type ReleaseKind, type Service } from '@/shared/api';

/** A song or an album on a music service. */
export type MusicLink = {
  /** The service. */
  service: Service;
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** The service's ID, or its path where there is none. */
  id: string;
  /** Its address, without tracking. */
  url: string;
  /** Apple Music's two-letter country. */
  country?: string;
};

// The links that phone apps share. They redirect to the full address.
const SHORT_HOSTS = [
  'link.deezer.com',
  'deezer.page.link',
  'spotify.link',
  'spotify.app.link',
  'on.soundcloud.com',
];

const KINDS: Record<string, ReleaseKind> = { track: 'song', album: 'album' };

const parsePath = (
  service: Service,
  site: string,
  path: string,
): MusicLink | undefined => {
  const match = /\/(track|album)\/([A-Za-z0-9]+)/.exec(path);
  return match === null
    ? undefined
    : {
        service,
        kind: KINDS[match[1]],
        id: match[2],
        url: `${site}/${match[1]}/${match[2]}`,
      };
};

/**
 * Moves an Apple Music address to the host that sends visitors to the store of
 * their own country. It must still name a country where the release exists.
 *
 * @param address - Address of a song or an album.
 */
export function localizeAppleURL(address: string): string {
  const { pathname, searchParams } = new URL(address);
  const url = new URL(pathname, 'https://geo.music.apple.com');
  const song = searchParams.get('i');
  if (song !== null) {
    url.searchParams.set('i', song);
  }
  return url.href;
}

const parseApple = (url: URL): MusicLink | undefined => {
  const match =
    /^\/(?:([a-z]{2})\/)?(album|song)\/(?:[^/]+\/)?(?:id)?(\d+)/.exec(
      url.pathname,
    );
  if (match === null) {
    return undefined;
  }
  const country = match.at(1) ?? 'us';
  const address = localizeAppleURL(url.href);
  const song = url.searchParams.get('i');
  if (song !== null && /^\d+$/.test(song)) {
    return { service: 'apple', kind: 'song', id: song, url: address, country };
  }
  const kind = match[2] === 'song' ? 'song' : 'album';
  return { service: 'apple', kind, id: match[3], url: address, country };
};

const parseYouTube = (url: URL): MusicLink | undefined => {
  const path = /^\/(?:shorts|live|embed)\/([\w-]+)/.exec(url.pathname);
  const video =
    url.hostname === 'youtu.be'
      ? url.pathname.slice(1)
      : (url.searchParams.get('v') ?? path?.at(1));
  if (video !== undefined && /^[\w-]{11}$/.test(video)) {
    const address = `https://www.youtube.com/watch?v=${video}`;
    return { service: 'youtube', kind: 'song', id: video, url: address };
  }
  const list = url.searchParams.get('list');
  return list !== null && /^[\w-]+$/.test(list)
    ? {
        service: 'youtube',
        kind: 'album',
        id: list,
        url: `https://www.youtube.com/playlist?list=${list}`,
      }
    : undefined;
};

// Tabs of a profile, which look like songs.
const SOUNDCLOUD_TABS = [
  'sets',
  'tracks',
  'albums',
  'popular-tracks',
  'likes',
  'reposts',
  'comments',
  'followers',
  'following',
];

const parseSoundCloud = (url: URL): MusicLink | undefined => {
  const match = /^\/([\w-]+)\/(sets\/)?([\w-]+)\/?$/.exec(url.pathname);
  if (match === null) {
    return undefined;
  }
  const [, user, set = '', name] = match;
  if (set === '' && SOUNDCLOUD_TABS.includes(name)) {
    return undefined;
  }
  const id = `${user}/${set}${name}`;
  return {
    service: 'soundcloud',
    kind: set === '' ? 'song' : 'album',
    id,
    url: `https://soundcloud.com/${id}`,
  };
};

const parseBandcamp = (url: URL): MusicLink | undefined => {
  const match = /^\/(track|album)\/([\w-]+)\/?$/.exec(url.pathname);
  if (match === null) {
    return undefined;
  }
  const id = `${url.hostname}/${match[1]}/${match[2]}`;
  return {
    service: 'bandcamp',
    kind: KINDS[match[1]],
    id,
    url: `https://${id}`,
  };
};

/**
 * Finds an address in a text. People paste addresses without `https://`, and
 * apps share them with a sentence around.
 *
 * @param text - What was typed or pasted.
 */
export function findURL(text: string): URL | undefined {
  const spotify = /^spotify:(track|album):(\w+)$/.exec(text.trim());
  if (spotify !== null) {
    return new URL(`https://open.spotify.com/${spotify[1]}/${spotify[2]}`);
  }
  const address = /https?:\/\/\S+/i.exec(text)?.at(0);
  if (address !== undefined) {
    return URL.parse(address) ?? undefined;
  }
  return /^[\w-]+(\.[\w-]+)+\/\S+$/.test(text.trim())
    ? (URL.parse(`https://${text.trim()}`) ?? undefined)
    : undefined;
}

/**
 * Reads the address of a song or an album.
 *
 * @param url - Any address.
 * @returns `undefined` when it isn't a song or an album on a known service.
 */
export function parseMusicLink(url: URL): MusicLink | undefined {
  // Each artist has a subdomain.
  if (/^[a-z0-9-]+\.bandcamp\.com$/.test(url.hostname)) {
    return parseBandcamp(url);
  }
  switch (url.hostname) {
    case 'open.spotify.com':
    case 'play.spotify.com':
      return parsePath('spotify', 'https://open.spotify.com', url.pathname);
    case 'deezer.com':
    case 'www.deezer.com':
      return parsePath('deezer', 'https://www.deezer.com', url.pathname);
    case 'music.apple.com':
    case 'geo.music.apple.com':
    case 'itunes.apple.com':
      return parseApple(url);
    case 'youtu.be':
    case 'youtube.com':
    case 'www.youtube.com':
    case 'm.youtube.com':
    case 'music.youtube.com':
      return parseYouTube(url);
    case 'soundcloud.com':
    case 'www.soundcloud.com':
    case 'm.soundcloud.com':
      return parseSoundCloud(url);
    default:
      return undefined;
  }
}

/**
 * Tells whether an address is a short link from a known service, and so safe to
 * request.
 *
 * @param url - Any address.
 */
export function shortLink(url: URL): boolean {
  return url.protocol === 'https:' && SHORT_HOSTS.includes(url.host);
}
