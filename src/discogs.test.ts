import { describe, expect, it, vi } from 'vitest';
import { DiscogsError, fetchCollection, toRelease } from './discogs';

const credentials = { username: 'rodneyfool', token: 'secret-token' };

function page(pages: number, releases: unknown[]): Response {
  return new Response(JSON.stringify({ pagination: { page: 1, pages }, releases }), {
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

describe('fetchCollection', () => {
  it('follows every page and sends the token and user agent', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page(2, [raw(1), raw(2)]))
      .mockResolvedValueOnce(page(2, [raw(3)]));

    const releases = await fetchCollection(credentials, fetchFn);

    expect(releases.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toContain('/users/rodneyfool/collection/folders/0/releases?page=1&per_page=100');
    expect(init?.headers).toMatchObject({
      Authorization: 'Discogs token=secret-token',
      'User-Agent': expect.stringContaining('VinylSelector'),
    });
  });

  it('throws a DiscogsError carrying the HTTP status when the token is rejected', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }));

    const error = await fetchCollection(credentials, fetchFn).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DiscogsError);
    expect(error).toMatchObject({ status: 401, message: 'Token Discogs invalide.' });
  });
});
