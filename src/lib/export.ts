import type { RankedSong } from "./ranking.ts";

export const CSV_COLUMNS = [
  "Rank",
  "Score",
  "Title",
  "Artist",
  "Album",
  "Genre",
  "Year",
  "Date rated",
  "Artwork URL",
] as const;

export function neutralizeFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(value: string | number): string {
  const stringValue = neutralizeFormula(String(value));
  if (/[",\n\r]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
}

export function formatDateRated(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(0, 10);
}

export function rankingToCsvRows(entries: RankedSong[]): string[][] {
  return entries.map((entry) => [
    String(entry.rank),
    String(entry.ratedSong.score),
    entry.ratedSong.song.title,
    entry.ratedSong.song.artist,
    entry.ratedSong.song.album,
    entry.ratedSong.song.genre,
    entry.ratedSong.song.year,
    formatDateRated(entry.ratedSong.ratedAt),
    entry.ratedSong.song.artworkUrl,
  ]);
}

export function buildCsv(entries: RankedSong[]): string {
  const rows = [
    CSV_COLUMNS as unknown as string[],
    ...rankingToCsvRows(entries),
  ];
  return `\uFEFF${rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(",")).join("\r\n")}`;
}

export function getCsvFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `music-ranking-${year}-${month}-${day}.csv`;
}

export function selectTopN<T>(items: T[], n: number): T[] {
  if (n <= 0) {
    return [];
  }
  return items.slice(0, Math.min(n, items.length));
}
