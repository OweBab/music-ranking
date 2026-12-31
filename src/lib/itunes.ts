import { createRateLimiter } from "./throttle.ts";
import { fetchJsonDirect, jsonp } from "./http.ts";
import type { Song } from "../types/song.ts";

export const MIN_QUERY_LENGTH = 2;
const SEARCH_LIMIT = 25;
const MAX_CACHE_ENTRIES = 30;
const MATCH_CACHE_KEY = "music-ranking.itunes-match-cache.v1";
const MATCH_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

type CacheEntry = { query: string; songs: Song[] };

export class ItunesApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ItunesApiError";
    this.status = status;
  }
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<Song[]>>();
const matchCache = new Map<string, { song: Song | null; savedAt: number }>();

function loadMatchCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(MATCH_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      entries?: Record<string, { song: Song | null; savedAt: number }>;
    };
    const entries = parsed?.entries ?? {};
    for (const [k, v] of Object.entries(entries)) {
      if (
        v &&
        typeof v.savedAt === "number" &&
        Date.now() - v.savedAt < MATCH_TTL_MS
      )
        matchCache.set(k, v);
    }
  } catch {
    /* ignore */
  }
}
function saveMatchCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const entries: Record<string, { song: Song | null; savedAt: number }> = {};
    // keep newest 200
    const items = [...matchCache.entries()]
      .filter(([, v]) => Date.now() - v.savedAt < MATCH_TTL_MS)
      .slice(-200);
    for (const [k, v] of items) entries[k] = v;
    localStorage.setItem(
      MATCH_CACHE_KEY,
      JSON.stringify({ version: 1, entries }),
    );
  } catch {
    /* ignore */
  }
}
loadMatchCache();

export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ");
}

function getCached(query: string): Song[] | null {
  const entry = cache.get(query);
  if (!entry) return null;
  cache.delete(query);
  cache.set(query, entry);
  return entry.songs;
}

function setCached(query: string, songs: Song[]): void {
  if (cache.has(query)) cache.delete(query);
  cache.set(query, { query, songs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (!oldest) break;
    cache.delete(oldest);
  }
}

function toArtworkUrl(url: string): string {
  if (!url) return "";
  return url.replace(/\/\d+x\d+bb\./, "/600x600bb.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toSong(value: unknown): Song | null {
  if (!isRecord(value)) return null;
  const trackId = value.trackId;
  const trackName = value.trackName;
  const artistName = value.artistName;
  const collectionName = value.collectionName;
  const primaryGenreName = value.primaryGenreName;
  const releaseDate = value.releaseDate;
  const artworkUrl100 = value.artworkUrl100;
  const previewUrl = value.previewUrl;
  const trackViewUrl = value.trackViewUrl;
  const collectionViewUrl = value.collectionViewUrl;

  if (typeof trackId !== "number" || !Number.isFinite(trackId)) return null;
  if (typeof trackName !== "string" || !trackName.trim()) return null;
  if (typeof artistName !== "string" || !artistName.trim()) return null;
  if (typeof collectionName !== "string" || !collectionName.trim()) return null;
  if (typeof artworkUrl100 !== "string" || !artworkUrl100.trim()) return null;

  const year =
    typeof releaseDate === "string" && releaseDate.length >= 4
      ? releaseDate.slice(0, 4)
      : "";

  const appleMusicUrl =
    typeof trackViewUrl === "string" && trackViewUrl.trim()
      ? trackViewUrl
      : typeof collectionViewUrl === "string" && collectionViewUrl.trim()
        ? collectionViewUrl
        : undefined;

  return {
    id: trackId,
    title: trackName,
    artist: artistName,
    album: collectionName,
    genre:
      typeof primaryGenreName === "string" && primaryGenreName.trim()
        ? primaryGenreName
        : "",
    year,
    artworkUrl: toArtworkUrl(artworkUrl100),
    previewUrl:
      typeof previewUrl === "string" && previewUrl.trim()
        ? previewUrl
        : undefined,
    appleMusicUrl,
  };
}

function parseSongs(payload: unknown): Song[] {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    throw new Error("The search service returned an unexpected response.");
  }
  return payload.results
    .map(toSong)
    .filter((song): song is Song => song !== null);
}

export async function searchSongs(
  query: string,
  signal?: AbortSignal,
): Promise<Song[]> {
  const normalized = normalizeQuery(query);
  if (normalized.length < MIN_QUERY_LENGTH) return [];

  const cached = getCached(normalized);
  if (cached) return cached;

  const existing = inFlight.get(normalized);
  if (existing) return existing;

  const request = (async () => {
    const params = new URLSearchParams({
      term: normalized,
      media: "music",
      entity: "song",
      limit: String(SEARCH_LIMIT),
    });

    const devUrl = `/api/search?${params.toString()}`;
    const directUrl = `https://itunes.apple.com/search?${params.toString()}`;

    let payload: unknown;
    try {
      if (import.meta.env.DEV) {
        payload = await fetchJsonDirect<unknown>(devUrl, signal, 10000);
      } else {
        try {
          payload = await fetchJsonDirect<unknown>(directUrl, signal, 5000);
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") throw error;
          if (signal?.aborted) throw error;
          const status = (error as { status?: number } | null)?.status;
          if (status === 403 || status === 429) {
            throw new ItunesApiError(`Apple Music rate limit (${status}).`, status);
          }
          // Fallback to JSONP for environments where CORS blocks/fails or the request hangs.
          payload = await jsonp<unknown>(directUrl, { timeoutMs: 5000, callbackParam: "callback" });
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (signal?.aborted) throw error;
      if (error instanceof ItunesApiError) throw error;
      const message = error instanceof Error ? error.message : "Unknown error";
      const status = (error as { status?: number } | null)?.status;
      if (message.includes("Request failed")) {
        const detail = typeof status === "number" ? `HTTP ${status}` : message;
        throw new ItunesApiError(`The search service is unavailable right now. (${detail})`, typeof status === "number" ? status : undefined);
      }
      throw new Error(`Could not reach the search service. (${message})`);
    }

    const songs = parseSongs(payload);
    setCached(normalized, songs);
    return songs;
  })();

  inFlight.set(normalized, request);
  try {
    return await request;
  } finally {
    if (inFlight.get(normalized) === request) inFlight.delete(normalized);
  }
}

const itunesLimiter = createRateLimiter({
  maxPerWindow: 16,
  windowMs: 60_000,
  minIntervalMs: 250,
});

export async function searchSongsThrottled(
  query: string,
  signal?: AbortSignal,
): Promise<Song[]> {
  return itunesLimiter(() => searchSongs(query, signal));
}

function matchKey(artist: string, title: string): string {
  return `${artist.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
}

function isValidCachedSong(value: unknown): value is Song | null {
  if (value === null) return true;
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "number" && typeof v.title === "string" && typeof v.artist === "string";
}

export function getCachedItunesMatch(
  artist: string,
  title: string,
): Song | null | undefined {
  const entry = matchCache.get(matchKey(artist, title));
  if (!entry) return undefined;
  if (Date.now() - entry.savedAt > MATCH_TTL_MS) {
    matchCache.delete(matchKey(artist, title));
    return undefined;
  }
  if (!isValidCachedSong(entry.song)) {
    matchCache.delete(matchKey(artist, title));
    return undefined;
  }
  return entry.song;
}

export function setCachedItunesMatch(
  artist: string,
  title: string,
  song: Song | null,
): void {
  matchCache.set(matchKey(artist, title), { song, savedAt: Date.now() });
  saveMatchCache();
}

export async function searchSongsThrottledCached(
  query: string,
): Promise<Song[]> {
  // query-level cache is handled by searchSongs; this wrapper exists for symmetry
  return searchSongsThrottled(query);
}
