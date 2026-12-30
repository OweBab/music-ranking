import { describe, expect, it } from "vitest";
import {
  buildReason,
  buildSeedArtists,
  getNegativeArtistNames,
  getPositiveSeeds,
  isBlockedSuggestion,
  pickBatch,
  scoreCandidate,
  songIdentity,
  titleArtistMatch,
} from "./discover.ts";
import type { RatedSong } from "../types/rating.ts";
import type { Song } from "../types/song.ts";

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 1,
    title: "Song",
    artist: "Artist",
    album: "Album",
    genre: "Indie",
    year: "2010",
    artworkUrl: "",
    previewUrl: undefined,
    ...overrides,
  };
}
function makeRated(
  overrides: Partial<Omit<RatedSong, "song">> & { song?: Partial<Song> } = {},
): RatedSong {
  const { song: songOverrides, ...rest } = overrides;
  return {
    song: makeSong(songOverrides),
    score: 80,
    ratedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...rest,
  };
}

describe("discover logic", () => {
  it("builds positive and negative seeds from scores", () => {
    const seeds = buildSeedArtists([
      makeRated({
        song: { id: 1, artist: "Snow Patrol", genre: "Rock", year: "2006" },
        score: 96,
      }),
      makeRated({
        song: { id: 2, artist: "Snow Patrol", genre: "Rock", year: "2008" },
        score: 92,
      }),
      makeRated({
        song: { id: 3, artist: "Bad Band", genre: "Pop", year: "2020" },
        score: 20,
      }),
    ]);
    expect(getPositiveSeeds(seeds)[0].name).toBe("Snow Patrol");
    expect([...getNegativeArtistNames(seeds)]).toContain("bad band");
  });

  it("blocks rated/skipped songs including editions", () => {
    const rated = [{ title: "Chasing Cars", artist: "Snow Patrol" }];
    const skipped = [{ title: "Run", artist: "Snow Patrol" }];
    expect(
      isBlockedSuggestion(
        { title: "Chasing Cars (Remastered 2018)", artist: "Snow Patrol" },
        rated,
        skipped,
      ),
    ).toBe(true);
    expect(
      isBlockedSuggestion(
        { title: "Run [Deluxe Edition]", artist: "Snow Patrol" },
        rated,
        skipped,
      ),
    ).toBe(true);
    expect(
      isBlockedSuggestion(
        { title: "Open Your Eyes", artist: "Snow Patrol" },
        rated,
        skipped,
      ),
    ).toBe(false);
  });

  it("ranks and picks a batch with artist cap and wild cards", () => {
    const candidates = [
      {
        title: "A1",
        artist: "Fav",
        reason: buildReason("Seed", 95, "favourite"),
        score: scoreCandidate({
          seedScore: 95,
          seedCount: 2,
          source: "favourite",
          genreMatch: true,
          decadeMatch: true,
        }),
        source: "favourite" as const,
        seedNames: ["Seed"],
      },
      {
        title: "A2",
        artist: "Fav",
        reason: buildReason("Seed", 95, "favourite"),
        score: 120,
        source: "favourite" as const,
        seedNames: ["Seed"],
      },
      {
        title: "A3",
        artist: "Fav",
        reason: buildReason("Seed", 95, "favourite"),
        score: 119,
        source: "favourite" as const,
        seedNames: ["Seed"],
      },
      {
        title: "W1",
        artist: "Wild One",
        reason: buildReason("Seed", 80, "related"),
        score: scoreCandidate({
          seedScore: 80,
          seedCount: 1,
          source: "related",
          genreMatch: false,
          decadeMatch: false,
        }),
        source: "related" as const,
        seedNames: ["Seed"],
      },
      {
        title: "W2",
        artist: "Wild Two",
        reason: buildReason("Seed", 80, "related"),
        score: 60,
        source: "related" as const,
        seedNames: ["Seed"],
      },
    ];
    const batch = pickBatch(candidates, 4);
    expect(batch.filter((c) => c.artist === "Fav").length).toBeLessThanOrEqual(
      2,
    );
    expect(batch.some((c) => c.title === "W1")).toBe(true);
    expect(batch.some((c) => c.title === "W2")).toBe(true);
  });

  it("matches title and artist strictly enough for suggestions", () => {
    expect(
      titleArtistMatch(
        { title: "Chasing Cars", artist: "Snow Patrol" },
        { title: "Chasing Cars", artist: "Snow Patrol" },
      ),
    ).toBe(true);
    expect(
      titleArtistMatch(
        { title: "Chasing Cars", artist: "Snow Patrol" },
        { title: "Chasing Cars", artist: "Keane" },
      ),
    ).toBe(false);
  });

  it("normalizes identities", () => {
    expect(songIdentity("Chasing Cars (Live)", "Snow Patrol")).toBe(
      songIdentity("Chasing Cars", "Snow Patrol"),
    );
  });
});
