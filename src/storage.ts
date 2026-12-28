import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import type { Credentials, Release } from './discogs';

const CREDENTIALS_KEY = 'discogs-credentials';
const CACHE_KEY = 'vinyl-collection-cache';

export interface CollectionCache {
  username: string;
  syncedAt: string;
  releases: Release[];
}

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
    return raw ? (JSON.parse(raw) as CollectionCache) : null;
  } catch {
    return null;
  }
}

export function saveCachedCollection(cache: CollectionCache): void {
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
}

export async function clearAll(): Promise<void> {
  await SecureStorage.removeItem(CREDENTIALS_KEY);
  localStorage.removeItem(CACHE_KEY);
}
