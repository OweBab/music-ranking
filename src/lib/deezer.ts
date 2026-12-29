import { createThrottledQueue } from './throttle.ts';

export type DeezerArtist = {
  id: number;
  name: string;
};

export type DeezerTrack = {
  id: number;
  title: string;
  artist: { name: string };
};

type DeezerListResponse<T> = { data?: T[] };

const enqueue = createThrottledQueue(350);
const cache = new Map<string, unknown>();

async function fetchJson<T>(path: string): Promise<T> {
  const cached = cache.get(path);
  if (cached) {
    return cached as T;
  }
  const result = await enqueue(async () => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Deezer request failed (${response.status})`);
    }
    return (await response.json()) as T;
  });
  cache.set(path, result);
  return result;
}

export async function searchArtist(name: string): Promise<DeezerArtist | null> {
  const params = new URLSearchParams({ q: name, limit: '1' });
  const data = await fetchJson<DeezerListResponse<DeezerArtist>>(`/api/deezer/search/artist?${params.toString()}`);
  return data.data?.[0] ?? null;
}

export async function getArtistRelated(artistId: number): Promise<DeezerArtist[]> {
  const data = await fetchJson<DeezerListResponse<DeezerArtist>>(`/api/deezer/artist/${artistId}/related?limit=8`);
  return data.data ?? [];
}

export async function getArtistTopTracks(artistId: number): Promise<DeezerTrack[]> {
  const data = await fetchJson<DeezerListResponse<DeezerTrack>>(`/api/deezer/artist/${artistId}/top?limit=8`);
  return data.data ?? [];
}
