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
}

interface RawRelease {
  id: number;
  basic_information?: {
    id?: number;
    title?: string;
    year?: number;
    artists?: { name: string }[];
    formats?: { name: string }[];
    cover_image?: string;
    thumb?: string;
  };
}

interface RawCollectionPage {
  pagination?: { page: number; pages: number };
  releases?: RawRelease[];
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

export async function fetchCollection(
  credentials: Credentials,
  fetchFn: typeof fetch = fetch,
): Promise<Release[]> {
  const releases: Release[] = [];
  const user = encodeURIComponent(credentials.username);
  let page = 1;
  let pages = 1;

  do {
    const url = `${API_URL}/users/${user}/collection/folders/0/releases?page=${page}&per_page=${PER_PAGE}`;
    const response = await fetchFn(url, {
      headers: {
        Authorization: `Discogs token=${credentials.token}`,
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!response.ok) throw errorFor(response.status);

    const data = (await response.json()) as RawCollectionPage;
    pages = data.pagination?.pages ?? 1;
    for (const raw of data.releases ?? []) {
      const release = toRelease(raw);
      if (release) releases.push(release);
    }
    page++;
  } while (page <= pages);

  return releases;
}
