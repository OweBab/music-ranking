import type { Song } from '../types/song.ts';
import { createThrottledQueue } from './throttle.ts';

type ITunesResult = {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName: string;
  primaryGenreName: string;
  releaseDate?: string;
  artworkUrl100?: string;
  previewUrl?: string;
};

type ITunesResponse = {
  results: ITunesResult[];
};

const cache = new Map<string, Song[]>();
const enqueueItunes = createThrottledQueue(3200);

function toSong(result: ITunesResult): Song | null {
  if (
    typeof result.trackId !== 'number' ||
    typeof result.trackName !== 'string' ||
    typeof result.artistName !== 'string' ||
    typeof result.collectionName !== 'string'
  ) {
    return null;
  }

  const year = result.releaseDate ? result.releaseDate.slice(0, 4) : '';
  const artworkUrl = (result.artworkUrl100 ?? '').replace('100x100', '600x600');

  return {
    id: result.trackId,
    title: result.trackName,
    artist: result.artistName,
    album: result.collectionName,
    genre: result.primaryGenreName ?? '',
    year,
    artworkUrl,
    previewUrl: result.previewUrl || undefined,
  };
}

export function normalizeQuery(term: string): string {
  return term.trim().toLowerCase();
}

async function fetchSongs(query: string, signal?: AbortSignal): Promise<Song[]> {
  const params = new URLSearchParams({
    term: query,
    media: 'music',
    entity: 'song',
    limit: '25',
  });

  const response = await fetch(`/api/search?${params.toString()}`, { signal });
  if (!response.ok) {
    throw new Error(`Search failed (${response.status})`);
  }

  const data = (await response.json()) as ITunesResponse;
  return (data.results ?? [])
    .map(toSong)
    .filter((song): song is Song => song !== null);
}

export async function searchSongs(term: string, signal?: AbortSignal): Promise<Song[]> {
  const query = normalizeQuery(term);
  if (query.length < 2) {
    return [];
  }

  const cached = cache.get(query);
  if (cached) {
    return cached;
  }

  const songs = await fetchSongs(query, signal);
  cache.set(query, songs);
  return songs;
}

export async function searchSongsThrottled(term: string): Promise<Song[]> {
  const query = normalizeQuery(term);
  if (query.length < 2) {
    return [];
  }
  const cached = cache.get(query);
  if (cached) {
    return cached;
  }
  const songs = await enqueueItunes(() => fetchSongs(query));
  cache.set(query, songs);
  return songs;
}
