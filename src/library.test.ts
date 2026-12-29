import { describe, expect, it } from 'vitest';
import type { Release } from './discogs';
import { countBy, decadeOf, dimensions, filterReleases, pickPool, NO_FILTERS } from './library';

const release = (id: number, overrides: Partial<Release> = {}): Release => ({
  id,
  artist: 'Artist',
  title: `Album ${id}`,
  year: 1975,
  format: 'Vinyl',
  cover: '',
  genres: [],
  styles: [],
  label: '',
  formatDescriptions: [],
  ...overrides,
});

describe('decadeOf', () => {
  it('groups years by decade and marks unknown years', () => {
    expect(decadeOf(1979)).toBe('1970s');
    expect(decadeOf(null)).toBe('Inconnue');
  });
});

describe('filterReleases', () => {
  const library = [
    release(1, { genres: ['Jazz'], year: 1959, formatDescriptions: ['LP', 'Album'] }),
    release(2, { genres: ['Jazz', 'Funk'], year: 1975, formatDescriptions: ['7"'] }),
    release(3, { genres: ['Rock'], year: 1975, formatDescriptions: ['LP'] }),
  ];

  it('keeps only releases matching every active filter', () => {
    const result = filterReleases(library, { ...NO_FILTERS, genre: 'Jazz', decade: '1970s' });
    expect(result.map((r) => r.id)).toEqual([2]);
  });

  it('falls back to the format name when no description is available', () => {
    const vinylOnly = [release(4, { format: 'Vinyl', formatDescriptions: [] })];
    expect(filterReleases(vinylOnly, { ...NO_FILTERS, format: 'Vinyl' })).toHaveLength(1);
    expect(dimensions.format(vinylOnly[0])).toEqual(['Vinyl']);
  });
});

describe('countBy', () => {
  it('counts each release once per value, most frequent first', () => {
    const library = [
      release(1, { genres: ['Jazz', 'Jazz'] }),
      release(2, { genres: ['Rock', 'Jazz'] }),
      release(3, { genres: ['Funk'] }),
    ];
    expect(countBy(library, dimensions.genre)).toEqual([
      ['Jazz', 2],
      ['Funk', 1],
      ['Rock', 1],
    ]);
  });
});

describe('pickPool', () => {
  const candidates = [release(1), release(2), release(3)];

  it('prefers releases that have not been listened to yet', () => {
    expect(pickPool(candidates, new Set([1, 2])).map((r) => r.id)).toEqual([3]);
  });

  it('uses every candidate once the whole selection has been listened to', () => {
    expect(pickPool(candidates, new Set([1, 2, 3]))).toEqual(candidates);
  });
});
