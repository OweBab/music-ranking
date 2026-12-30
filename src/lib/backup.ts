import { isValidScore } from "./ratings.ts";
import { createEmptySkipStore, isSkipStore } from "./skips.ts";
import type { RatingsStore } from "../types/rating.ts";
import type { SkipStore } from "../types/skip.ts";

export type BackupPayloadV2 = {
  version: 2;
  ratings: RatingsStore;
  skips: SkipStore;
};

export type ParsedBackup =
  | { ok: true; ratings: RatingsStore; skips: SkipStore }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRatingsStore(value: unknown): value is RatingsStore {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.ratings))
    return false;
  return Object.values(value.ratings).every((entry) => {
    if (!isRecord(entry) || !isRecord(entry.song)) return false;
    const song = entry.song;
    return (
      typeof song.id === "number" &&
      typeof song.title === "string" &&
      typeof song.artist === "string" &&
      typeof song.album === "string" &&
      typeof song.genre === "string" &&
      typeof song.year === "string" &&
      typeof song.artworkUrl === "string" &&
      (song.previewUrl === undefined || typeof song.previewUrl === "string") &&
      isValidScore(entry.score) &&
      typeof entry.ratedAt === "string" &&
      typeof entry.updatedAt === "string"
    );
  });
}

export function createBackupPayload(
  ratings: RatingsStore,
  skips: SkipStore,
): BackupPayloadV2 {
  return { version: 2, ratings, skips };
}

export function parseBackupPayload(text: string): ParsedBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "Backup file is not valid JSON." };
  }

  if (isRatingsStore(parsed)) {
    return { ok: true, ratings: parsed, skips: createEmptySkipStore() };
  }

  if (
    isRecord(parsed) &&
    parsed.version === 2 &&
    isRatingsStore(parsed.ratings)
  ) {
    const skips = isSkipStore(parsed.skips)
      ? parsed.skips
      : createEmptySkipStore();
    return { ok: true, ratings: parsed.ratings, skips };
  }

  return {
    ok: false,
    error: "Backup file does not match the expected ratings format.",
  };
}
