import { describe, expect, it } from "vitest";
import {
  RATINGS_STORAGE_KEY,
  createEmptyStore,
  loadRatings,
  mergeRatings,
  parseScoreInput,
  restoreBackup,
  upsertRating,
  type StorageLike,
} from "./ratings.ts";
import type { RatingsStore } from "../types/rating.ts";
import type { Song } from "../types/song.ts";

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 1,
    title: "Test Song",
    artist: "Test Artist",
    album: "Test Album",
    genre: "Pop",
    year: "2024",
    artworkUrl: "https://example.com/600x600.jpg",
    previewUrl: "https://example.com/preview.m4a",
    ...overrides,
  };
}

function makeStorage(
  initial: Record<string, string> = {},
): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem(key: string) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe("parseScoreInput", () => {
  it("accepts whole numbers from 1 to 100", () => {
    expect(parseScoreInput("1")).toBe(1);
    expect(parseScoreInput("100")).toBe(100);
    expect(parseScoreInput("42")).toBe(42);
    expect(parseScoreInput(" 7 ")).toBe(7);
  });

  it("rejects empty, non-integer, and out-of-range values", () => {
    expect(parseScoreInput("")).toBeNull();
    expect(parseScoreInput("   ")).toBeNull();
    expect(parseScoreInput("0")).toBeNull();
    expect(parseScoreInput("101")).toBeNull();
    expect(parseScoreInput("3.5")).toBeNull();
    expect(parseScoreInput("-1")).toBeNull();
    expect(parseScoreInput("abc")).toBeNull();
    expect(parseScoreInput("1e2")).toBeNull();
  });
});

describe("loadRatings", () => {
  it("returns an empty store when nothing is saved", () => {
    const storage = makeStorage();
    const result = loadRatings(storage);
    expect(result).toEqual({ ok: true, store: createEmptyStore() });
  });

  it("loads a valid saved store", () => {
    const store: RatingsStore = {
      version: 1,
      ratings: {
        "1": {
          song: makeSong(),
          score: 88,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
      },
    };
    const storage = makeStorage({
      [RATINGS_STORAGE_KEY]: JSON.stringify(store),
    });

    const result = loadRatings(storage);

    expect(result).toEqual({ ok: true, store });
  });

  it("does not overwrite unreadable data and keeps a copy", () => {
    const raw = "{not json";
    const storage = makeStorage({ [RATINGS_STORAGE_KEY]: raw });

    const result = loadRatings(storage);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.raw).toBe(raw);
      expect(result.error).toMatch(/could not be read/i);
      expect(storage.getItem(RATINGS_STORAGE_KEY)).toBe(raw);
      expect(storage.getItem(result.copyKey)).toBe(raw);
    }
  });

  it("rejects invalid store shapes without overwriting them", () => {
    const raw = JSON.stringify({ version: 1, ratings: { "1": { score: 20 } } });
    const storage = makeStorage({ [RATINGS_STORAGE_KEY]: raw });

    const result = loadRatings(storage);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(storage.getItem(RATINGS_STORAGE_KEY)).toBe(raw);
      expect(storage.getItem(result.copyKey)).toBe(raw);
    }
  });
});

describe("upsertRating", () => {
  it("saves a new rating and preserves ratedAt on update", () => {
    const storage = makeStorage();
    const first = upsertRating(
      createEmptyStore(),
      makeSong(),
      80,
      "2026-01-01T00:00:00.000Z",
      storage,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const updated = upsertRating(
      first.store,
      makeSong({ title: "Updated title" }),
      95,
      "2026-02-01T00:00:00.000Z",
      storage,
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(updated.store.ratings["1"]).toMatchObject({
      score: 95,
      ratedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    expect(updated.store.ratings["1"].song.title).toBe("Updated title");
  });

  it("rejects invalid scores and does not save them", () => {
    const storage = makeStorage();
    const result = upsertRating(
      createEmptyStore(),
      makeSong(),
      101,
      "2026-01-01T00:00:00.000Z",
      storage,
    );

    expect(result.ok).toBe(false);
    expect(storage.getItem(RATINGS_STORAGE_KEY)).toBeNull();
  });
});

describe("backup merge", () => {
  it("merges by song id and keeps the newest updatedAt", () => {
    const current: RatingsStore = {
      version: 1,
      ratings: {
        "1": {
          song: makeSong({ id: 1, title: "Old" }),
          score: 70,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        "2": {
          song: makeSong({ id: 2, title: "Keep mine" }),
          score: 90,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-03-01T00:00:00.000Z",
        },
      },
    };

    const incoming: RatingsStore = {
      version: 1,
      ratings: {
        "1": {
          song: makeSong({ id: 1, title: "Newer" }),
          score: 85,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-02-01T00:00:00.000Z",
        },
        "2": {
          song: makeSong({ id: 2, title: "Older incoming" }),
          score: 60,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-02-01T00:00:00.000Z",
        },
        "3": {
          song: makeSong({ id: 3, title: "Brand new" }),
          score: 75,
          ratedAt: "2026-01-05T00:00:00.000Z",
          updatedAt: "2026-01-05T00:00:00.000Z",
        },
      },
    };

    const merged = mergeRatings(current, incoming);

    expect(merged.added).toBe(1);
    expect(merged.updated).toBe(1);
    expect(merged.skipped).toBe(1);
    expect(merged.store.ratings["1"].score).toBe(85);
    expect(merged.store.ratings["2"].score).toBe(90);
    expect(merged.store.ratings["3"].song.title).toBe("Brand new");
  });

  it("restores a valid backup file and reports the merge", () => {
    const storage = makeStorage();
    const current: RatingsStore = {
      version: 1,
      ratings: {
        "1": {
          song: makeSong({ id: 1 }),
          score: 70,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      },
    };
    const backup: RatingsStore = {
      version: 1,
      ratings: {
        "2": {
          song: makeSong({ id: 2, title: "Another" }),
          score: 91,
          ratedAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      },
    };

    const result = restoreBackup(current, JSON.stringify(backup), storage);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.added).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.store.ratings["1"].score).toBe(70);
    expect(result.store.ratings["2"].score).toBe(91);
  });

  it("rejects invalid backup files", () => {
    const storage = makeStorage();
    const result = restoreBackup(
      createEmptyStore(),
      '{"version":999}',
      storage,
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/expected ratings format/i);
  });
});
