import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type Candidate,
  type Preview,
  type PreviewLink,
  type Release,
  type ReleasePage,
  type SearchResult,
  type ServiceLink,
} from '@/shared/api';
import {
  ApiError,
  fetchCandidates,
  fetchLink,
  fetchPage,
  fetchPreview,
  fetchSearch,
  createPage,
  updatePage,
} from '@/ui/api';

import { NewPage } from './release/new-page';
import { SharedPage } from './release/shared-page';
import { SearchPage } from './search/search-page';

vi.mock('@/ui/api', { spy: true });

const mockFetchSearch = vi.mocked(fetchSearch);
const mockFetchPreview = vi.mocked(fetchPreview);
const mockFetchCandidates = vi.mocked(fetchCandidates);
const mockFetchLink = vi.mocked(fetchLink);
const mockFetchPage = vi.mocked(fetchPage);
const mockCreatePage = vi.mocked(createPage);
const mockUpdatePage = vi.mocked(updatePage);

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

const live: Candidate = {
  url: 'https://youtube/live',
  title: 'Hung Up (Live)',
  artist: 'Madonna',
  cover: null,
  duration: 300,
};
const found: PreviewLink = {
  service: 'spotify',
  url: null,
  searchURL: 'https://spotify/search',
  missing: false,
  candidates: null,
};
const draft: Preview = {
  ...song,
  hue: 320,
  links: [
    found,
    { ...found, service: 'apple', url: 'https://apple/1' },
    {
      ...found,
      service: 'youtube',
      url: 'https://youtube/1',
      candidates: [
        { ...live, url: 'https://youtube/1', title: 'Hung Up', duration: null },
        live,
      ],
    },
    { ...found, service: 'deezer', missing: true, candidates: [] },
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
  pasted: null,
  songs: [],
  albums: [],
};

const show = (path: string) =>
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route index element={<SearchPage />} />
          <Route path="new" element={<NewPage />} />
          <Route path=":shareId" element={<SharedPage />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  mockFetchSearch.mockResolvedValue({ ...nothing, songs: [song] });
  mockCreatePage.mockResolvedValue({ shareId: 'k7Rmq6', page, editKey: 'key' });
  mockUpdatePage.mockResolvedValue(page);
  mockFetchPreview.mockResolvedValue(draft);
  mockFetchPage.mockResolvedValue(page);
});

describe('SearchPage', () => {
  it('goes from a title to the page of a result', async () => {
    const user = userEvent.setup();
    show('/');
    await user.type(screen.getByRole('textbox'), 'hung up{Enter}');
    await user.click(await screen.findByRole('link', { name: /Hung Up/ }));
    expect(await screen.findByRole('heading')).toHaveTextContent('Hung Up');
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

  it('offers a pasted link that Deezer does not have', async () => {
    const pasted = { ...song, id: null, title: 'my cat' };
    const result = { ...nothing, songs: [song], pasted, source };
    mockFetchSearch.mockResolvedValue(result);
    const user = userEvent.setup();
    show('/?q=x');
    await user.click(await screen.findByRole('link', { name: /my cat/ }));
    expect(mockFetchPreview).toHaveBeenCalledExactlyOnceWith({
      kind: 'song',
      id: null,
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

describe('NewPage', () => {
  const url = `${window.location.origin}/k7Rmq6`;

  const preview = async () => {
    mockFetchSearch.mockResolvedValue({ ...nothing, match: song, source });
    show('/?q=https%3A%2F%2Fopen.spotify.com%2Ftrack%2F1');
    await screen.findByRole('switch', { name: 'Include Spotify' });
    return screen.getByRole('button', { name: 'Share' });
  };

  const created = () => mockCreatePage.mock.lastCall?.[0].links;
  const saved = () => mockUpdatePage.mock.lastCall?.[1].links;

  const openPicker = async (service: string) => {
    const user = userEvent.setup();
    await preview();
    const name = `Other results on ${service}`;
    await user.click(screen.getByRole('button', { name }));
    return { user, dialog: within(await screen.findByRole('dialog')) };
  };

  it('starts with every service, except where it is missing', async () => {
    await preview();
    expect(screen.getByText('Not found')).toBeVisible();
    expect(created()).toEqual([
      { service: 'spotify', url: source.url },
      { service: 'apple', url: 'https://apple/1' },
      { service: 'youtube', url: 'https://youtube/1' },
    ]);
  });

  it('saves which services to link to, and keeps at least one', async () => {
    const user = userEvent.setup();
    await preview();
    const find = (name: string) =>
      screen.getByRole('switch', { name: `Include ${name}` });
    await user.click(find('Spotify'));
    await user.click(find('Apple Music'));
    expect(find('YouTube')).toBeDisabled();
    await user.click(find('Deezer'));
    await user.click(find('YouTube'));
    expect(find('Deezer')).toBeDisabled();
    await waitFor(() => {
      expect(saved()).toEqual([{ service: 'deezer', url: null }]);
    });
    expect(mockUpdatePage).toHaveBeenLastCalledWith(
      'k7Rmq6',
      expect.objectContaining({ editKey: 'key' }),
    );
    expect(mockCreatePage).toHaveBeenCalledOnce();
  });

  it('links to another version that was found', async () => {
    const { user, dialog } = await openPicker('YouTube');
    expect(dialog.getByText('Madonna · 5:00')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: /Live/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('link', { name: 'YouTube' })).toHaveAttribute(
      'href',
      live.url,
    );
    expect(mockFetchCandidates).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(saved()).toContainEqual({ service: 'youtube', url: live.url });
    });
  });

  it('searches a service that was not searched yet', async () => {
    mockFetchCandidates.mockResolvedValue([live]);
    const { dialog } = await openPicker('Apple Music');
    expect(await dialog.findByText('Hung Up (Live)')).toBeVisible();
    expect(mockFetchCandidates).toHaveBeenCalledExactlyOnceWith({
      service: 'apple',
      kind: 'song',
      title: 'Hung Up',
      artist: 'Madonna',
    });
  });

  it('says that it is searching, then that there is nothing', async () => {
    let answer: (candidates: Candidate[]) => void = () => undefined;
    mockFetchCandidates.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { dialog } = await openPicker('Apple Music');
    expect(dialog.getByText('Searching Apple Music…')).toBeVisible();
    expect(dialog.queryByText('No results to show.')).toBeNull();

    answer([]);
    expect(await dialog.findByText('No results to show.')).toBeVisible();
    expect(dialog.queryByText('Searching Apple Music…')).toBeNull();
    expect(
      dialog.getByRole('link', { name: 'Search on Apple Music' }),
    ).toHaveAttribute('href', found.searchURL);
  });

  it('takes a pasted link, but only to the same service', async () => {
    const { user, dialog } = await openPicker('Deezer');
    mockFetchLink.mockResolvedValueOnce({ ...live, service: 'youtube' });
    await user.click(dialog.getByRole('textbox'));
    await user.paste('https://youtube/live');
    expect(
      await dialog.findByText('That’s not music on Deezer.'),
    ).toBeVisible();

    const url = 'https://deezer/2';
    mockFetchLink.mockResolvedValueOnce({ ...live, service: 'deezer', url });
    await user.clear(dialog.getByRole('textbox'));
    await user.paste(url);
    expect(await screen.findByRole('link', { name: 'Deezer' })).toHaveAttribute(
      'href',
      url,
    );
    expect(
      screen.getByRole('switch', { name: 'Include Deezer' }),
    ).toBeChecked();
  });

  it('creates one page at once, then shares its address', async () => {
    addShareMenu();
    mockShare.mockResolvedValue(undefined);
    const user = userEvent.setup();
    const button = await preview();
    expect(mockCreatePage).toHaveBeenCalledExactlyOnceWith({
      kind: 'song',
      id: '1',
      source: source.url,
      links: expect.any(Array),
    });
    await user.click(button);
    expect(mockShare).toHaveBeenCalledExactlyOnceWith({ url });
    expect(mockCreatePage).toHaveBeenCalledOnce();
    expect(mockFetchPage).not.toHaveBeenCalled();
  });

  it('saves one change at a time, and only the last of those waiting', async () => {
    let answer: (saved: ReleasePage) => void = () => undefined;
    mockUpdatePage.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const user = userEvent.setup();
    await preview();
    const toggle = async () =>
      user.click(screen.getByRole('switch', { name: 'Include Spotify' }));
    await toggle();
    await toggle();
    await toggle();
    expect(mockUpdatePage).toHaveBeenCalledOnce();
    answer(page);
    await waitFor(() => {
      expect(mockUpdatePage).toHaveBeenCalledTimes(2);
    });
    expect(saved()).not.toContainEqual(
      expect.objectContaining({ service: 'spotify' }),
    );
  });

  it('says when a change is not saved, and tries again', async () => {
    mockUpdatePage.mockRejectedValueOnce(new ApiError(500));
    const user = userEvent.setup();
    await preview();
    await user.click(screen.getByRole('switch', { name: 'Include Spotify' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(mockUpdatePage).toHaveBeenCalledTimes(2);
  });

  it('becomes the page that everyone sees once it is final', async () => {
    mockUpdatePage.mockRejectedValueOnce(new ApiError(403));
    const user = userEvent.setup();
    await preview();
    await user.click(screen.getByRole('switch', { name: 'Include Spotify' }));
    await waitFor(() => {
      expect(screen.queryByRole('switch')).toBeNull();
    });
    expect(
      screen.getByRole('link', { name: 'Search on Spotify' }),
    ).toBeVisible();
  });

  it('copies the address without a share menu', async () => {
    const user = userEvent.setup();
    await user.click(await preview());
    expect(await screen.findByText('Link copied')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(url);
  });

  it('tries again when the page cannot be created', async () => {
    mockCreatePage.mockRejectedValueOnce(new ApiError(500));
    mockFetchSearch.mockResolvedValue({ ...nothing, match: song, source });
    const user = userEvent.setup();
    show('/?q=x');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('switch', { name: 'Include Spotify' }),
    ).toBeChecked();
  });

  it('goes back to the search when there is nothing to preview', () => {
    show('/new');
    expect(screen.getByRole('textbox')).toBeVisible();
  });
});

describe('SharedPage', () => {
  it('cannot be changed by its visitors', async () => {
    show('/k7Rmq6');
    expect(await screen.findByRole('link', { name: 'YouTube' })).toBeVisible();
    expect(screen.queryByRole('switch')).toBeNull();
  });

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
