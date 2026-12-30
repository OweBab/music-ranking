import type { RatedSong } from "../types/rating.ts";

export type SortOption = "score" | "recent" | "title" | "artist" | "year";

export type RankingFilters = {
  genre: string;
  artist: string;
  decade: string;
  query: string;
};

export type RankedSong = {
  ratedSong: RatedSong;
  rank: number;
};

export const DEFAULT_FILTERS: RankingFilters = {
  genre: "all",
  artist: "all",
  decade: "all",
  query: "",
};

function compareTitle(a: RatedSong, b: RatedSong): number {
  return (
    a.song.title.localeCompare(b.song.title) ||
    a.song.artist.localeCompare(b.song.artist)
  );
}

export function compareByScore(a: RatedSong, b: RatedSong): number {
  if (b.score !== a.score) {
    return b.score - a.score;
  }
  return compareTitle(a, b);
}

export function compareByRecent(a: RatedSong, b: RatedSong): number {
  const diff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  if (diff !== 0) {
    return diff;
  }
  return compareByScore(a, b);
}

export function compareByTitle(a: RatedSong, b: RatedSong): number {
  return compareTitle(a, b) || b.score - a.score;
}

export function compareByArtist(a: RatedSong, b: RatedSong): number {
  const artist = a.song.artist.localeCompare(b.song.artist);
  if (artist !== 0) {
    return artist;
  }
  return compareTitle(a, b);
}

function yearValue(songYear: string): number {
  const parsed = Number.parseInt(songYear, 10);
  return Number.isFinite(parsed) ? parsed : -1;
}

export function compareByYear(a: RatedSong, b: RatedSong): number {
  const diff = yearValue(b.song.year) - yearValue(a.song.year);
  if (diff !== 0) {
    return diff;
  }
  return compareTitle(a, b);
}

export function sortRatedSongs(
  songs: RatedSong[],
  sort: SortOption,
): RatedSong[] {
  const copy = [...songs];
  switch (sort) {
    case "score":
      return copy.sort(compareByScore);
    case "recent":
      return copy.sort(compareByRecent);
    case "title":
      return copy.sort(compareByTitle);
    case "artist":
      return copy.sort(compareByArtist);
    case "year":
      return copy.sort(compareByYear);
  }
}

export function assignRanks(songs: RatedSong[]): RankedSong[] {
  const sorted = sortRatedSongs(songs, "score");
  let lastScore: number | null = null;
  let lastRank = 0;

  return sorted.map((ratedSong, index) => {
    const position = index + 1;
    const rank =
      lastScore !== null && ratedSong.score === lastScore ? lastRank : position;
    lastScore = ratedSong.score;
    lastRank = rank;
    return { ratedSong, rank };
  });
}

export function getDecade(year: string): string | null {
  const parsed = Number.parseInt(year, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  const decade = Math.floor(parsed / 10) * 10;
  return `${decade}s`;
}

export function matchesFilters(
  ratedSong: RatedSong,
  filters: RankingFilters,
): boolean {
  const { song } = ratedSong;
  if (filters.genre !== "all" && song.genre !== filters.genre) {
    return false;
  }
  if (filters.artist !== "all" && song.artist !== filters.artist) {
    return false;
  }
  if (filters.decade !== "all" && getDecade(song.year) !== filters.decade) {
    return false;
  }
  if (filters.query.trim() !== "") {
    const needle = filters.query.trim().toLowerCase();
    const haystack = [
      song.title,
      song.artist,
      song.album,
      song.genre,
      song.year,
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(needle)) {
      return false;
    }
  }
  return true;
}

export function filterRatedSongs(
  songs: RatedSong[],
  filters: RankingFilters,
): RatedSong[] {
  return songs.filter((song) => matchesFilters(song, filters));
}

export function hasActiveFilters(filters: RankingFilters): boolean {
  return (
    filters.genre !== "all" ||
    filters.artist !== "all" ||
    filters.decade !== "all" ||
    filters.query.trim() !== ""
  );
}

export function isDefaultView(
  filters: RankingFilters,
  sort: SortOption,
): boolean {
  return sort === "score" && !hasActiveFilters(filters);
}

export function getFilterOptions(songs: RatedSong[]): {
  genres: string[];
  artists: string[];
  decades: string[];
} {
  const genres = [
    ...new Set(songs.map((s) => s.song.genre).filter((v) => v.trim() !== "")),
  ].sort((a, b) => a.localeCompare(b));
  const artists = [
    ...new Set(songs.map((s) => s.song.artist).filter((v) => v.trim() !== "")),
  ].sort((a, b) => a.localeCompare(b));
  const decades = [
    ...new Set(
      songs
        .map((s) => getDecade(s.song.year))
        .filter((v): v is string => v !== null),
    ),
  ].sort((a, b) => b.localeCompare(a));
  return { genres, artists, decades };
}

export type RankingSummary = {
  count: number;
  averageScore: number | null;
  topGenre: string | null;
};

export function getRankingSummary(songs: RatedSong[]): RankingSummary {
  if (songs.length === 0) {
    return { count: 0, averageScore: null, topGenre: null };
  }

  const total = songs.reduce((sum, song) => sum + song.score, 0);
  const averageScore = total / songs.length;

  const genreCounts = new Map<string, number>();
  for (const song of songs) {
    const genre = song.song.genre.trim();
    if (!genre) {
      continue;
    }
    genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
  }

  let topGenre: string | null = null;
  let topCount = 0;
  for (const [genre, count] of genreCounts.entries()) {
    if (
      count > topCount ||
      (count === topCount &&
        topGenre !== null &&
        genre.localeCompare(topGenre) < 0)
    ) {
      topGenre = genre;
      topCount = count;
    }
  }

  return { count: songs.length, averageScore, topGenre };
}
