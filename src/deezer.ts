const API_URL = 'https://api.deezer.com';

interface DeezerSearchResponse {
  data?: { title?: string; link?: string }[];
}

export function deezerSearchUrl(artist: string, title: string): string {
  return `https://www.deezer.com/search/${encodeURIComponent(`${artist} ${title}`)}`;
}

// Renvoie la page de l'album sur Deezer, ou null si rien ne correspond.
export async function fetchDeezerAlbumUrl(
  artist: string,
  title: string,
  options: { fetchFn?: typeof fetch; signal?: AbortSignal } = {},
): Promise<string | null> {
  const { fetchFn = fetch, signal } = options;
  const clean = (value: string): string => value.replace(/"/g, ' ').trim();
  const query = `artist:"${clean(artist)}" album:"${clean(title)}"`;
  const response = await fetchFn(`${API_URL}/search/album?q=${encodeURIComponent(query)}&limit=5`, { signal });
  if (!response.ok) throw new Error(`Deezer a répondu ${response.status}.`);
  const body = (await response.json()) as DeezerSearchResponse;
  return body.data?.find((album) => album.link)?.link ?? null;
}
