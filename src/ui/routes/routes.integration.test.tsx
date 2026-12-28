import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type Release,
  type ReleasePage as Page,
  type SearchResult,
  type ServiceLink,
} from '@/shared/api';
import { ApiError, fetchRelease, fetchSearch, saveRelease } from '@/ui/api';

import { ReleasePage } from './release/release-page';
import { SearchPage } from './search/search-page';

vi.mock('@/ui/api', { spy: true });

const mockFetchSearch = vi.mocked(fetchSearch);
const mockFetchRelease = vi.mocked(fetchRelease);
const mockSaveRelease = vi.mocked(saveRelease);

const song: Release = {
  kind: 'song',
  id: '1',
  title: 'Hung Up',
  artist: 'Madonna',
  cover: null,
};
const page: Page = {
  ...song,
  saved: false,
  hue: 320,
  links: [
    { service: 'spotify', url: 'https://spotify/search', exact: false },
    { service: 'apple', url: 'https://apple/1', exact: true },
    { service: 'youtube', url: 'https://youtube/1', exact: true },
    { service: 'deezer', url: 'https://deezer/1', exact: true },
  ],
};

const source: ServiceLink = {
  service: 'spotify',
  url: 'https://spotify/1',
  exact: true,
};
const nothing: SearchResult = {
  match: null,
  source: null,
  songs: [],
  albums: [],
};

const show = (path: string) =>
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route index element={<SearchPage />} />
          <Route path="song/:id" element={<ReleasePage kind="song" />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  mockFetchSearch.mockResolvedValue({ ...nothing, songs: [song] });
  mockSaveRelease.mockResolvedValue({ ...page, saved: true });
  mockFetchRelease.mockResolvedValue(page);
});

describe('SearchPage', () => {
  it('goes from a title to the page of a result', async () => {
    const user = userEvent.setup();
    show('/');
    await user.type(screen.getByRole('textbox'), 'hung up{Enter}');
    await user.click(await screen.findByRole('link', { name: /Hung Up/ }));
    expect(screen.getByRole('heading')).toHaveTextContent('Hung Up');
    expect(mockFetchSearch).toHaveBeenCalledExactlyOnceWith('hung up');
  });

  it('opens the page of a pasted link at once', async () => {
    mockFetchSearch.mockResolvedValue({ ...nothing, match: song, source });
    const user = userEvent.setup();
    show('/');
    await user.click(screen.getByRole('textbox'));
    await user.paste('https://youtu.be/dQw4w9WgXcQ');
    expect(await screen.findByRole('heading')).toHaveTextContent('Hung Up');
    expect(
      await screen.findByRole('link', { name: 'Spotify' }),
    ).toHaveAttribute('href', source.url);
    expect(mockSaveRelease).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(mockSaveRelease).toHaveBeenCalledExactlyOnceWith({
      kind: 'song',
      id: '1',
      source: source.url,
    });
  });

  it('says when nothing is found', async () => {
    mockFetchSearch.mockResolvedValue(nothing);
    show('/?q=zzz');
    expect(await screen.findByText('Nothing found.')).toBeVisible();
  });

  it('tries again after a failure', async () => {
    mockFetchSearch.mockRejectedValueOnce(new ApiError(502));
    const user = userEvent.setup();
    show('/?q=hung');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Hung Up')).toBeVisible();
  });
});

describe('ReleasePage', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share');
  });

  it('links to every service, and says which ones search', async () => {
    show('/song/1');
    expect(
      await screen.findByRole('link', { name: 'Search on Spotify' }),
    ).toHaveAttribute('href', 'https://spotify/search');
    expect(screen.getByRole('link', { name: 'Apple Music' })).toHaveAttribute(
      'href',
      'https://apple/1',
    );
    expect(document.documentElement.style.getPropertyValue('--hue')).toBe(
      '320',
    );
  });

  it('has nothing to retry when it does not exist', async () => {
    mockFetchRelease.mockRejectedValue(new ApiError(404));
    show('/song/1');
    expect(await screen.findByText('Nothing here.')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shares even if saving fails', async () => {
    mockSaveRelease.mockRejectedValue(new ApiError(500));
    const user = userEvent.setup();
    show('/song/1');
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(await screen.findByText('Link copied')).toBeVisible();
  });

  it('copies the address without a share menu', async () => {
    const user = userEvent.setup();
    show('/song/1');
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(await screen.findByText('Link copied')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(
      new URL(window.location.pathname, window.location.origin).href,
    );
  });

  it('opens the share menu, and says nothing when it is closed', async () => {
    const mockShare = vi.fn<(data: ShareData) => Promise<void>>();
    mockShare.mockRejectedValue(new DOMException('', 'AbortError'));
    Object.defineProperty(navigator, 'share', {
      value: mockShare,
      configurable: true,
    });
    const user = userEvent.setup();
    show('/song/1');
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(mockShare).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Share' })).toBeVisible();
  });
});
