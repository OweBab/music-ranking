import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  assignRanks,
  filterRatedSongs,
  getRankingSummary,
  sortRatedSongs,
  type RankingFilters,
} from "./ranking.ts";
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

describe("assignRanks", () => {
  it("sorts by score and assigns competition ranks for ties", () => {
    const songs = [
      makeRated({ song: { id: 1, title: "Beta" }, score: 90 }),
      makeRated({ song: { id: 2, title: "Alpha" }, score: 90 }),
      makeRated({ song: { id: 3, title: "Gamma" }, score: 75 }),
      makeRated({ song: { id: 4, title: "Delta" }, score: 75 }),
      makeRated({ song: { id: 5, title: "Epsilon" }, score: 60 }),
    ];

    const ranked = assignRanks(songs);

    expect(
      ranked.map((entry) => ({
        title: entry.ratedSong.song.title,
        rank: entry.rank,
      })),
    ).toEqual([
      { title: "Alpha", rank: 1 },
      { title: "Beta", rank: 1 },
      { title: "Delta", rank: 3 },
      { title: "Gamma", rank: 3 },
      { title: "Epsilon", rank: 5 },
    ]);
  });
});

describe("filterRatedSongs", () => {
  const songs = [
    makeRated({
      song: {
        id: 1,
        title: "Night Drive",
        artist: "Kite",
        genre: "Pop",
        year: "2021",
      },
    }),
    makeRated({
      song: {
        id: 2,
        title: "Stone",
        artist: "Kite",
        genre: "Rock",
        year: "1999",
      },
    }),
    makeRated({
      song: {
        id: 3,
        title: "Blue",
        artist: "Mira",
        genre: "Jazz",
        year: "2015",
      },
    }),
  ];

  it("filters by genre, artist, decade and text query together", () => {
    const filters: RankingFilters = {
      ...DEFAULT_FILTERS,
      artist: "Kite",
      decade: "2020s",
      query: "night",
    };

    const result = filterRatedSongs(songs, filters);
    expect(result.map((s) => s.song.title)).toEqual(["Night Drive"]);
  });

  it("returns all songs when filters are default", () => {
    expect(filterRatedSongs(songs, DEFAULT_FILTERS)).toHaveLength(3);
  });
});

describe("sortRatedSongs", () => {
  it("supports score, recent, title, artist and year sorts", () => {
    const songs = [
      makeRated({
        song: { id: 1, title: "B Song", artist: "Zed", year: "2001" },
        score: 70,
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
      makeRated({
        song: { id: 2, title: "A Song", artist: "Alpha", year: "2020" },
        score: 95,
        updatedAt: "2026-02-01T00:00:00.000Z",
      }),
      makeRated({
        song: { id: 3, title: "C Song", artist: "Mira", year: "1990" },
        score: 95,
        updatedAt: "2026-03-01T00:00:00.000Z",
      }),
    ];

    expect(sortRatedSongs(songs, "score").map((s) => s.song.id)).toEqual([
      2, 3, 1,
    ]);
    expect(sortRatedSongs(songs, "recent").map((s) => s.song.id)).toEqual([
      3, 2, 1,
    ]);
    expect(sortRatedSongs(songs, "title").map((s) => s.song.id)).toEqual([
      2, 1, 3,
    ]);
    expect(sortRatedSongs(songs, "artist").map((s) => s.song.id)).toEqual([
      2, 3, 1,
    ]);
    expect(sortRatedSongs(songs, "year").map((s) => s.song.id)).toEqual([
      2, 1, 3,
    ]);
  });
});

describe("getRankingSummary", () => {
  it("returns count, average score and most-rated genre", () => {
    const songs = [
      makeRated({ song: { id: 1, genre: "Pop" }, score: 80 }),
      makeRated({ song: { id: 2, genre: "Pop" }, score: 100 }),
      makeRated({ song: { id: 3, genre: "Jazz" }, score: 90 }),
    ];

    expect(getRankingSummary(songs)).toEqual({
      count: 3,
      averageScore: 90,
      topGenre: "Pop",
    });
  });

  it("handles empty input", () => {
    expect(getRankingSummary([])).toEqual({
      count: 0,
      averageScore: null,
      topGenre: null,
    });
  });
});
