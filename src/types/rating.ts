import type { Song } from "./song.ts";

export type RatedSong = {
  song: Song;
  score: number;
  ratedAt: string;
  updatedAt: string;
};

export type RatingsStore = {
  version: 1;
  ratings: Record<string, RatedSong>;
};
