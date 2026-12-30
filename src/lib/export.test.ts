import { describe, expect, it } from "vitest";
import {
  buildCsv,
  escapeCsvCell,
  getCsvFilename,
  neutralizeFormula,
  selectTopN,
} from "./export.ts";
import type { RankedSong } from "./ranking.ts";
import type { RatedSong } from "../types/rating.ts";
import type { Song } from "../types/song.ts";

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 1,
    title: "Song",
    artist: "Artist",
    album: "Album",
    genre: "Pop",
    year: "2020",
    artworkUrl: "https://example.com/600x600.jpg",
    previewUrl: "https://example.com/preview.m4a",
    ...overrides,
  };
}

function makeEntry(
  rank: number,
  overrides: Partial<Omit<RatedSong, "song">> & { song?: Partial<Song> } = {},
): RankedSong {
  const { song: songOverrides, ...rest } = overrides;
  return {
    rank,
    ratedSong: {
      song: makeSong(songOverrides),
      score: 80,
      ratedAt: "2026-03-10T12:00:00.000Z",
      updatedAt: "2026-03-10T12:00:00.000Z",
      ...rest,
    },
  };
}

describe("CSV export", () => {
  it("escapes commas, quotes and line breaks", () => {
    expect(escapeCsvCell("hello, world")).toBe('"hello, world"');
    expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralises formula-starting cells", () => {
    expect(neutralizeFormula("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(neutralizeFormula("+123")).toBe("'+123");
    expect(neutralizeFormula("-123")).toBe("'-123");
    expect(neutralizeFormula("@name")).toBe("'@name");
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
  });

  it("includes overall rank values and expected columns", () => {
    const csv = buildCsv([
      makeEntry(1, { song: { id: 1, title: "Top" }, score: 99 }),
      makeEntry(2, { song: { id: 2, title: "Next" }, score: 90 }),
    ]);

    expect(
      csv.startsWith(
        "\uFEFFRank,Score,Title,Artist,Album,Genre,Year,Date rated,Artwork URL",
      ),
    ).toBe(true);
    expect(csv).toContain(
      "\r\n1,99,Top,Artist,Album,Pop,2020,2026-03-10,https://example.com/600x600.jpg",
    );
    expect(csv).toContain(
      "\r\n2,90,Next,Artist,Album,Pop,2020,2026-03-10,https://example.com/600x600.jpg",
    );
  });

  it("uses the expected file name format", () => {
    expect(getCsvFilename(new Date(2026, 11, 29))).toBe(
      "music-ranking-2026-12-29.csv",
    );
  });
});

describe("selectTopN", () => {
  it("selects top N and handles fewer items than requested", () => {
    expect(selectTopN([1, 2, 3, 4], 2)).toEqual([1, 2]);
    expect(selectTopN([1, 2], 10)).toEqual([1, 2]);
    expect(selectTopN([1, 2, 3], 0)).toEqual([]);
  });
});
