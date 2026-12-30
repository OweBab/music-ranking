import type { SkipEntry, SkipStore } from "../types/skip.ts";

export const SKIPS_STORAGE_KEY = "music-ranking.skips";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function getStorage(storage?: StorageLike): StorageLike {
  if (storage) return storage;
  if (typeof localStorage === "undefined")
    throw new Error("localStorage is not available.");
  return localStorage;
}

export function createEmptySkipStore(): SkipStore {
  return { version: 1, skips: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSkipEntry(value: unknown): value is SkipEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.songId === "number" &&
    Number.isInteger(value.songId) &&
    typeof value.title === "string" &&
    typeof value.artist === "string" &&
    typeof value.skippedAt === "string"
  );
}

export function isSkipStore(value: unknown): value is SkipStore {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.skips))
    return false;
  return Object.entries(value.skips).every(
    ([key, entry]) =>
      /^\d+$/.test(key) && isSkipEntry(entry) && entry.songId === Number(key),
  );
}

export function loadSkips(storage?: StorageLike): SkipStore {
  const active = getStorage(storage);
  const raw = active.getItem(SKIPS_STORAGE_KEY);
  if (!raw) return createEmptySkipStore();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isSkipStore(parsed)) return parsed;
  } catch {
    // ignore unreadable skips
  }
  return createEmptySkipStore();
}

export function saveSkips(
  store: SkipStore,
  storage?: StorageLike,
): { ok: true; store: SkipStore } | { ok: false; error: string } {
  const active = getStorage(storage);
  try {
    active.setItem(SKIPS_STORAGE_KEY, JSON.stringify(store));
    return { ok: true, store };
  } catch {
    return { ok: false, error: "Could not save skipped songs." };
  }
}

export function addSkip(
  store: SkipStore,
  song: { id: number; title: string; artist: string },
  now = new Date().toISOString(),
  storage?: StorageLike,
): { ok: true; store: SkipStore } | { ok: false; error: string } {
  const next: SkipStore = {
    version: 1,
    skips: {
      ...store.skips,
      [String(song.id)]: {
        songId: song.id,
        title: song.title,
        artist: song.artist,
        skippedAt: now,
      },
    },
  };
  return saveSkips(next, storage);
}

export function mergeSkipStores(
  current: SkipStore,
  incoming: SkipStore,
): SkipStore {
  return { version: 1, skips: { ...current.skips, ...incoming.skips } };
}
