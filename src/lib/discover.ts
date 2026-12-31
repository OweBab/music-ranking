import type { RatedSong } from "../types/rating.ts";

export type DiscoverCandidate = {
  title: string;
  artist: string;
  reason: string;
  score: number;
  source: "related" | "favourite";
  seedNames: string[];
  deezerTrack?: {
    id: number;
    title: string;
    artistName: string;
    preview: string;
    albumTitle: string;
    artworkUrl: string;
    link: string;
  };
};

export type SeedArtist = {
  name: string;
  score: number;
  genres: string[];
  decades: string[];
};

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(
      /\b(remaster(ed)?|deluxe|edition|version|single edit|mono|stereo|live|acoustic|anniversary|expanded|reissue|bonus track)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function songIdentity(title: string, artist: string): string {
  return `${normalizeText(artist)}::${normalizeText(title)}`;
}

export function isSameSong(
  a: { title: string; artist: string },
  b: { title: string; artist: string },
): boolean {
  return songIdentity(a.title, a.artist) === songIdentity(b.title, b.artist);
}

export function isBlockedSuggestion(
  candidate: { title: string; artist: string },
  ratedSongs: Array<{ title: string; artist: string }>,
  skippedSongs: Array<{ title: string; artist: string }>,
): boolean {
  return (
    ratedSongs.some((song) => isSameSong(song, candidate)) ||
    skippedSongs.some((song) => isSameSong(song, candidate))
  );
}

export function buildSeedArtists(ratedSongs: RatedSong[]): SeedArtist[] {
  const byArtist = new Map<
    string,
    {
      name: string;
      total: number;
      count: number;
      genres: Set<string>;
      decades: Set<string>;
    }
  >();
  for (const rated of ratedSongs) {
    const key = normalizeText(rated.song.artist);
    const existing = byArtist.get(key) ?? {
      name: rated.song.artist,
      total: 0,
      count: 0,
      genres: new Set<string>(),
      decades: new Set<string>(),
    };
    existing.total += rated.score;
    existing.count += 1;
    if (rated.song.genre.trim()) existing.genres.add(rated.song.genre);
    const year = Number.parseInt(rated.song.year, 10);
    if (Number.isFinite(year) && year > 0)
      existing.decades.add(`${Math.floor(year / 10) * 10}s`);
    byArtist.set(key, existing);
  }
  return [...byArtist.values()]
    .map((entry) => ({
      name: entry.name,
      score: entry.total / entry.count,
      genres: [...entry.genres],
      decades: [...entry.decades],
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function getPositiveSeeds(seeds: SeedArtist[]): SeedArtist[] {
  return seeds
    .filter((seed) => seed.score >= 70)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

export function getNegativeArtistNames(seeds: SeedArtist[]): Set<string> {
  return new Set(
    seeds
      .filter((seed) => seed.score <= 39)
      .map((seed) => normalizeText(seed.name)),
  );
}

export function buildReason(
  seedName: string,
  seedScore: number,
  source: "related" | "favourite",
): string {
  if (source === "favourite") {
    return `More from ${seedName}, which you scored ${Math.round(seedScore)}`;
  }
  return `Related to ${seedName}, which you scored ${Math.round(seedScore)}`;
}

export function scoreCandidate(input: {
  seedScore: number;
  seedCount: number;
  source: "related" | "favourite";
  genreMatch: boolean;
  decadeMatch: boolean;
}): number {
  const base = input.seedScore * (input.source === "favourite" ? 1.2 : 1);
  const seedBonus = Math.min(input.seedCount, 4) * 6;
  const genreBonus = input.genreMatch ? 8 : 0;
  const decadeBonus = input.decadeMatch ? 4 : 0;
  return base + seedBonus + genreBonus + decadeBonus;
}

export function titleArtistMatch(
  a: { title: string; artist: string },
  b: { title: string; artist: string },
): boolean {
  const artistA = normalizeText(a.artist);
  const artistB = normalizeText(b.artist);
  const titleA = normalizeText(a.title);
  const titleB = normalizeText(b.title);
  const artistOk =
    artistA !== "" &&
    titleA !== "" &&
    (artistA === artistB ||
      artistA.includes(artistB) ||
      artistB.includes(artistA));
  const titleOk =
    titleA === titleB || titleA.includes(titleB) || titleB.includes(titleA);
  return artistOk && titleOk;
}

export function pickBatch(
  candidates: DiscoverCandidate[],
  max = 10,
): DiscoverCandidate[] {
  const sorted = [...candidates].sort(
    (a, b) =>
      b.score - a.score ||
      a.artist.localeCompare(b.artist) ||
      a.title.localeCompare(b.title),
  );
  const picked: DiscoverCandidate[] = [];
  const artistCounts = new Map<string, number>();
  const seen = new Set<string>();

  const canAdd = (candidate: DiscoverCandidate): boolean => {
    const key = songIdentity(candidate.title, candidate.artist);
    const artistKey = normalizeText(candidate.artist);
    const count = artistCounts.get(artistKey) ?? 0;
    return !seen.has(key) && count < 2 && picked.length < max;
  };

  const add = (candidate: DiscoverCandidate): void => {
    if (!canAdd(candidate)) return;
    const key = songIdentity(candidate.title, candidate.artist);
    const artistKey = normalizeText(candidate.artist);
    seen.add(key);
    artistCounts.set(artistKey, (artistCounts.get(artistKey) ?? 0) + 1);
    picked.push(candidate);
  };

  const wildCards = sorted.filter(
    (c) => c.source === "related" && c.score < 75,
  );
  const mainPool = sorted;

  for (const candidate of mainPool) {
    if (
      picked.length >=
      max -
        Math.max(
          0,
          2 -
            picked.filter((p) => p.source === "related" && p.score < 75).length,
        )
    )
      break;
    add(candidate);
  }

  for (const candidate of wildCards) {
    if (
      picked.filter((p) => p.source === "related" && p.score < 75).length >= 2
    )
      break;
    add(candidate);
  }

  for (const candidate of sorted) {
    if (picked.length >= max) break;
    add(candidate);
  }

  return picked.slice(0, max);
}
