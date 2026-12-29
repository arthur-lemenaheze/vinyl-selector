const API_URL = 'https://api.deezer.com';

interface DeezerAlbum {
  title?: string;
  link?: string;
  artist?: { name?: string };
}

interface DeezerSearchResponse {
  data?: DeezerAlbum[];
}

export function deezerSearchUrl(artist: string, title: string): string {
  return `https://www.deezer.com/search/${encodeURIComponent(`${artist} ${title}`)}`;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Deezer names can differ slightly from Discogs ("Miles Davis Quintet", "(Remastered)"), so we accept inclusion.
function sameText(a: string | undefined, b: string): boolean {
  const left = normalize(a ?? '');
  const right = normalize(b);
  return left !== '' && right !== '' && (left === right || left.includes(right) || right.includes(left));
}

async function searchAlbums(
  query: string,
  fetchFn: typeof fetch,
  signal: AbortSignal | undefined,
): Promise<DeezerAlbum[]> {
  const response = await fetchFn(`${API_URL}/search/album?q=${encodeURIComponent(query)}&limit=10`, { signal });
  if (!response.ok) throw new Error(`Deezer a répondu ${response.status}.`);
  const body = (await response.json()) as DeezerSearchResponse;
  return body.data ?? [];
}

// Renvoie la page de l'album sur Deezer, ou null si rien ne correspond.
export async function fetchDeezerAlbumUrl(
  artist: string,
  title: string,
  options: { fetchFn?: typeof fetch; signal?: AbortSignal } = {},
): Promise<string | null> {
  const { fetchFn = fetch, signal } = options;
  const clean = (value: string): string => value.replace(/"/g, ' ').trim();
  const matches = (album: DeezerAlbum): boolean =>
    Boolean(album.link) && sameText(album.artist?.name, artist) && sameText(album.title, title);

  const exact = await searchAlbums(`artist:"${clean(artist)}" album:"${clean(title)}"`, fetchFn, signal);
  const found = exact.find(matches);
  if (found?.link) return found.link;

  // La recherche par champs ne trouve pas toujours un album existant : on tente une recherche libre.
  const loose = await searchAlbums(`${clean(artist)} ${clean(title)}`, fetchFn, signal);
  return loose.find(matches)?.link ?? null;
}

