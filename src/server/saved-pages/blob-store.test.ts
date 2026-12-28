import {
  BlobNotFoundError,
  BlobPreconditionFailedError,
  get,
  head,
  put,
} from '@vercel/blob';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type ReleasePage, type Service } from '@/shared/api';

import { createBlobStore } from './blob-store';
import { fillPage, type SavedPage, serializeFile } from './store';

vi.mock('@vercel/blob', { spy: true });

const mockGet = vi.mocked(get);
const mockHead = vi.mocked(head);
const mockPut = vi.mocked(put);

const PATHNAME = 'production/song/1.json';

const page = (...services: Service[]): SavedPage => ({
  kind: 'song',
  id: '1',
  title: 'Hung Up',
  artist: 'Madonna',
  cover: null,
  hue: null,
  links: services.map((service) => ({
    service,
    url: `https://${service}/1`,
    exact: true,
  })),
});

const metadata = (etag: string) => ({
  url: '',
  downloadUrl: '',
  pathname: PATHNAME,
  contentType: 'application/json',
  contentDisposition: '',
  cacheControl: '',
  uploadedAt: new Date(0),
  size: 0,
  etag,
});

const content = (saved: SavedPage) => ({
  statusCode: 200 as const,
  stream: new Blob([serializeFile(saved)]).stream(),
  headers: new Headers(),
  blob: metadata('any'),
});

const fill = (...services: Service[]) => {
  const found: ReleasePage = { ...page(...services), saved: false };
  return (current: SavedPage | null) => fillPage(current, found);
};

describe('createBlobStore', () => {
  const store = createBlobStore('production');

  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('read', () => {
    it('has nothing before the page is saved', async () => {
      mockGet.mockResolvedValueOnce(null);
      expect(await store.read('song', '1')).toBeNull();
    });

    it('bypasses the CDN cache', async () => {
      mockGet.mockResolvedValueOnce(content(page('deezer')));
      expect(await store.read('song', '1')).toEqual(page('deezer'));
      expect(mockGet).toHaveBeenCalledExactlyOnceWith(PATHNAME, {
        access: 'private',
        useCache: false,
      });
    });
  });

  describe('update', () => {
    it('creates the blob without overwriting', async () => {
      mockHead.mockRejectedValueOnce(new BlobNotFoundError());
      mockPut.mockResolvedValueOnce(metadata('1'));
      const saved = await store.update('song', '1', fill('deezer'));
      expect(saved).toEqual(page('deezer'));
      expect(mockPut).toHaveBeenCalledExactlyOnceWith(
        PATHNAME,
        serializeFile(page('deezer')),
        expect.objectContaining({ allowOverwrite: false, access: 'private' }),
      );
    });

    it('writes nothing when there is nothing to add', async () => {
      mockHead.mockResolvedValueOnce(metadata('1'));
      mockGet.mockResolvedValueOnce(content(page('apple', 'deezer')));
      const saved = await store.update('song', '1', fill('deezer'));
      expect(saved).toEqual(page('apple', 'deezer'));
      expect(mockPut).not.toHaveBeenCalled();
    });

    it('keeps the links of someone who saved it first', async () => {
      mockHead.mockRejectedValueOnce(new BlobNotFoundError());
      mockPut.mockRejectedValueOnce(new Error('This blob already exists'));
      mockHead.mockResolvedValue(metadata('1'));
      mockGet.mockResolvedValueOnce(content(page('apple')));
      mockPut.mockRejectedValueOnce(new BlobPreconditionFailedError());
      mockGet.mockResolvedValueOnce(content(page('apple')));
      mockPut.mockResolvedValueOnce(metadata('2'));
      const saved = await store.update('song', '1', fill('apple', 'deezer'));
      expect(saved).toEqual(page('apple', 'deezer'));
      expect(mockPut).toHaveBeenLastCalledWith(
        PATHNAME,
        serializeFile(page('apple', 'deezer')),
        expect.objectContaining({ ifMatch: '1', allowOverwrite: true }),
      );
    });

    it('reports a storage failure', async () => {
      mockHead.mockRejectedValue(new BlobNotFoundError());
      mockPut.mockRejectedValueOnce(new Error('Access denied'));
      await expect(store.update('song', '1', fill('deezer'))).rejects.toThrow(
        'Access denied',
      );
    });
  });
});
