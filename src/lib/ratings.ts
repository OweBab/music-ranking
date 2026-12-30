import type { Song } from "../types/song.ts";
import type { RatedSong, RatingsStore } from "../types/rating.ts";

export const RATINGS_STORAGE_KEY = "music-ranking.ratings";
export const RATINGS_SCHEMA_VERSION = 1 as const;

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type LoadRatingsResult =
  | { ok: true; store: RatingsStore }
  | { ok: false; error: string; raw: string; copyKey: string };

export type SaveRatingResult =
  { ok: true; store: RatingsStore } | { ok: false; error: string };

export type RestoreBackupResult =
  | {
      ok: true;
      store: RatingsStore;
      added: number;
      updated: number;
      skipped: number;
    }
  | { ok: false; error: string };

export function createEmptyStore(): RatingsStore {
  return { version: RATINGS_SCHEMA_VERSION, ratings: {} };
}

export function isWholeNumber(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value)
  );
}

export function isValidScore(value: unknown): value is number {
  return isWholeNumber(value) && value >= 1 && value <= 100;
}

export function parseScoreInput(input: string): number | null {
  const trimmed = input.trim();
  if (trimmed === "" || !/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!isValidScore(value)) {
    return null;
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isSong(value: unknown): value is Song {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isWholeNumber(value.id) &&
    isString(value.title) &&
    isString(value.artist) &&
    isString(value.album) &&
    isString(value.genre) &&
    isString(value.year) &&
    isString(value.artworkUrl) &&
    (value.previewUrl === undefined || isString(value.previewUrl))
  );
}

function isRatedSong(value: unknown): value is RatedSong {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isSong(value.song) &&
    isValidScore(value.score) &&
    isString(value.ratedAt) &&
    isString(value.updatedAt) &&
    !Number.isNaN(Date.parse(value.ratedAt)) &&
    !Number.isNaN(Date.parse(value.updatedAt))
  );
}

function isRatingsStore(value: unknown): value is RatingsStore {
  if (
    !isRecord(value) ||
    value.version !== RATINGS_SCHEMA_VERSION ||
    !isRecord(value.ratings)
  ) {
    return false;
  }

  return Object.entries(value.ratings).every(([key, entry]) => {
    if (!/^\d+$/.test(key) || !isRatedSong(entry)) {
      return false;
    }
    return entry.song.id === Number(key);
  });
}

function getStorage(storage?: StorageLike): StorageLike {
  if (storage) {
    return storage;
  }
  if (typeof localStorage === "undefined") {
    throw new Error("localStorage is not available.");
  }
  return localStorage;
}

function makeCopyKey(): string {
  return `${RATINGS_STORAGE_KEY}.corrupt.${Date.now()}`;
}

function copyUnreadableData(raw: string, storage: StorageLike): string {
  const copyKey = makeCopyKey();
  try {
    storage.setItem(copyKey, raw);
  } catch {
    // Keep the in-memory copy even if the backup key cannot be written.
  }
  return copyKey;
}

export function loadRatings(storage?: StorageLike): LoadRatingsResult {
  const activeStorage = getStorage(storage);
  const raw = activeStorage.getItem(RATINGS_STORAGE_KEY);

  if (raw === null) {
    return { ok: true, store: createEmptyStore() };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const copyKey = copyUnreadableData(raw, activeStorage);
    return {
      ok: false,
      error:
        "Saved ratings could not be read. Your existing data was left untouched.",
      raw,
      copyKey,
    };
  }

  if (!isRatingsStore(parsed)) {
    const copyKey = copyUnreadableData(raw, activeStorage);
    return {
      ok: false,
      error:
        "Saved ratings could not be read. Your existing data was left untouched.",
      raw,
      copyKey,
    };
  }

  return { ok: true, store: parsed };
}

export function saveRatingsStore(
  store: RatingsStore,
  storage?: StorageLike,
): SaveRatingResult {
  const activeStorage = getStorage(storage);
  try {
    activeStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(store));
    return { ok: true, store };
  } catch {
    return {
      ok: false,
      error: "Could not save changes. Your previous ratings are still kept.",
    };
  }
}

export function upsertRating(
  store: RatingsStore,
  song: Song,
  score: number,
  now: string = new Date().toISOString(),
  storage?: StorageLike,
): SaveRatingResult {
  if (!isValidScore(score)) {
    return { ok: false, error: "Score must be a whole number from 1 to 100." };
  }

  const key = String(song.id);
  const existing = store.ratings[key];
  const nextEntry: RatedSong = {
    song,
    score,
    ratedAt: existing ? existing.ratedAt : now,
    updatedAt: now,
  };

  const nextStore: RatingsStore = {
    version: RATINGS_SCHEMA_VERSION,
    ratings: {
      ...store.ratings,
      [key]: nextEntry,
    },
  };

  return saveRatingsStore(nextStore, storage);
}

export function removeRating(
  store: RatingsStore,
  songId: number,
  storage?: StorageLike,
): SaveRatingResult {
  const key = String(songId);
  if (!store.ratings[key]) {
    return { ok: true, store };
  }

  const nextRatings = { ...store.ratings };
  delete nextRatings[key];

  return saveRatingsStore(
    {
      version: RATINGS_SCHEMA_VERSION,
      ratings: nextRatings,
    },
    storage,
  );
}

export function listRatedSongs(store: RatingsStore): RatedSong[] {
  return Object.values(store.ratings).sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const updatedDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    return a.song.title.localeCompare(b.song.title);
  });
}

export function createBackupPayload(store: RatingsStore): RatingsStore {
  return {
    version: RATINGS_SCHEMA_VERSION,
    ratings: { ...store.ratings },
  };
}

export function parseBackupFile(
  text: string,
): { ok: true; store: RatingsStore } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "Backup file is not valid JSON." };
  }

  if (!isRatingsStore(parsed)) {
    return {
      ok: false,
      error: "Backup file does not match the expected ratings format.",
    };
  }

  return { ok: true, store: parsed };
}

export function mergeRatings(
  current: RatingsStore,
  incoming: RatingsStore,
): { store: RatingsStore; added: number; updated: number; skipped: number } {
  const nextRatings = { ...current.ratings };
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const [key, incomingEntry] of Object.entries(incoming.ratings)) {
    const existing = nextRatings[key];
    if (!existing) {
      nextRatings[key] = incomingEntry;
      added += 1;
      continue;
    }

    const incomingTime = Date.parse(incomingEntry.updatedAt);
    const existingTime = Date.parse(existing.updatedAt);
    if (incomingTime > existingTime) {
      nextRatings[key] = incomingEntry;
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  return {
    store: {
      version: RATINGS_SCHEMA_VERSION,
      ratings: nextRatings,
    },
    added,
    updated,
    skipped,
  };
}

export function restoreBackup(
  current: RatingsStore,
  backupText: string,
  storage?: StorageLike,
): RestoreBackupResult {
  const parsed = parseBackupFile(backupText);
  if (!parsed.ok) {
    return parsed;
  }

  const merged = mergeRatings(current, parsed.store);
  const saved = saveRatingsStore(merged.store, storage);
  if (!saved.ok) {
    return { ok: false, error: saved.error };
  }

  return {
    ok: true,
    store: saved.store,
    added: merged.added,
    updated: merged.updated,
    skipped: merged.skipped,
  };
}
