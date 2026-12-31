import { createThrottledQueue } from "./throttle.ts";
import { fetchJsonDirect, jsonp } from "./http.ts";

const CACHE_KEY = "music-ranking.deezer-cache.v2";
const CACHE_CLEAR_KEY = "music-ranking.deezer-cache-cleared.v2";
const TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

type CacheEntry<T> = { value: T; savedAt: number };

const cache = new Map<string, CacheEntry<unknown>>();
const deezerQueue = createThrottledQueue(250);

function loadCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { entries?: Record<string, CacheEntry<unknown>> };
    for (const [k, v] of Object.entries(parsed?.entries ?? {})) {
      if (v && typeof v.savedAt === "number" && Date.now() - v.savedAt < TTL_MS) cache.set(k, v);
    }
  } catch { /* ignore */ }
}
function saveCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const entries: Record<string, CacheEntry<unknown>> = {};
    const items = [...cache.entries()].filter(([, v]) => Date.now() - v.savedAt < TTL_MS).slice(-300);
    for (const [k, v] of items) entries[k] = v;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ version: 1, entries }));
  } catch { /* ignore */ }
}
function clearOldDeezerCachesOnce() {
  if (typeof localStorage === "undefined") return;
  try {
    if (localStorage.getItem(CACHE_CLEAR_KEY) === "1") return;
    // Remove old/bad cache keys (they may contain cached error/empty responses).
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith("music-ranking.deezer-cache") && k !== CACHE_KEY) keysToRemove.push(k);
    }
    for (const k of keysToRemove) localStorage.removeItem(k);
    localStorage.setItem(CACHE_CLEAR_KEY, "1");
  } catch { /* ignore */ }
}
clearOldDeezerCachesOnce();
loadCache();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > TTL_MS) { cache.delete(key); return null; }
  return entry.value as T;
}
function setCached<T>(key: string, value: T): void {
  cache.set(key, { value, savedAt: Date.now() });
  saveCache();
}

function extractDeezerError(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const err = (data as { error?: unknown }).error;
  if (!err || typeof err !== "object") return null;
  const e = err as { message?: unknown; type?: unknown; code?: unknown };
  const message = typeof e.message === "string" ? e.message : "Unknown Deezer error";
  const type = typeof e.type === "string" ? e.type : "Error";
  const code = typeof e.code === "number" ? e.code : undefined;
  return code !== undefined ? `${type} (${code}): ${message}` : `${type}: ${message}`;
}

function hasUsefulData(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  if ((data as { error?: unknown }).error) return false;
  const d = data as { data?: unknown; id?: unknown };
  if (Array.isArray(d.data)) return d.data.length > 0;
  // single-object responses (track/artist)
  if (typeof d.id === "number") return true;
  return false;
}

async function fetchJson<T>(path: string, options?: { cache?: boolean }): Promise<T> {
  const useCache = options?.cache !== false;
  const cached = useCache ? getCached<T>(path) : null;
  if (cached) {
    const cachedErr = extractDeezerError(cached);
    if (cachedErr) {
      cache.delete(path);
    } else {
      return cached;
    }
  }
  return deezerQueue(async () => {
    const cached2 = useCache ? getCached<T>(path) : null;
    if (cached2) {
      const cachedErr = extractDeezerError(cached2);
      if (cachedErr) {
        cache.delete(path);
      } else {
        return cached2;
      }
    }
    let data: T;
    if (import.meta.env.DEV) {
      data = await fetchJsonDirect<T>(path, undefined, 10000);
    } else {
      const direct = path.startsWith("/api/deezer/") ? `https://api.deezer.com/${path.slice("/api/deezer/".length)}` : path;
      const sep = direct.includes("?") ? "&" : "?";
      const url = `${direct}${sep}output=jsonp`;
      data = await jsonp<T>(url, { timeoutMs: 10000, callbackParam: "callback" });
    }
    const err = extractDeezerError(data);
    if (err) {
      console.warn("[discover] deezer error response", { path, err, data });
      throw new Error(`Deezer API error: ${err}`);
    }
    // Never cache empty/error responses. Cache only useful data.
    if (useCache && hasUsefulData(data)) setCached(path, data);
    return data;
  });
}

export type DeezerArtist = { id: number; name: string };
export type DeezerTrack = {
  id: number;
  title: string;
  artistName: string;
  preview: string;
  albumTitle: string;
  artworkUrl: string;
  link: string;
};

export function deezerTrackToSong(track: DeezerTrack): import("../types/song.ts").Song {
  return {
    id: -Math.abs(track.id), // negative IDs avoid collision with Apple/iTunes IDs
    title: track.title,
    artist: track.artistName,
    album: track.albumTitle || "Unknown album",
    genre: "",
    year: "",
    artworkUrl: track.artworkUrl,
    previewUrl: track.preview || undefined,
    appleMusicUrl: track.link || undefined,
  };
}

export function isDeezerSongId(id: number): boolean {
  return id < 0;
}

export function deezerIdFromSongId(id: number): number {
  return Math.abs(id);
}

type SearchArtistResponse = { data?: Array<{ id?: number; name?: string }> };
type RelatedResponse = { data?: Array<{ id?: number; name?: string }> };
type TopTracksResponse = {
  data?: Array<{
    id?: number;
    title?: string;
    preview?: string;
    link?: string;
    artist?: { name?: string };
    album?: { title?: string; cover_medium?: string; cover_big?: string; cover_xl?: string; cover?: string };
  }>;
};
type TrackResponse = {
  id?: number;
  title?: string;
  preview?: string;
  link?: string;
  artist?: { name?: string };
  album?: { title?: string; cover_medium?: string; cover_big?: string; cover_xl?: string; cover?: string };
  error?: unknown;
};

function normalizeArtistName(name: string): string {
  return name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s+feat\.?\s+.*/i, "")
    .replace(/\s+ft\.?\s+.*/i, "")
    .replace(/\s+featuring\s+.*/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function artistNameVariants(name: string): string[] {
  const raw = name.trim();
  const variants = new Set<string>();
  if (raw) variants.add(raw);
  const noFeat = raw.replace(/\s+(feat\.?|ft\.?|featuring)\s+.*/i, "").trim();
  if (noFeat) variants.add(noFeat);
  const andSwap = noFeat.replace(/\s*&\s*/g, " and ").trim();
  if (andSwap) variants.add(andSwap);
  const ampSwap = noFeat.replace(/\s+and\s+/gi, " & ").trim();
  if (ampSwap) variants.add(ampSwap);
  const noParen = noFeat.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  if (noParen) variants.add(noParen);
  return [...variants].filter(Boolean);
}

function pickArtwork(album?: { cover_xl?: string; cover_big?: string; cover_medium?: string; cover?: string }): string {
  return album?.cover_xl || album?.cover_big || album?.cover_medium || album?.cover || "";
}

function mapTrack(item: NonNullable<TopTracksResponse["data"]>[number]): DeezerTrack | null {
  if (typeof item?.id !== "number" || typeof item?.title !== "string" || typeof item?.artist?.name !== "string") return null;
  return {
    id: item.id,
    title: item.title,
    artistName: item.artist.name,
    preview: typeof item.preview === "string" ? item.preview : "",
    albumTitle: typeof item.album?.title === "string" ? item.album.title : "",
    artworkUrl: pickArtwork(item.album),
    link: typeof item.link === "string" ? item.link : "",
  };
}

export async function searchArtist(name: string): Promise<DeezerArtist | null> {
  const variants = artistNameVariants(name);
  for (const variant of variants) {
    const params = new URLSearchParams({ q: variant, limit: "5" });
    const data = await fetchJson<SearchArtistResponse>(`/api/deezer/search/artist?${params.toString()}`);
    const list = data.data ?? [];
    const target = normalizeArtistName(variant);
    const exact = list.find((item) => typeof item?.name === "string" && normalizeArtistName(item.name) === target);
    const first = exact ?? list[0];
    if (first && typeof first.id === "number" && typeof first.name === "string") {
      console.info("[discover] deezer artist match", { query: name, variant, matched: first.name, id: first.id });
      return { id: first.id, name: first.name };
    }
  }
  console.info("[discover] deezer artist not found", { query: name, variants });
  return null;
}

export async function getArtistRelated(artistId: number, limit = 10): Promise<DeezerArtist[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  const data = await fetchJson<RelatedResponse>(`/api/deezer/artist/${artistId}/related?${params.toString()}`);
  return (data.data ?? [])
    .filter((item): item is { id: number; name: string } => typeof item?.id === "number" && typeof item?.name === "string")
    .map((item) => ({ id: item.id, name: item.name }));
}

export async function getArtistTopTracks(artistId: number, limit = 15): Promise<DeezerTrack[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  const data = await fetchJson<TopTracksResponse>(`/api/deezer/artist/${artistId}/top?${params.toString()}`);
  return (data.data ?? []).map(mapTrack).filter((t): t is DeezerTrack => t !== null);
}

export async function getTrack(trackId: number): Promise<DeezerTrack | null> {
  const data = await fetchJson<TrackResponse>(`/api/deezer/track/${trackId}`, { cache: false });
  if (!data || typeof data.id !== "number" || typeof data.title !== "string" || typeof data.artist?.name !== "string") return null;
  return {
    id: data.id,
    title: data.title,
    artistName: data.artist.name,
    preview: typeof data.preview === "string" ? data.preview : "",
    albumTitle: typeof data.album?.title === "string" ? data.album.title : "",
    artworkUrl: pickArtwork(data.album),
    link: typeof data.link === "string" ? data.link : "",
  };
}
