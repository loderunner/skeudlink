import { get, put } from '@vercel/blob';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type ReleasePage } from '@/shared/api';

import { createBlobStore } from './blob-store';
import { createShareId, validShareId } from './share-id';
import { serializeFile, type StoredPage } from './store';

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

const stored: StoredPage = {
  page,
  edit: { keyHash: 'abc', until: '2027-01-01T00:00:00.000Z' },
};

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
        stream: new Blob([serializeFile(stored)]).stream(),
        headers: new Headers(),
        blob: metadata,
      });
      expect(await store.read('k7Rmq6')).toEqual(stored);
      expect(mockGet).toHaveBeenCalledExactlyOnceWith(
        'production/k7Rmq6.json',
        { access: 'private', useCache: false },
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
      await store.create('k7Rmq6', stored);
      expect(mockPut).toHaveBeenCalledExactlyOnceWith(
        'production/k7Rmq6.json',
        serializeFile(stored),
        expect.objectContaining({
          access: 'private',
          allowOverwrite: false,
          addRandomSuffix: false,
        }),
      );
    });
  });
});

describe('createBlobStore().update', () => {
  it('overwrites the blob', async () => {
    vi.resetAllMocks();
    mockPut.mockResolvedValueOnce(metadata);
    await createBlobStore('production').update('k7Rmq6', stored);
    expect(mockPut).toHaveBeenCalledExactlyOnceWith(
      'production/k7Rmq6.json',
      serializeFile(stored),
      expect.objectContaining({ access: 'private', allowOverwrite: true }),
    );
  });
});

describe('createShareId', () => {
  it('creates different valid IDs', () => {
    const ids = Array.from({ length: 100 }, () => createShareId());
    expect(new Set(ids).size).toBe(100);
    expect(ids.filter((id) => !validShareId(id))).toEqual([]);
  });
});
