import { type Clue } from './matching';

/**
 * Guesses the title and artist of something that anyone can upload, such as a
 * video. YouTube's own videos are on "Artist - Topic" channels; other uploads are
 * often called "Artist - Title".
 *
 * @param title - Title of the upload.
 * @param channel - Name of the channel or the uploader.
 * @returns Ways to read them, most likely first.
 */
export function readUploadTitle(
  title: string,
  channel: string,
): [Clue, ...Clue[]] {
  const name = title.replace(/^Album - /, '');
  const artist = channel.replace(/ - Topic$|VEVO$/, '').trim();
  const own: Clue = { title: name, artist, duration: null };
  const parts = /^(.+?)\s+[-–—]\s+(.+)$/.exec(name);
  if (parts === null || channel.endsWith(' - Topic')) {
    return [own];
  }
  return [
    { title: parts[2], artist: parts[1], duration: null },
    own,
    { title: parts[1], artist: parts[2], duration: null },
  ];
}
