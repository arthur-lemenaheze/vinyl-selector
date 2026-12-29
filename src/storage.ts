import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import type { Credentials, Release, ReleaseDetails } from './discogs';

const CREDENTIALS_KEY = 'discogs-credentials';
const CACHE_KEY = 'vinyl-collection-cache';
const LISTENED_KEY = 'vinyl-listened';
const LISTENED_DATES_KEY = 'vinyl-listened-dates';
const DETAILS_KEY = 'vinyl-release-details';

// Bump when the shape of Release changes so that stale caches are re-synced.
const CACHE_VERSION = 2;

export interface CollectionCache {
  version: number;
  username: string;
  syncedAt: string;
  releases: Release[];
}

type CollectionSnapshot = Omit<CollectionCache, 'version'>;

export async function loadCredentials(): Promise<Credentials | null> {
  const raw = await SecureStorage.getItem(CREDENTIALS_KEY);
  return raw ? (JSON.parse(raw) as Credentials) : null;
}

export async function saveCredentials(credentials: Credentials): Promise<void> {
  await SecureStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
}

export function loadCachedCollection(): CollectionCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const cache = raw ? (JSON.parse(raw) as CollectionCache) : null;
    return cache?.version === CACHE_VERSION ? cache : null;
  } catch {
    return null;
  }
}

export function saveCachedCollection(snapshot: CollectionSnapshot): void {
  const cache: CollectionCache = { version: CACHE_VERSION, ...snapshot };
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
}

export function loadListened(): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(LISTENED_KEY) ?? '[]') as number[]);
  } catch {
    return new Set();
  }
}

export function saveListened(ids: ReadonlySet<number>): void {
  localStorage.setItem(LISTENED_KEY, JSON.stringify([...ids]));
}

export function loadListenedDates(): Partial<Record<number, string>> {
  try {
    return JSON.parse(localStorage.getItem(LISTENED_DATES_KEY) ?? '{}') as Partial<Record<number, string>>;
  } catch {
    return {};
  }
}

export function saveListenedDates(dates: Partial<Record<number, string>>): void {
  localStorage.setItem(LISTENED_DATES_KEY, JSON.stringify(dates));
}

function readDetails(): Record<number, ReleaseDetails> {
  try {
    return JSON.parse(localStorage.getItem(DETAILS_KEY) ?? '{}') as Record<number, ReleaseDetails>;
  } catch {
    return {};
  }
}

export function loadCachedDetails(releaseId: number): ReleaseDetails | null {
  return readDetails()[releaseId] ?? null;
}

export function saveCachedDetails(releaseId: number, details: ReleaseDetails): void {
  localStorage.setItem(DETAILS_KEY, JSON.stringify({ ...readDetails(), [releaseId]: details }));
}

export async function clearAll(): Promise<void> {
  await SecureStorage.removeItem(CREDENTIALS_KEY);
  localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(LISTENED_KEY);
  localStorage.removeItem(LISTENED_DATES_KEY);
  localStorage.removeItem(DETAILS_KEY);
}
