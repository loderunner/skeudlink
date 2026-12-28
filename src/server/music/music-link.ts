import { type ReleaseKind, type Service } from '@/shared/api';

/** A song or an album on a music service. */
export type MusicLink = {
  /** The service. */
  service: Service;
  /** Whether it is a song or an album. */
  kind: ReleaseKind;
  /** The service's ID. */
  id: string;
  /** Apple Music's two-letter country. */
  country?: string;
};

// The links that phone apps share. They redirect to the full address.
const SHORT_HOSTS = [
  'link.deezer.com',
  'deezer.page.link',
  'spotify.link',
  'spotify.app.link',
];

const KINDS: Record<string, ReleaseKind> = { track: 'song', album: 'album' };

const parsePath = (service: Service, path: string): MusicLink | undefined => {
  const match = /\/(track|album)\/([A-Za-z0-9]+)/.exec(path);
  return match === null
    ? undefined
    : { service, kind: KINDS[match[1]], id: match[2] };
};

const parseApple = (url: URL): MusicLink | undefined => {
  const match =
    /^\/(?:([a-z]{2})\/)?(album|song)\/(?:[^/]+\/)?(?:id)?(\d+)/.exec(
      url.pathname,
    );
  if (match === null) {
    return undefined;
  }
  const country = match.at(1) ?? 'us';
  const song = url.searchParams.get('i');
  if (song !== null && /^\d+$/.test(song)) {
    return { service: 'apple', kind: 'song', id: song, country };
  }
  const kind = match[2] === 'song' ? 'song' : 'album';
  return { service: 'apple', kind, id: match[3], country };
};

const parseYouTube = (url: URL): MusicLink | undefined => {
  const path = /^\/(?:shorts|live|embed)\/([\w-]+)/.exec(url.pathname);
  const video =
    url.hostname === 'youtu.be'
      ? url.pathname.slice(1)
      : (url.searchParams.get('v') ?? path?.at(1));
  if (video !== undefined && /^[\w-]{11}$/.test(video)) {
    return { service: 'youtube', kind: 'song', id: video };
  }
  const list = url.searchParams.get('list');
  return list !== null && /^[\w-]+$/.test(list)
    ? { service: 'youtube', kind: 'album', id: list }
    : undefined;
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
  switch (url.hostname) {
    case 'open.spotify.com':
    case 'play.spotify.com':
      return parsePath('spotify', url.pathname);
    case 'deezer.com':
    case 'www.deezer.com':
      return parsePath('deezer', url.pathname);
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
