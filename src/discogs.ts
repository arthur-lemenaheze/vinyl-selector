const API_URL = 'https://api.discogs.com';
const USER_AGENT = 'VinylSelector/1.0 +https://github.com/arthur-lemenaheze/vinyl-selector';
const PER_PAGE = 100;

export interface Credentials {
  username: string;
  token: string;
}

export interface Release {
  id: number;
  artist: string;
  title: string;
  year: number | null;
  format: string;
  cover: string;
  genres: string[];
  styles: string[];
  label: string;
  formatDescriptions: string[];
}

export interface ReleaseDetails {
  tracklist: { position: string; title: string; duration: string }[];
  labels: string[];
  country: string;
  released: string;
}

interface RawRelease {
  id: number;
  basic_information?: {
    id?: number;
    title?: string;
    year?: number;
    artists?: { name: string }[];
    formats?: { name: string; descriptions?: string[] }[];
    genres?: string[];
    styles?: string[];
    labels?: { name: string; catno?: string }[];
    cover_image?: string;
    thumb?: string;
  };
}

interface RawReleaseDetails {
  tracklist?: { position?: string; title?: string; duration?: string }[];
  labels?: { name: string; catno?: string }[];
  country?: string;
  released?: string;
}


interface RawCollectionPage {
  pagination?: { page: number; pages: number; items?: number };
  releases?: RawRelease[];
}

export interface FetchOptions {
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const MAX_RETRIES = 3;
const DEFAULT_RETRY_DELAY_MS = 60_000;

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Synchronisation annulée.', 'AbortError'));
      },
      { once: true },
    );
  });
}

export class DiscogsError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'DiscogsError';
  }
}

export function toRelease(raw: RawRelease): Release | null {
  const info = raw.basic_information;
  if (!info) return null;
  return {
    id: info.id ?? raw.id,
    artist: (info.artists ?? []).map((a) => a.name.replace(/\s\(\d+\)$/, '')).join(', ') || 'Artiste inconnu',
    title: info.title ?? 'Titre inconnu',
    year: info.year || null,
    format: info.formats?.[0]?.name ?? '',
    cover: info.cover_image || info.thumb || '',
    genres: info.genres ?? [],
    styles: info.styles ?? [],
    label: info.labels?.[0]?.name ?? '',
    formatDescriptions: (info.formats ?? []).flatMap((f) => f.descriptions ?? []),
  };
}

function headersFor(credentials: Credentials): HeadersInit {
  return {
    Authorization: `Discogs token=${credentials.token}`,
    'User-Agent': USER_AGENT,
    Accept: 'application/json',
  };
}

function errorFor(status: number): DiscogsError {
  const messages: Record<number, string> = {
    401: 'Token Discogs invalide.',
    403: 'Accès refusé à cette collection.',
    404: 'Utilisateur Discogs introuvable.',
    429: 'Trop de requêtes envoyées à Discogs. Réessaie dans une minute.',
  };
  return new DiscogsError(messages[status] ?? `Erreur Discogs (HTTP ${status}).`, status);
}

async function requestWithRetry(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch,
  wait: NonNullable<FetchOptions['wait']>,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetchFn(url, init);
    if (response.status !== 429 || attempt >= MAX_RETRIES) return response;
    const retryAfter = Number(response.headers.get('Retry-After'));
    await wait(retryAfter > 0 ? retryAfter * 1000 : DEFAULT_RETRY_DELAY_MS, init.signal ?? undefined);
  }
}

export async function fetchCollection(credentials: Credentials, options: FetchOptions = {}): Promise<Release[]> {
  const { fetchFn = fetch, signal, onProgress, wait = delay } = options;
  const releases: Release[] = [];
  const user = encodeURIComponent(credentials.username);
  let page = 1;
  let pages = 1;

  do {
    const url = `${API_URL}/users/${user}/collection/folders/0/releases?page=${page}&per_page=${PER_PAGE}`;
    const response = await requestWithRetry(
      url,
      { headers: headersFor(credentials), signal },
      fetchFn,
      wait,
    );
    if (!response.ok) throw errorFor(response.status);

    const data = (await response.json()) as RawCollectionPage;
    pages = data.pagination?.pages ?? 1;
    for (const raw of data.releases ?? []) {
      const release = toRelease(raw);
      if (release) releases.push(release);
    }
    onProgress?.(releases.length, data.pagination?.items ?? releases.length);
    page++;
  } while (page <= pages);

  return releases;
}

export async function fetchReleaseDetails(
  credentials: Credentials,
  releaseId: number,
  options: Pick<FetchOptions, 'fetchFn' | 'signal'> = {},
): Promise<ReleaseDetails> {
  const { fetchFn = fetch, signal } = options;
  const response = await requestWithRetry(
    `${API_URL}/releases/${releaseId}`,
    { headers: headersFor(credentials), signal },
    fetchFn,
    delay,
  );
  if (!response.ok) throw errorFor(response.status);

  const data = (await response.json()) as RawReleaseDetails;
  return {
    tracklist: (data.tracklist ?? [])
      .filter((track) => track.title)
      .map((track) => ({ position: track.position ?? '', title: track.title ?? '', duration: track.duration ?? '' })),
    labels: (data.labels ?? []).map((label) => (label.catno ? `${label.name} · ${label.catno}` : label.name)),
    country: data.country ?? '',
    released: data.released ?? '',
  };
}

