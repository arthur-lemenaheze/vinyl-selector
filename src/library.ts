import type { Release } from './discogs';

export interface Filters {
  genre: string;
  style: string;
  decade: string;
  format: string;
}

export const NO_FILTERS: Filters = { genre: '', style: '', decade: '', format: '' };

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

export function compareText(a: string, b: string): number {
  return collator.compare(a, b);
}

export function decadeOf(year: number | null): string {
  return year ? `${Math.floor(year / 10) * 10}s` : 'Inconnue';
}

export function formatsOf(release: Release): string[] {
  if (release.formatDescriptions.length > 0) return release.formatDescriptions;
  return release.format ? [release.format] : [];
}

export const dimensions = {
  genre: (release: Release) => release.genres,
  style: (release: Release) => release.styles,
  decade: (release: Release) => [decadeOf(release.year)],
  format: formatsOf,
  label: (release: Release) => (release.label ? [release.label] : []),
} satisfies Record<string, (release: Release) => string[]>;

export function hasActiveFilters(filters: Filters): boolean {
  return Object.values(filters).some(Boolean);
}

export function matchesFilters(release: Release, filters: Filters): boolean {
  return (Object.keys(filters) as (keyof Filters)[]).every(
    (key) => !filters[key] || dimensions[key](release).includes(filters[key]),
  );
}

export function filterReleases(releases: Release[], filters: Filters): Release[] {
  return releases.filter((release) => matchesFilters(release, filters));
}

export function distinctValues(releases: Release[], dimension: (release: Release) => string[]): string[] {
  return [...new Set(releases.flatMap(dimension))].sort(compareText);
}

export function countBy(releases: Release[], dimension: (release: Release) => string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const release of releases) {
    for (const value of new Set(dimension(release))) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]));
}

export function pickPool(candidates: Release[], listened: ReadonlySet<number>): Release[] {
  const unheard = candidates.filter((release) => !listened.has(release.id));
  return unheard.length > 0 ? unheard : candidates;
}
