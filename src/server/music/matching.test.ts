import { describe, expect, it } from 'vitest';

import { type Clue, findMatch, searchText } from './matching';

const clue = (
  title: string,
  artist: string,
  duration: number | null = null,
): Clue => ({ title, artist, duration });

describe('findMatch', () => {
  it.each([
    ['Heroes - 2017 Remaster', 'Heroes'],
    ['Hung Up (Remastered 2011)', 'Hung Up'],
    ['Get Lucky (feat. Pharrell Williams)', 'Get Lucky'],
    ['Random Access Memories - Single', 'Random Access Memories'],
    ['Déjà Vu', 'Deja vu'],
    ["Don't Stop", 'Don’t Stop'],
    ["(What's the Story)", '(What’s the Story)'],
    ['残酷な天使のテーゼ', '残酷な天使のテーゼ'],
  ])('takes "%s" for "%s"', (title, wanted) => {
    const candidate = clue(title, 'Someone');
    expect(findMatch([candidate], clue(wanted, 'Someone'))).toBe(candidate);
  });

  it.each([
    ['Hung Up (Live)', 'Hung Up'],
    ['Hung Up - SDP Extended Remix', 'Hung Up'],
    ['Hung Up (Karaoke Version)', 'Hung Up'],
    ['Hung Up on You', 'Hung Up'],
  ])('does not take "%s" for "%s"', (title, wanted) => {
    const candidate = clue(title, 'Madonna');
    expect(findMatch([candidate], clue(wanted, 'Madonna'))).toBeUndefined();
  });

  it('does not take "Live Forever" for a live version', () => {
    const candidate = clue('Live Forever (Remastered)', 'Oasis');
    expect(findMatch([candidate], clue('Live Forever', 'Oasis'))).toBe(
      candidate,
    );
  });

  it('accepts more or fewer credited artists, but not another one', () => {
    const wanted = clue('Umbrella', 'Rihanna');
    const both = clue('Umbrella', 'Rihanna & JAY-Z');
    expect(findMatch([both], wanted)).toBe(both);
    expect(findMatch([clue('Umbrella', 'Baseballs')], wanted)).toBeUndefined();
    expect(findMatch([clue('Umbrella', '')], wanted)).toBeUndefined();
  });

  it('accepts guests after "feat." or after a comma', () => {
    const candidate = clue('Fragile', 'Tech N9ne, Kendrick Lamar, ¡MAYDAY!');
    const wanted = clue('Fragile', 'Tech N9ne feat. Kendrick Lamar, ¡Mayday!');
    expect(findMatch([candidate], wanted)).toBe(candidate);
  });

  it('prefers the same title and length over the first result', () => {
    const best = clue('Hung Up', 'Madonna', 337);
    const candidates = [
      clue('Hung Up (Radio Version)', 'Madonna', 203),
      clue('Hung Up', 'Madonna', 205),
      best,
    ];
    expect(findMatch(candidates, clue('Hung Up', 'Madonna', 336))).toBe(best);
  });
});

describe('searchText', () => {
  it('leaves out mentions, except the kind of version', () => {
    expect(searchText(clue('Heroes (2017 Remaster)', 'David Bowie'))).toBe(
      'David Bowie Heroes',
    );
    expect(searchText(clue('Heroes (Live)', 'David Bowie'))).toBe(
      'David Bowie Heroes live',
    );
  });
});
