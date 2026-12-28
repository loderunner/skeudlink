import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type Release,
  type ReleasePage,
  type SearchResult,
  type ServiceLink,
} from '@/shared/api';
import {
  ApiError,
  fetchPage,
  fetchPreview,
  fetchSearch,
  sharePage,
} from '@/ui/api';

import { PreviewPage } from './release/preview-page';
import { SharedPage } from './release/shared-page';
import { SearchPage } from './search/search-page';

vi.mock('@/ui/api', { spy: true });

const mockFetchSearch = vi.mocked(fetchSearch);
const mockFetchPreview = vi.mocked(fetchPreview);
const mockFetchPage = vi.mocked(fetchPage);
const mockSharePage = vi.mocked(sharePage);

const song: Release = {
  kind: 'song',
  id: '1',
  title: 'Hung Up',
  artist: 'Madonna',
  cover: null,
};
const page: ReleasePage = {
  ...song,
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
          <Route path="new" element={<PreviewPage />} />
          <Route path=":shareId" element={<SharedPage />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  mockFetchSearch.mockResolvedValue({ ...nothing, songs: [song] });
  mockSharePage.mockResolvedValue({ shareId: 'k7Rmq6', page });
  mockFetchPreview.mockResolvedValue(page);
  mockFetchPage.mockResolvedValue(page);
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

const mockShare = vi.fn<(data: ShareData) => Promise<void>>();

const addShareMenu = () => {
  Object.defineProperty(navigator, 'share', {
    value: mockShare,
    configurable: true,
  });
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
});

describe('PreviewPage', () => {
  const url = `${window.location.origin}/k7Rmq6`;

  const preview = async (link = 'https://open.spotify.com/track/1') => {
    mockFetchSearch.mockResolvedValue({ ...nothing, match: song, source });
    show(`/?q=${encodeURIComponent(link)}`);
    return screen.findByRole('button', { name: 'Share' });
  };

  it('creates a page only when it is shared, then becomes it', async () => {
    addShareMenu();
    mockShare.mockResolvedValue(undefined);
    const user = userEvent.setup();
    const button = await preview();
    expect(mockSharePage).not.toHaveBeenCalled();

    await user.click(button);
    expect(mockSharePage).toHaveBeenCalledExactlyOnceWith({
      kind: 'song',
      id: '1',
      source: source.url,
    });
    expect(mockShare).toHaveBeenCalledExactlyOnceWith({ url });

    // Sharing the new page again doesn't create another one.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(mockShare).toHaveBeenCalledTimes(2);
    expect(mockSharePage).toHaveBeenCalledOnce();
    expect(mockFetchPage).not.toHaveBeenCalled();
  });

  it('copies the address without a share menu', async () => {
    const user = userEvent.setup();
    await user.click(await preview());
    expect(await screen.findByText('Link copied')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(url);
  });

  it('asks for another tap when the browser blocks the menu', async () => {
    addShareMenu();
    mockShare.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    mockShare.mockResolvedValue(undefined);
    const user = userEvent.setup();
    await user.click(await preview());
    await user.click(await screen.findByText('Tap again to share'));
    expect(await screen.findByText('Share')).toBeVisible();
    expect(mockSharePage).toHaveBeenCalledOnce();
  });

  it('shares nothing when the page cannot be created', async () => {
    addShareMenu();
    mockSharePage.mockRejectedValue(new ApiError(500));
    const user = userEvent.setup();
    await user.click(await preview());
    expect(await screen.findByText('That didn’t work')).toBeVisible();
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('goes back to the search when there is nothing to preview', () => {
    show('/new');
    expect(screen.getByRole('textbox')).toBeVisible();
  });
});

describe('SharedPage', () => {
  it('links to every service, and says which ones search', async () => {
    show('/k7Rmq6');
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
    mockFetchPage.mockRejectedValue(new ApiError(404));
    show('/k7Rmq6');
    expect(await screen.findByText('Nothing here.')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says nothing when the share menu is closed', async () => {
    addShareMenu();
    mockShare.mockRejectedValue(new DOMException('', 'AbortError'));
    const user = userEvent.setup();
    show('/k7Rmq6');
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(mockShare).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Share' })).toBeVisible();
  });
});
