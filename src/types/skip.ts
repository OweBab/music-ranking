export type SkipEntry = {
  songId: number;
  title: string;
  artist: string;
  skippedAt: string;
};

export type SkipStore = {
  version: 1;
  skips: Record<string, SkipEntry>;
};
