import { createThrottledQueue } from "./throttle.ts";
import { fetchJsonDirect, jsonp } from "./http.ts";

const DEEZER_LIMIT = 8;
const CACHE_KEY = "music-ranking.deezer-cache.v1";
const TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

type CacheEntry<T> = { value: T; savedAt: number };

const cache = new Map<string, CacheEntry<unknown>>();
const deezerQueue = createThrottledQueue(250);

function loadCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      entries?: Record<string, CacheEntry<unknown>>;
    };
    for (const [k, v] of Object.entries(parsed?.entries ?? {})) {
      if (v && typeof v.savedAt === "number" && Date.now() - v.savedAt < TTL_MS)
        cache.set(k, v);
    }
  } catch {
    /* ignore */
  }
}
function saveCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const entries: Record<string, CacheEntry<unknown>> = {};
    const items = [...cache.entries()]
      .filter(([, v]) => Date.now() - v.savedAt < TTL_MS)
      .slice(-300);
    for (const [k, v] of items) entries[k] = v;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ version: 1, entries }));
  } catch {
    /* ignore */
  }
}
loadCache();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}
function setCached<T>(key: string, value: T): void {
  cache.set(key, { value, savedAt: Date.now() });
  saveCache();
}

async function fetchJson<T>(path: string): Promise<T> {
  const cached = getCached<T>(path);
  if (cached) return cached;
  return deezerQueue(async () => {
    const cached2 = getCached<T>(path);
    if (cached2) return cached2;

    let data: T;
    if (import.meta.env.DEV) {
      data = await fetchJsonDirect<T>(path);
    } else {
      // Static hosting: use Deezer JSONP (CORS blocks direct JSON).
      const direct = path.startsWith("/api/deezer/")
        ? `https://api.deezer.com/${path.slice("/api/deezer/".length)}`
        : path;
      const sep = direct.includes("?") ? "&" : "?";
      const url = `${direct}${sep}output=jsonp`;
      data = await jsonp<T>(url, { timeoutMs: 10000, callbackParam: "callback" });
    }

    setCached(path, data);
    return data;
  });
}

export type DeezerArtist = { id: number; name: string };
export type DeezerTrack = { id: number; title: string; artistName: string };

type SearchArtistResponse = { data?: Array<{ id?: number; name?: string }> };
type RelatedResponse = { data?: Array<{ id?: number; name?: string }> };
type TopTracksResponse = {
  data?: Array<{ id?: number; title?: string; artist?: { name?: string } }>;
};

export async function searchArtist(name: string): Promise<DeezerArtist | null> {
  const params = new URLSearchParams({ q: name, limit: "1" });
  const data = await fetchJson<SearchArtistResponse>(
    `/api/deezer/search/artist?${params.toString()}`,
  );
  const first = data.data?.[0];
  if (!first || typeof first.id !== "number" || typeof first.name !== "string")
    return null;
  return { id: first.id, name: first.name };
}

export async function getArtistRelated(
  artistId: number,
): Promise<DeezerArtist[]> {
  const params = new URLSearchParams({ limit: String(DEEZER_LIMIT) });
  const data = await fetchJson<RelatedResponse>(
    `/api/deezer/artist/${artistId}/related?${params.toString()}`,
  );
  return (data.data ?? [])
    .filter(
      (item): item is { id: number; name: string } =>
        typeof item?.id === "number" && typeof item?.name === "string",
    )
    .map((item) => ({ id: item.id, name: item.name }));
}

export async function getArtistTopTracks(
  artistId: number,
): Promise<DeezerTrack[]> {
  const params = new URLSearchParams({ limit: String(DEEZER_LIMIT) });
  const data = await fetchJson<TopTracksResponse>(
    `/api/deezer/artist/${artistId}/top?${params.toString()}`,
  );
  return (data.data ?? [])
    .filter(
      (item): item is { id: number; title: string; artist: { name: string } } =>
        typeof item?.id === "number" &&
        typeof item?.title === "string" &&
        typeof item?.artist?.name === "string",
    )
    .map((item) => ({
      id: item.id,
      title: item.title,
      artistName: item.artist.name,
    }));
}
