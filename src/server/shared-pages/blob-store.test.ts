import { get, put } from '@vercel/blob';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type ReleasePage } from '@/shared/api';

import { createBlobStore } from './blob-store';
import { createShareId, validShareId } from './share-id';
import { parseFile, type SavedPage, serializeFile } from './store';

vi.mock('@vercel/blob', { spy: true });

const mockGet = vi.mocked(get);
const mockPut = vi.mocked(put);

const page: ReleasePage = {
  kind: 'song',
  id: '1',
  title: 'Hung Up',
  artist: 'Madonna',
  cover: null,
  hue: null,
  links: [{ service: 'deezer', url: 'https://deezer/1', exact: true }],
};
const saved: SavedPage = { page, temporary: ['spotify'] };

const metadata = {
  url: '',
  downloadUrl: '',
  pathname: '',
  contentType: 'application/json',
  contentDisposition: '',
  cacheControl: '',
  uploadedAt: new Date(0),
  size: 0,
  etag: '1',
};

describe('createBlobStore', () => {
  const store = createBlobStore('production');

  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('read', () => {
    it('reads a private blob', async () => {
      mockGet.mockResolvedValueOnce({
        statusCode: 200,
        stream: new Blob([serializeFile(saved)]).stream(),
        headers: new Headers(),
        blob: metadata,
      });
      expect(await store.read('k7Rmq6')).toEqual(saved);
      expect(mockGet).toHaveBeenCalledExactlyOnceWith(
        'production/k7Rmq6.json',
        { access: 'private' },
      );
    });

    it('has nothing at an unknown ID', async () => {
      mockGet.mockResolvedValueOnce(null);
      expect(await store.read('k7Rmq6')).toBeNull();
    });

    it('never looks for what cannot be an ID', async () => {
      expect(await store.read('../k7Rmq6')).toBeNull();
      expect(mockGet).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('writes a private blob, without overwriting', async () => {
      mockPut.mockResolvedValueOnce(metadata);
      await store.create('k7Rmq6', saved);
      expect(mockPut).toHaveBeenCalledExactlyOnceWith(
        'production/k7Rmq6.json',
        serializeFile(saved),
        expect.objectContaining({
          access: 'private',
          allowOverwrite: false,
          addRandomSuffix: false,
        }),
      );
    });
  });
});

describe('parseFile', () => {
  it('reads files from before some links were temporary', () => {
    const text = JSON.stringify({ version: 1, page });
    expect(parseFile(text)).toEqual({ page, temporary: [] });
  });
});

describe('createShareId', () => {
  it('creates different valid IDs', () => {
    const ids = Array.from({ length: 100 }, () => createShareId());
    expect(new Set(ids).size).toBe(100);
    expect(ids.filter((id) => !validShareId(id))).toEqual([]);
  });
});
