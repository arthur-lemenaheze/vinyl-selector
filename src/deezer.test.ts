import { describe, expect, it, vi } from 'vitest';
import { deezerSearchUrl, fetchDeezerAlbumUrl } from './deezer';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('fetchDeezerAlbumUrl', () => {
  it('returns the album page of the first match and searches artist and album exactly', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      json({ data: [{ title: 'Kind of Blue', link: 'https://www.deezer.com/album/302127', artist: { name: 'Miles Davis' } }] }),
    );

    const url = await fetchDeezerAlbumUrl('Miles "Davis"', 'Kind of Blue', { fetchFn });

    expect(url).toBe('https://www.deezer.com/album/302127');
    const requested = decodeURIComponent(String(fetchFn.mock.calls[0][0]));
    expect(requested).toContain('artist:"Miles  Davis"');
    expect(requested).toContain('album:"Kind of Blue"');
  });

  it('falls back to a free-text search when the field search finds nothing', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ data: [] }))
      .mockResolvedValueOnce(
        json({
          data: [
            { title: 'Fine Line', link: 'https://www.deezer.com/album/1', artist: { name: 'Harry Styles' } },
            { title: 'The Line', link: 'https://www.deezer.com/album/458125405', artist: { name: 'Kalandra' } },
          ],
        }),
      );

    expect(await fetchDeezerAlbumUrl('Kalandra', 'The Line', { fetchFn })).toBe('https://www.deezer.com/album/458125405');
    expect(decodeURIComponent(String(fetchFn.mock.calls[1][0]))).toContain('q=Kalandra The Line');
  });

  it('ignores albums with the same title but another artist', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () =>
      json({ data: [{ title: 'The Line', link: 'https://www.deezer.com/album/9', artist: { name: 'Someone Else' } }] }),
    );

    expect(await fetchDeezerAlbumUrl('Kalandra', 'The Line', { fetchFn })).toBeNull();
  });

  it('returns null when Deezer finds no album', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => json({ data: [] }));

    expect(await fetchDeezerAlbumUrl('Nobody', 'Nothing', { fetchFn })).toBeNull();
  });

  it('throws on an HTTP error so the caller can keep the search link', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json({}, 500));

    await expect(fetchDeezerAlbumUrl('A', 'B', { fetchFn })).rejects.toThrow('500');
  });
});

describe('deezerSearchUrl', () => {
  it('encodes artist and title for the fallback search page', () => {
    expect(deezerSearchUrl('AC/DC', 'Back in Black')).toBe('https://www.deezer.com/search/AC%2FDC%20Back%20in%20Black');
  });
});
