import { describe, expect, it, vi } from 'vitest';
import { DiscogsError, fetchCollection, fetchReleaseDetails, toRelease } from './discogs';

const credentials = { username: 'rodneyfool', token: 'secret-token' };

function page(pages: number, releases: unknown[], items = releases.length): Response {
  return new Response(JSON.stringify({ pagination: { page: 1, pages, items }, releases }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

const raw = (id: number) => ({
  id,
  basic_information: {
    id,
    title: `Album ${id}`,
    year: 1975,
    artists: [{ name: 'Miles Davis (2)' }, { name: 'John Coltrane' }],
    formats: [{ name: 'Vinyl' }],
    cover_image: `https://img.example/${id}.jpg`,
  },
});

describe('toRelease', () => {
  it('strips Discogs disambiguation suffixes and joins several artists', () => {
    expect(toRelease(raw(1))).toMatchObject({
      artist: 'Miles Davis, John Coltrane',
      title: 'Album 1',
      year: 1975,
      format: 'Vinyl',
      cover: 'https://img.example/1.jpg',
    });
  });

  it('ignores entries without basic information', () => {
    expect(toRelease({ id: 5 })).toBeNull();
  });
});

describe('fetchReleaseDetails', () => {
  it('keeps named tracks and joins label names with catalogue numbers', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          tracklist: [
            { position: 'A1', title: 'So What', duration: '9:22' },
            { position: '', title: '', duration: '' },
          ],
          labels: [{ name: 'Columbia', catno: 'PC 8163' }, { name: 'Sony' }],
          country: 'US',
          released: '1973',
        }),
      ),
    );

    const details = await fetchReleaseDetails(credentials, 42, { fetchFn });

    expect(String(fetchFn.mock.calls[0][0])).toContain('/releases/42');
    expect(details).toEqual({
      tracklist: [{ position: 'A1', title: 'So What', duration: '9:22' }],
      labels: ['Columbia · PC 8163', 'Sony'],
      country: 'US',
      released: '1973',
    });
  });
});

describe('fetchCollection', () => {
  it('follows every page and sends the token and user agent', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page(2, [raw(1), raw(2)]))
      .mockResolvedValueOnce(page(2, [raw(3)]));

    const releases = await fetchCollection(credentials, { fetchFn });

    expect(releases.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toContain('/users/rodneyfool/collection/folders/0/releases?page=1&per_page=100');
    expect(init?.headers).toMatchObject({
      Authorization: 'Discogs token=secret-token',
      'User-Agent': expect.stringContaining('VinylSelector'),
    });
  });

  it('retries after a rate limit using the Retry-After header', async () => {
    const wait = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(page(1, [raw(1)]));

    const releases = await fetchCollection(credentials, { fetchFn, wait });

    expect(releases.map((r) => r.id)).toEqual([1]);
    expect(wait).toHaveBeenCalledWith(2000, undefined);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('reports progress after each page', async () => {
    const onProgress = vi.fn();
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page(2, [raw(1), raw(2)], 3))
      .mockResolvedValueOnce(page(2, [raw(3)], 3));

    await fetchCollection(credentials, { fetchFn, onProgress });

    expect(onProgress.mock.calls).toEqual([
      [2, 3],
      [3, 3],
    ]);
  });


  it('throws a DiscogsError carrying the HTTP status when the token is rejected', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }));

    const error = await fetchCollection(credentials, { fetchFn }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DiscogsError);
    expect(error).toMatchObject({ status: 401, message: 'Token Discogs invalide.' });
  });
});
