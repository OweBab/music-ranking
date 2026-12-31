import { useEffect, useRef, useState } from "react";
import SongRow from "./components/SongRow.tsx";
import RankingRow from "./components/RankingRow.tsx";
import ExportPanel from "./components/ExportPanel.tsx";
import RatingControl from "./components/RatingControl.tsx";
import ScaleView from "./components/ScaleView.tsx";
import NowPlayingBar from "./components/NowPlayingBar.tsx";
import { normalizeQuery, searchSongs } from "./lib/itunes.ts";
import {
  createEmptyStore,
  loadRatings,
  removeRating,
  restoreBackup,
  saveRatingsStore,
  upsertRating,
  type LoadRatingsResult,
} from "./lib/ratings.ts";
import {
  addSkip,
  createEmptySkipStore,
  loadSkips,
  mergeSkipStores,
  saveSkips,
} from "./lib/skips.ts";
import { createBackupPayload, parseBackupPayload } from "./lib/backup.ts";
import {
  buildReason,
  buildSeedArtists,
  getNegativeArtistNames,
  getPositiveSeeds,
  isBlockedSuggestion,
  pickBatch,
  scoreCandidate,
  type DiscoverCandidate,
} from "./lib/discover.ts";
import {
  getArtistRelated,
  getArtistTopTracks,
  searchArtist,
  getTrack,
  deezerTrackToSong,
  isDeezerSongId,
  deezerIdFromSongId,
} from "./lib/deezer.ts";
import type { DeezerTrack } from "./lib/deezer.ts";

import {
  DEFAULT_FILTERS,
  assignRanks,
  filterRatedSongs,
  getFilterOptions,
  getRankingSummary,
  hasActiveFilters,
  isDefaultView,
  sortRatedSongs,
  type RankingFilters,
  type SortOption,
} from "./lib/ranking.ts";
import type { RatedSong, RatingsStore } from "./types/rating.ts";
import type { SkipStore } from "./types/skip.ts";
import type { Song } from "./types/song.ts";

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; songs: Song[]; term: string }
  | { status: "error"; message: string; term: string };

type Tab = "search" | "ranking" | "discover";

type DiscoverSuggestion = {
  song: Song;
  reason: string;
};

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 500;

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function formatAverage(value: number | null): string {
  if (value === null) {
    return "n/a";
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function App() {
  const [query, setQuery] = useState("");
  const [searchState, setSearchState] = useState<SearchState>({
    status: "idle",
  });
  const [activeSongId, setActiveSongId] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [requestVersion, setRequestVersion] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>("search");
  const [ratingsStore, setRatingsStore] =
    useState<RatingsStore>(createEmptyStore());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [lastRemoved, setLastRemoved] = useState<RatedSong | null>(null);
  const [lastScoreChange, setLastScoreChange] = useState<{
    songId: number;
    previousScore: number;
    title: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<RankingFilters>(DEFAULT_FILTERS);
  const [sortOption, setSortOption] = useState<SortOption>("score");
  const [exportOpen, setExportOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rankingView, setRankingView] = useState<"scale" | "list">("scale");
  const [selectedSongId, setSelectedSongId] = useState<number | null>(null);
  const [skipStore, setSkipStore] = useState<SkipStore>(createEmptySkipStore());
  const [discoverState, setDiscoverState] = useState<{
    status: "idle" | "loading" | "ready" | "error";
    suggestions: DiscoverSuggestion[];
    message: string | null;
    progress: string | null;
    details: string | null;
  }>({ status: "idle", suggestions: [], message: null, progress: null, details: null });
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return localStorage.getItem("music-ranking.seen-intro") !== "1";
    } catch {
      return false;
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeSongIdRef = useRef<number | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const loaded: LoadRatingsResult = loadRatings();
    if (loaded.ok) {
      setRatingsStore(loaded.store);
      setStorageBlocked(false);
      setStorageError(null);
    } else {
      setStorageBlocked(true);
      setStorageError(
        `${loaded.error} A copy was kept${loaded.copyKey ? ` (${loaded.copyKey}).` : "."}`,
      );
      setRatingsStore(createEmptyStore());
    }
    setSkipStore(loadSkips());
  }, []);

  useEffect(() => {
    activeSongIdRef.current = activeSongId;
  }, [activeSongId]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "metadata";
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      if (!audio.duration || Number.isNaN(audio.duration)) {
        setProgress(0);
        return;
      }
      setProgress(audio.currentTime / audio.duration);
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setProgress(0);
      setActiveSongId(null);
    };

    const handlePause = () => {
      if (activeSongIdRef.current !== null) {
        setIsPlaying(false);
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
    };

    const handleError = () => {
      if (activeSongIdRef.current !== null) {
        setIsPlaying(false);
        setProgress(0);
      }
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("error", handleError);

    return () => {
      audio.pause();
      audio.src = "";
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("error", handleError);
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setSearchState({ status: "idle" });
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setSearchState({ status: "loading" });
      try {
        const songs = await searchSongs(trimmed, controller.signal);
        setSearchState({
          status: "success",
          songs,
          term: normalizeQuery(trimmed),
        });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const message =
          error instanceof Error ? error.message : "Search failed.";
        setSearchState({
          status: "error",
          message,
          term: normalizeQuery(trimmed),
        });
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, requestVersion]);

  const stopPlayback = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = "";
      audio.currentTime = 0;
    }
    setActiveSongId(null);
    setIsPlaying(false);
    setProgress(0);
  };

  const handleTogglePlay = async (song: Song) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (activeSongId === song.id) {
      if (audio.paused) {
        try {
          await audio.play();
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Playback blocked";
          setIsPlaying(false);
          setNotice(`Preview could not play. (${reason})`);
        }
      } else {
        audio.pause();
      }
      return;
    }

    let previewUrl = song.previewUrl;
    if (isDeezerSongId(song.id)) {
      try {
        const fresh = await getTrack(deezerIdFromSongId(song.id));
        if (fresh?.preview) previewUrl = fresh.preview;
      } catch {
        // fall back to existing previewUrl
      }
    }
    if (!previewUrl) {
      setNotice("No preview is available for this song.");
      return;
    }

    audio.pause();
    audio.src = previewUrl;
    audio.currentTime = 0;
    if (typeof audio.load === "function") audio.load();
    setActiveSongId(song.id);
    setProgress(0);
    setIsPlaying(false);
    setNotice(null);

    try {
      await audio.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      const reason = error instanceof Error ? error.message : "Playback blocked";
      setIsPlaying(false);
      setNotice(`Preview could not play. (${reason})`);
    }
  };

  const switchTab = (tab: Tab) => {
    if (tab === activeTab) {
      return;
    }
    stopPlayback();
    setActiveTab(tab);
    setNotice(null);
    setRestoreNotice(null);
    setExportOpen(false);
  };

  const retry = () => {
    setRequestVersion((value) => value + 1);
  };

  const handleSaveScore = (
    song: Song,
    score: number,
  ): { ok: true } | { ok: false; error: string } => {
    if (storageBlocked) {
      return {
        ok: false,
        error:
          "Saving is unavailable because the existing ratings data could not be read.",
      };
    }

    const previous = ratingsStore.ratings[String(song.id)];
    const result = upsertRating(ratingsStore, song, score);
    if (!result.ok) {
      return result;
    }

    setRatingsStore(result.store);
    setLastRemoved(null);
    if (previous && previous.score !== score) {
      setLastScoreChange({
        songId: song.id,
        previousScore: previous.score,
        title: song.title,
      });
      setNotice(`Updated "${song.title}" to ${score}.`);
    } else {
      setLastScoreChange(null);
      setNotice(null);
    }
    setDiscoverState((prev) => ({
      ...prev,
      suggestions: prev.suggestions.filter((s) => s.song.id !== song.id),
    }));
    return { ok: true };
  };

  const handleRemoveScore = (
    songId: number,
  ): { ok: true } | { ok: false; error: string } => {
    if (storageBlocked) {
      return {
        ok: false,
        error:
          "Saving is unavailable because the existing ratings data could not be read.",
      };
    }

    const existing = ratingsStore.ratings[String(songId)];
    if (!existing) {
      return { ok: true };
    }

    const result = removeRating(ratingsStore, songId);
    if (!result.ok) {
      return result;
    }

    setRatingsStore(result.store);
    setLastRemoved(existing);
    setLastScoreChange(null);
    setNotice(`Removed "${existing.song.title}".`);
    return { ok: true };
  };

  const handleUndo = (): void => {
    if (storageBlocked) return;
    if (lastRemoved) {
      const nextStore: RatingsStore = {
        version: 1,
        ratings: {
          ...ratingsStore.ratings,
          [String(lastRemoved.song.id)]: lastRemoved,
        },
      };
      const result = saveRatingsStore(nextStore);
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      setRatingsStore(result.store);
      setNotice(`Restored "${lastRemoved.song.title}".`);
      setLastRemoved(null);
      return;
    }
    if (lastScoreChange) {
      const existing = ratingsStore.ratings[String(lastScoreChange.songId)];
      if (!existing) return;
      const nextStore: RatingsStore = {
        version: 1,
        ratings: {
          ...ratingsStore.ratings,
          [String(lastScoreChange.songId)]: {
            ...existing,
            score: lastScoreChange.previousScore,
            updatedAt: new Date().toISOString(),
          },
        },
      };
      const result = saveRatingsStore(nextStore);
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      setRatingsStore(result.store);
      setNotice(
        `Restored "${lastScoreChange.title}" to ${lastScoreChange.previousScore}.`,
      );
      setLastScoreChange(null);
    }
  };

  const handleDownloadBackup = () => {
    downloadJson(
      "music-ranking-backup.json",
      createBackupPayload(ratingsStore, skipStore),
    );
  };

  const handleRestoreClick = () => {
    restoreInputRef.current?.click();
  };

  const handleGenerateDiscover = async () => {
    const rated = Object.values(ratingsStore.ratings);
    if (rated.length < 5) {
      setDiscoverState({ status: "idle", suggestions: [], message: "Rate at least 5 songs to get suggestions.", progress: null, details: null });
      return;
    }

    const deadline = Date.now() + 30000;
    const timedOut = () => Date.now() > deadline;

    setDiscoverState({ status: "loading", suggestions: [], message: null, progress: "Finding artists...", details: null });

    try {
      const seeds = buildSeedArtists(rated);
      const positiveSeeds = getPositiveSeeds(seeds).slice(0, 8);
      const negativeArtists = getNegativeArtistNames(seeds);
      const ratedNames = rated.map((r) => ({ title: r.song.title, artist: r.song.artist }));
      const skippedNames = Object.values(skipStore.skips).map((s) => ({ title: s.title, artist: s.artist }));

      const candidates: DiscoverCandidate[] = [];
      const seenCandidateKeys = new Set<string>();
      let deezerRequestFailed = false;
      let deezerFailureReason: string | null = null;
      let totalFetched = 0;
      let filteredDuplicate = 0;
      let filteredNegative = 0;
      let filteredBlocked = 0;

      const addTrackCandidate = (track: DeezerTrack, source: "favourite" | "related", seedName: string, seedScore: number) => {
        totalFetched += 1;
        const key = `${track.artistName.toLowerCase()}::${track.title.toLowerCase()}`;
        if (seenCandidateKeys.has(key)) { filteredDuplicate += 1; return; }
        if (negativeArtists.has(track.artistName.toLowerCase().trim())) { filteredNegative += 1; return; }
        if (isBlockedSuggestion({ title: track.title, artist: track.artistName }, ratedNames, skippedNames)) { filteredBlocked += 1; return; }
        seenCandidateKeys.add(key);
        candidates.push({
          title: track.title,
          artist: track.artistName,
          reason: buildReason(seedName, seedScore, source),
          score: scoreCandidate({ seedScore, seedCount: 1, source, genreMatch: false, decadeMatch: false }),
          source,
          seedNames: [seedName],
          deezerTrack: track,
        });
      };

      const logs: Array<Record<string, unknown>> = [];
      const detailLines: string[] = [];

      for (const seed of positiveSeeds) {
        if (timedOut()) break;
        const log: Record<string, unknown> = { seed: seed.name, seedScore: seed.score };
        try {
          setDiscoverState((prev) => ({ ...prev, progress: `Finding artists like ${seed.name}...` }));
          const artist = await searchArtist(seed.name);
          log.artistMatch = artist ? { id: artist.id, name: artist.name } : null;
          if (!artist) {
            detailLines.push(`Artist "${seed.name}": no Deezer match found (search returned empty or no close match).`);
            logs.push(log);
            continue;
          }
          detailLines.push(`Artist "${seed.name}": matched Deezer "${artist.name}" (id ${artist.id}).`);
          if (timedOut()) { logs.push(log); break; }
          setDiscoverState((prev) => ({ ...prev, progress: `Checking ${artist.name}...` }));

          const [relatedResult, topResult] = await Promise.allSettled([
            getArtistRelated(artist.id, 10),
            getArtistTopTracks(artist.id, 20),
          ]);
          const related = relatedResult.status === "fulfilled" ? relatedResult.value : [];
          const topTracks = topResult.status === "fulfilled" ? topResult.value : [];
          log.relatedCount = related.length;
          log.topTrackCount = topTracks.length;
          if (relatedResult.status === "rejected") {
            const msg = relatedResult.reason instanceof Error ? relatedResult.reason.message : String(relatedResult.reason);
            detailLines.push(`  related for "${artist.name}": ERROR ${msg}`);
            deezerFailureReason = msg;
          } else {
            detailLines.push(`  related for "${artist.name}": ${related.length} artists`);
          }
          if (topResult.status === "rejected") {
            const msg = topResult.reason instanceof Error ? topResult.reason.message : String(topResult.reason);
            detailLines.push(`  top tracks for "${artist.name}": ERROR ${msg}`);
            deezerFailureReason = msg;
          } else {
            detailLines.push(`  top tracks for "${artist.name}": ${topTracks.length} tracks`);
          }
          if (relatedResult.status === "rejected" && topResult.status === "rejected") {
            deezerRequestFailed = true;
          }

          for (const track of topTracks) addTrackCandidate(track, "favourite", seed.name, seed.score);

          // widen: include more related artists/tracks when needed
          const relatedLimit = candidates.length < 20 ? 6 : 4;
          for (const relatedArtist of related.slice(0, relatedLimit)) {
            if (timedOut()) break;
            if (negativeArtists.has(relatedArtist.name.toLowerCase().trim())) continue;
            try {
              const relatedTracks = await getArtistTopTracks(relatedArtist.id, 10);
              log[`related_${relatedArtist.id}_tracks`] = relatedTracks.length;
              for (const track of relatedTracks.slice(0, 6)) addTrackCandidate(track, "related", seed.name, seed.score);
            } catch (err) {
              deezerRequestFailed = deezerRequestFailed || candidates.length === 0;
              deezerFailureReason = err instanceof Error ? err.message : "request failed";
              log[`related_${relatedArtist.id}_error`] = deezerFailureReason;
            }
          }
          logs.push(log);
        } catch (err) {
          deezerRequestFailed = true;
          deezerFailureReason = err instanceof Error ? err.message : "request failed";
          log.error = deezerFailureReason;
          detailLines.push(`Artist "${seed.name}": ERROR ${deezerFailureReason}`);
          logs.push(log);
          console.warn("[discover] seed failed", log);
        }
      }

      const details = detailLines.join("\n") + `\nSummary: fetched=${totalFetched}, candidates=${candidates.length}, filtered_blocked=${filteredBlocked}, filtered_duplicate=${filteredDuplicate}, filtered_negative=${filteredNegative}, deezerFailed=${deezerRequestFailed}, reason=${deezerFailureReason ?? "none"}`;
      console.info("[discover] summary", { seeds: positiveSeeds.length, totalFetched, candidates: candidates.length, filteredDuplicate, filteredNegative, filteredBlocked, deezerRequestFailed, deezerFailureReason, logs, details });

      if (candidates.length === 0) {
        const reason = deezerRequestFailed
          ? `Deezer request failed. ${deezerFailureReason ?? "Check your connection and try again."}`
          : `No candidate songs were found from your ratings. (Fetched ${totalFetched}, filtered: ${filteredBlocked} already rated/skipped, ${filteredDuplicate} duplicates, ${filteredNegative} disliked artists.)`;
        setDiscoverState({
          status: "error",
          suggestions: [],
          message: `Could not build suggestions. ${reason}`,
          progress: null,
          details,
        });
        return;
      }

      // widen if we got very few: already gathered as much as we could above
      const picked = pickBatch(candidates, 20).slice(0, 10);
      const suggestions: DiscoverSuggestion[] = picked
        .map((c) => {
          const track = c.deezerTrack as DeezerTrack | undefined;
          if (!track) return null;
          const song = deezerTrackToSong(track);
          if (isBlockedSuggestion(song, ratedNames, skippedNames)) return null;
          return { song, reason: c.reason };
        })
        .filter((s): s is DiscoverSuggestion => s !== null);

      // dedupe by normalized title+artist and by id
      const seen = new Set<string>();
      const deduped: DiscoverSuggestion[] = [];
      for (const s of suggestions) {
        const k = `${s.song.artist.toLowerCase().trim()}::${s.song.title.toLowerCase().trim()}`;
        if (seen.has(k) || seen.has(String(s.song.id))) continue;
        seen.add(k); seen.add(String(s.song.id));
        deduped.push(s);
      }

      if (deduped.length === 0) {
        setDiscoverState({
          status: "error",
          suggestions: [],
          message: `Could not build suggestions. Everything was filtered out. (Fetched ${totalFetched}, filtered: ${filteredBlocked} already rated/skipped, ${filteredDuplicate} duplicates, ${filteredNegative} disliked artists.)`,
          progress: null,
          details,
        });
        return;
      }

      const msg = deezerRequestFailed
        ? `Some Deezer requests failed (${deezerFailureReason ?? "network error"}). Showing available suggestions.`
        : (timedOut() ? "Stopped after 30 seconds. Showing available suggestions." : null);

      setDiscoverState({ status: "ready", suggestions: deduped, message: msg, progress: null, details: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load suggestions.";
      setDiscoverState((prev) => ({
        status: prev.suggestions.length > 0 ? "ready" : "error",
        suggestions: prev.suggestions,
        message: prev.suggestions.length > 0 ? `Showing ${prev.suggestions.length} suggestions. ${message}` : `Could not load suggestions. ${message}`,
        progress: null,
        details: prev.details ?? message,
      }));
    }
  };

  const handleSkipSuggestion = (song: Song) => {
    if (storageBlocked) {
      setNotice(
        "Saving is unavailable because the existing ratings data could not be read.",
      );
      return;
    }
    const result = addSkip(skipStore, song);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setSkipStore(result.store);
    setDiscoverState((prev) => ({
      ...prev,
      suggestions: prev.suggestions.filter((s) => s.song.id !== song.id),
    }));
  };

  const handleRestoreFile = async (file: File | null) => {
    if (!file) {
      return;
    }
    setRestoreNotice(null);
    setNotice(null);

    if (storageBlocked) {
      setRestoreNotice(
        "Restore is unavailable because the existing ratings data could not be read.",
      );
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseBackupPayload(text);
      if (!parsed.ok) {
        setRestoreNotice(parsed.error);
        return;
      }
      const result = restoreBackup(
        ratingsStore,
        JSON.stringify(parsed.ratings),
      );
      if (!result.ok) {
        setRestoreNotice(result.error);
        return;
      }
      const mergedSkips = mergeSkipStores(skipStore, parsed.skips);
      const savedSkips = saveSkips(mergedSkips);
      if (!savedSkips.ok) {
        setRestoreNotice(savedSkips.error);
        return;
      }
      setRatingsStore(result.store);
      setSkipStore(savedSkips.store);
      setLastRemoved(null);
      setRestoreNotice(
        `Backup restored: ${result.added} added, ${result.updated} updated, ${result.skipped} unchanged.`,
      );
    } catch {
      setRestoreNotice("Could not read the selected file.");
    }
  };

  const trimmed = query.trim();
  const showIdle = trimmed.length < MIN_QUERY_LENGTH;
  const allRatedSongs = Object.values(ratingsStore.ratings);
  const overallRanked = assignRanks(allRatedSongs);
  const filterOptions = getFilterOptions(allRatedSongs);
  const defaultView = isDefaultView(filters, sortOption);
  const filteredOverall = overallRanked.filter(
    (entry) => filterRatedSongs([entry.ratedSong], filters).length > 0,
  );
  const displayedRanking = (() => {
    if (sortOption === "score") {
      return filteredOverall;
    }
    const rankBySongId = new Map(
      overallRanked.map((entry) => [entry.ratedSong.song.id, entry.rank]),
    );
    return sortRatedSongs(
      filteredOverall.map((entry) => entry.ratedSong),
      sortOption,
    ).map((ratedSong) => ({
      ratedSong,
      rank: rankBySongId.get(ratedSong.song.id) ?? 0,
    }));
  })();
  const rankingSummary = getRankingSummary(allRatedSongs);
  const ratedCount = allRatedSongs.length;
  const filteredCount = filteredOverall.length;
  const filtersActive = hasActiveFilters(filters);
  const activeSongResolved = (() => {
    if (activeSongId === null) return null;
    const rated = allRatedSongs.find((r) => r.song.id === activeSongId)?.song;
    if (rated) return rated;
    if (searchState.status === "success")
      return searchState.songs.find((s) => s.id === activeSongId) ?? null;
    const discover = discoverState.suggestions.find(
      (s) => s.song.id === activeSongId,
    )?.song;
    return discover ?? null;
  })();
  const selectedRated =
    selectedSongId !== null
      ? (ratingsStore.ratings[String(selectedSongId)] ?? null)
      : null;

  return (
    <div className="app">
      <header className="top-bar">
        <div className="top-bar-inner top-bar-inner-main">
          <div className="app-brand">
            <img
              src={import.meta.env.BASE_URL + "logo.svg"}
              alt=""
              className="app-logo"
              width="32"
              height="32"
            />
            <p className="app-name">Music ranking</p>
          </div>

          <div className="tabs" role="tablist" aria-label="Views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "search"}
              className={`tab-button${activeTab === "search" ? " is-selected" : ""}`}
              onClick={() => switchTab("search")}
            >
              Search
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ranking"}
              className={`tab-button${activeTab === "ranking" ? " is-selected" : ""}`}
              onClick={() => switchTab("ranking")}
            >
              Ranking <span className="tab-count">({ratedCount})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "discover"}
              className={`tab-button${activeTab === "discover" ? " is-selected" : ""}`}
              onClick={() => switchTab("discover")}
            >
              Discover
            </button>
          </div>
        </div>
      </header>

      <main className="content">
        {showIntro ? (
          <div className="intro-note" role="status">
            <p className="intro-note-text">
              Search for songs, rate them from 1 to 100, and build your personal ranking. Scores are saved only on this device.
            </p>
            <button
              type="button"
              className="small-button small-button-quiet"
              onClick={() => {
                try { localStorage.setItem("music-ranking.seen-intro", "1"); } catch { /* ignore */ }
                setShowIntro(false);
              }}
            >
              Got it
            </button>
          </div>
        ) : null}
        {storageError ? (
          <div
            className="state-block state-block-error storage-error"
            role="alert"
          >
            <p className="state-title">Saved ratings could not be read.</p>
            <p className="state-note">{storageError}</p>
          </div>
        ) : null}

        {notice ? (
          <div className="inline-notice" role="status" aria-live="polite">
            <p className="inline-notice-text">{notice}</p>
            {lastRemoved || lastScoreChange ? (
              <button
                type="button"
                className="small-button small-button-muted"
                onClick={handleUndo}
              >
                Undo
              </button>
            ) : null}
          </div>
        ) : null}

        {activeTab === "search" ? (
          <div aria-live="polite">
            <div className="search-page-header">
              <label className="search-label" htmlFor="song-search">
                Search
              </label>
              <div className="search-input-wrap search-input-wrap-page">
                <input
                  ref={inputRef}
                  id="song-search"
                  className="search-input"
                  type="search"
                  name="search"
                  placeholder="Search songs or artists"
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
            </div>

            {showIdle && (
              <div className="state-block">
                <p className="state-title">Search for a song to begin.</p>
                <p className="state-note">Type at least two characters.</p>
              </div>
            )}

            {!showIdle && searchState.status === "loading" && (
              <div className="state-block">
                <p className="state-title">Searching.</p>
              </div>
            )}

            {!showIdle && searchState.status === "error" && (
              <div className="state-block state-block-error" role="alert">
                <p className="state-title">Could not load results.</p>
                <p className="state-note">{searchState.message}</p>
                <button type="button" className="retry-button" onClick={retry}>
                  Try again
                </button>
              </div>
            )}

            {!showIdle &&
              searchState.status === "success" &&
              searchState.songs.length === 0 && (
                <div className="state-block">
                  <p className="state-title">
                    No results for "{searchState.term}".
                  </p>
                  <p className="state-note">Try a different song or artist.</p>
                </div>
              )}

            {!showIdle &&
              searchState.status === "success" &&
              searchState.songs.length > 0 && (
                <div className="results">
                  <div className="results-header">
                    <p className="results-count">
                      {searchState.songs.length}{" "}
                      {searchState.songs.length === 1 ? "result" : "results"}
                    </p>
                  </div>
                  <ul className="song-list" aria-label="Search results">
                    {searchState.songs.map((song) => (
                      <SongRow
                        key={song.id}
                        song={song}
                        ratedSong={ratingsStore.ratings[String(song.id)]}
                        isActive={activeSongId === song.id}
                        isPlaying={activeSongId === song.id && isPlaying}
                        progress={activeSongId === song.id ? progress : 0}
                        onTogglePlay={(nextSong) => {
                          void handleTogglePlay(nextSong);
                        }}
                        onSaveScore={handleSaveScore}
                        onRemoveScore={handleRemoveScore}
                        storageBlocked={storageBlocked}
                      />
                    ))}
                  </ul>
                </div>
              )}
          </div>
        ) : activeTab === "ranking" ? (
          <div aria-live="polite">
            {restoreNotice ? (
              <p className="inline-notice-text restore-notice" role="status">
                {restoreNotice}
              </p>
            ) : null}
            {ratedCount === 0 ? (
              <div className="state-block">
                <p className="state-title">No rated songs yet.</p>
                <button
                  type="button"
                  className="retry-button"
                  onClick={() => switchTab("search")}
                >
                  Go to search
                </button>
              </div>
            ) : (
              <div className="results">
                <div className="results-header ranking-header">
                  <p className="ranking-summary">
                    {rankingSummary.count}{" "}
                    {rankingSummary.count === 1 ? "song" : "songs"} rated
                    <span className="summary-sep" aria-hidden="true">
                      /
                    </span>
                    Average {formatAverage(rankingSummary.averageScore)}
                    <span className="summary-sep" aria-hidden="true">
                      /
                    </span>
                    Most rated genre: {rankingSummary.topGenre ?? "None"}
                  </p>
                </div>

                <div className="ranking-controls-wrap">
                  <button
                    type="button"
                    className="small-button filters-toggle"
                    onClick={() => setFiltersOpen((value) => !value)}
                    aria-expanded={filtersOpen}
                    aria-controls="ranking-filters"
                  >
                    {filtersOpen ? "Hide filters" : "Filters"}
                  </button>
                  <div
                    id="ranking-filters"
                    className={`ranking-controls${filtersOpen ? " is-open" : ""}`}
                  >
                    <label className="filter-field">
                      <span className="filter-label">Genre</span>
                      <select
                        className="filter-select"
                        value={filters.genre}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, genre: e.target.value }))
                        }
                      >
                        <option value="all">All genres</option>
                        {filterOptions.genres.map((genre) => (
                          <option key={genre} value={genre}>
                            {genre}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="filter-field">
                      <span className="filter-label">Artist</span>
                      <select
                        className="filter-select"
                        value={filters.artist}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, artist: e.target.value }))
                        }
                      >
                        <option value="all">All artists</option>
                        {filterOptions.artists.map((artist) => (
                          <option key={artist} value={artist}>
                            {artist}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="filter-field">
                      <span className="filter-label">Decade</span>
                      <select
                        className="filter-select"
                        value={filters.decade}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, decade: e.target.value }))
                        }
                      >
                        <option value="all">All decades</option>
                        {filterOptions.decades.map((decade) => (
                          <option key={decade} value={decade}>
                            {decade}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="filter-field">
                      <span className="filter-label">Sort</span>
                      <select
                        className="filter-select"
                        value={sortOption}
                        onChange={(e) =>
                          setSortOption(e.target.value as SortOption)
                        }
                      >
                        <option value="score">Score</option>
                        <option value="recent">Recently rated</option>
                        <option value="title">Title</option>
                        <option value="artist">Artist</option>
                        <option value="year">Year</option>
                      </select>
                    </label>
                    <label className="filter-field filter-field-search">
                      <span className="filter-label">Search within rated</span>
                      <input
                        className="filter-input"
                        type="search"
                        value={filters.query}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, query: e.target.value }))
                        }
                        placeholder="Title, artist, album"
                      />
                    </label>
                  </div>
                </div>

                <div className="ranking-meta-row">
                  {filtersActive ? (
                    <p className="results-count">
                      {filteredCount} of {ratedCount} songs
                    </p>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                  <div className="ranking-meta-actions">
                    {filtersActive ? (
                      <button
                        type="button"
                        className="small-button small-button-muted"
                        onClick={() => setFilters(DEFAULT_FILTERS)}
                      >
                        Clear filters
                      </button>
                    ) : null}
                    <div
                      className="view-toggle"
                      role="group"
                      aria-label="Ranking view"
                    >
                      <button
                        type="button"
                        className={`small-button${rankingView === "scale" ? " is-selected" : ""}`}
                        aria-pressed={rankingView === "scale"}
                        onClick={() => setRankingView("scale")}
                      >
                        Scale
                      </button>
                      <button
                        type="button"
                        className={`small-button${rankingView === "list" ? " is-selected" : ""}`}
                        aria-pressed={rankingView === "list"}
                        onClick={() => setRankingView("list")}
                      >
                        List
                      </button>
                    </div>
                    <button
                      type="button"
                      className="small-button"
                      onClick={() => setExportOpen((value) => !value)}
                      aria-expanded={exportOpen}
                      aria-controls="export-panel"
                    >
                      Export
                    </button>
                  </div>
                </div>

                {exportOpen ? (
                  <div id="export-panel">
                    <ExportPanel
                      overallRanked={overallRanked}
                      displayedRanking={displayedRanking}
                      filtersActive={filtersActive}
                      onClose={() => setExportOpen(false)}
                    />
                  </div>
                ) : null}

                {displayedRanking.length === 0 ? (
                  <div className="state-block">
                    <p className="state-title">No songs match these filters.</p>
                  </div>
                ) : rankingView === "scale" ? (
                  <div className="scale-layout">
                    <div className="scale-layout-main">
                      <ScaleView
                        entries={displayedRanking.map((e) => ({
                          song: e.ratedSong.song,
                          score: e.ratedSong.score,
                        }))}
                        selectedSongId={selectedSongId}
                        onSelect={(id) => setSelectedSongId(id)}
                        onSaveScore={handleSaveScore}
                      />
                    </div>
                    {selectedRated ? (
                      <aside className="scale-panel" aria-label="Selected song">
                        <div className="scale-panel-header">
                          <p className="scale-panel-label">Selected</p>
                          <button
                            type="button"
                            className="small-button small-button-quiet"
                            onClick={() => setSelectedSongId(null)}
                          >
                            Close
                          </button>
                        </div>
                        {selectedRated.song.artworkUrl ? (
                          <img
                            className="scale-panel-art"
                            src={selectedRated.song.artworkUrl}
                            alt=""
                          />
                        ) : (
                          <div
                            className="scale-panel-art scale-panel-art-empty"
                            aria-hidden="true"
                          />
                        )}
                        <p className="scale-panel-title">
                          {selectedRated.song.title}
                        </p>
                        <p className="scale-panel-artist">
                          {selectedRated.song.artist}
                        </p>
                        <p className="song-details scale-panel-details">
                          <span>{selectedRated.song.album}</span>
                          {selectedRated.song.genre ? (
                            <span
                              className="song-detail-sep"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                          ) : null}
                          {selectedRated.song.genre ? (
                            <span>{selectedRated.song.genre}</span>
                          ) : null}
                          <span className="song-detail-sep" aria-hidden="true">
                            ·
                          </span>
                          <span>
                            {selectedRated.song.year || "Unknown year"}
                          </span>
                        </p>
                        <div className="scale-panel-actions">
                          <button
                            type="button"
                            className="preview-button"
                            onClick={() => {
                              void handleTogglePlay(selectedRated.song);
                            }}
                            disabled={!selectedRated.song.previewUrl}
                            aria-label={
                              !selectedRated.song.previewUrl
                                ? "Preview unavailable"
                                : activeSongId === selectedRated.song.id &&
                                    isPlaying
                                  ? `Pause preview for ${selectedRated.song.title}`
                                  : `Play preview for ${selectedRated.song.title}`
                            }
                            title={
                              selectedRated.song.previewUrl
                                ? undefined
                                : "No preview available for this track"
                            }
                          >
                            <span
                              className="preview-button-icon"
                              aria-hidden="true"
                            >
                              {activeSongId === selectedRated.song.id &&
                              isPlaying
                                ? "II"
                                : "▶"}
                            </span>
                            <span className="preview-button-text">
                              {!selectedRated.song.previewUrl
                                ? "No preview"
                                : activeSongId === selectedRated.song.id &&
                                    isPlaying
                                  ? "Pause"
                                  : "Play"}
                            </span>
                          </button>
                          <RatingControl
                            songTitle={selectedRated.song.title}
                            score={selectedRated.score}
                            storageBlocked={storageBlocked}
                            onSave={(score) =>
                              handleSaveScore(selectedRated.song, score)
                            }
                            onRemove={() =>
                              handleRemoveScore(selectedRated.song.id)
                            }
                          />
                        </div>
                      </aside>
                    ) : null}
                  </div>
                ) : defaultView ? (
                  <div className="ranking-list">
                    <ol className="feature-list" aria-label="Top ranked songs">
                      {displayedRanking.slice(0, 3).map((entry, index) => (
                        <RankingRow
                          key={entry.ratedSong.song.id}
                          rank={entry.rank}
                          ratedSong={entry.ratedSong}
                          isActive={activeSongId === entry.ratedSong.song.id}
                          isPlaying={
                            activeSongId === entry.ratedSong.song.id &&
                            isPlaying
                          }
                          progress={
                            activeSongId === entry.ratedSong.song.id
                              ? progress
                              : 0
                          }
                          variant="feature"
                          lead={index === 0}
                          onTogglePlay={(nextSong) => {
                            void handleTogglePlay(nextSong);
                          }}
                          onSaveScore={handleSaveScore}
                          onRemoveScore={handleRemoveScore}
                          storageBlocked={storageBlocked}
                        />
                      ))}
                    </ol>
                    {displayedRanking.length > 3 ? (
                      <ol
                        className="ranking-compact-list"
                        aria-label="Ranked songs"
                      >
                        {displayedRanking.slice(3).map((entry) => (
                          <RankingRow
                            key={entry.ratedSong.song.id}
                            rank={entry.rank}
                            ratedSong={entry.ratedSong}
                            isActive={activeSongId === entry.ratedSong.song.id}
                            isPlaying={
                              activeSongId === entry.ratedSong.song.id &&
                              isPlaying
                            }
                            progress={
                              activeSongId === entry.ratedSong.song.id
                                ? progress
                                : 0
                            }
                            variant="compact"
                            onTogglePlay={(nextSong) => {
                              void handleTogglePlay(nextSong);
                            }}
                            onSaveScore={handleSaveScore}
                            onRemoveScore={handleRemoveScore}
                            storageBlocked={storageBlocked}
                          />
                        ))}
                      </ol>
                    ) : null}
                  </div>
                ) : (
                  <ol
                    className="ranking-compact-list"
                    aria-label="Ranked songs"
                  >
                    {displayedRanking.map((entry) => (
                      <RankingRow
                        key={entry.ratedSong.song.id}
                        rank={entry.rank}
                        ratedSong={entry.ratedSong}
                        isActive={activeSongId === entry.ratedSong.song.id}
                        isPlaying={
                          activeSongId === entry.ratedSong.song.id && isPlaying
                        }
                        progress={
                          activeSongId === entry.ratedSong.song.id
                            ? progress
                            : 0
                        }
                        variant="compact"
                        onTogglePlay={(nextSong) => {
                          void handleTogglePlay(nextSong);
                        }}
                        onSaveScore={handleSaveScore}
                        onRemoveScore={handleRemoveScore}
                        storageBlocked={storageBlocked}
                      />
                    ))}
                  </ol>
                )}
              </div>
            )}

            <div className="ranking-footer">
              <p className="ranking-footer-label">Backup</p>
              <div className="ranking-footer-actions">
                <button
                  type="button"
                  className="small-button small-button-quiet"
                  onClick={handleDownloadBackup}
                >
                  Download backup
                </button>
                <button
                  type="button"
                  className="small-button small-button-quiet"
                  onClick={handleRestoreClick}
                >
                  Restore backup
                </button>
                <input
                  ref={restoreInputRef}
                  className="file-input-hidden"
                  type="file"
                  accept="application/json,.json"
                  aria-label="Restore backup file"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    void handleRestoreFile(file);
                    event.target.value = "";
                  }}
                />
              </div>
              <p className="ranking-footer-note">Scores are saved only in this browser.</p>
            </div>
          </div>
        ) : (
          <div aria-live="polite">
            <div className="results-header ranking-header discover-header">
              <div>
                <p className="ranking-summary">
                  Suggestions based on your scores.
                </p>
                <p className="state-note">
                  Rate songs you like, or skip ones you do not want suggested
                  again.
                </p>
              </div>
              {discoverState.suggestions.length > 0 ||
              discoverState.status === "ready" ? (
                <button
                  type="button"
                  className="small-button"
                  onClick={() => {
                    void handleGenerateDiscover();
                  }}
                  disabled={discoverState.status === "loading"}
                >
                  {discoverState.status === "loading"
                    ? "Loading..."
                    : "New batch"}
                </button>
              ) : null}
            </div>

            {ratedCount < 5 ? (
              <div className="state-block">
                <p className="state-title">
                  Rate at least 5 songs to get suggestions.
                </p>
                <p className="state-note">
                  Discover uses your scores to find similar artists and tracks.
                </p>
              </div>
            ) : null}

            {ratedCount >= 5 &&
            discoverState.status === "idle" &&
            !discoverState.message ? (
              <div className="state-block">
                <p className="state-title">Ready to find suggestions.</p>
                <p className="state-note">
                  Use your ratings to build a new batch of songs.
                </p>
                <button
                  type="button"
                  className="retry-button"
                  onClick={() => {
                    void handleGenerateDiscover();
                  }}
                >
                  New batch
                </button>
              </div>
            ) : null}

            {ratedCount >= 5 &&
            discoverState.status === "idle" &&
            discoverState.message ? (
              <div className="state-block">
                <p className="state-title">{discoverState.message}</p>
                <button
                  type="button"
                  className="retry-button"
                  onClick={() => {
                    void handleGenerateDiscover();
                  }}
                >
                  Try again
                </button>
              </div>
            ) : null}

            {discoverState.status === "loading" ? (
              <div className="state-block">
                <p className="state-title">Finding suggestions...</p>
                <p className="state-note">
                  {discoverState.progress ??
                    "This can take a moment while sources are checked."}
                </p>
              </div>
            ) : null}

            {discoverState.status === "error" ? (
              <div className="state-block state-block-error" role="alert">
                <p className="state-title">Could not load suggestions.</p>
                <p className="state-note">
                  {discoverState.message ?? "Try again."}
                </p>
                <button
                  type="button"
                  className="retry-button"
                  onClick={() => {
                    void handleGenerateDiscover();
                  }}
                >
                  Try again
                </button>
              </div>
            ) : null}

            {discoverState.status === "ready" &&
            discoverState.suggestions.length === 0 ? (
              <div className="state-block">
                <p className="state-title">No suggestions right now.</p>
                <p className="state-note">
                  Try a new batch after rating more songs.
                </p>
              </div>
            ) : null}

            {discoverState.suggestions.length > 0 && discoverState.progress ? (
              <p className="state-note discover-progress">
                {discoverState.progress}
              </p>
            ) : null}

            {discoverState.suggestions.length > 0 ? (
              <ul className="song-list" aria-label="Discover suggestions">
                {discoverState.suggestions.map((suggestion) => (
                  <li
                    key={suggestion.song.id}
                    className={`song-row discover-row${activeSongId === suggestion.song.id ? " is-active" : ""}`}
                  >
                    <div className="song-artwork-wrap">
                      {suggestion.song.artworkUrl ? (
                        <img
                          className="song-artwork"
                          src={suggestion.song.artworkUrl}
                          alt=""
                          width={64}
                          height={64}
                          loading="lazy"
                        />
                      ) : (
                        <div
                          className="song-artwork song-artwork-empty"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="song-main">
                      <div className="song-meta">
                        <p className="song-title">{suggestion.song.title}</p>
                        <p className="song-artist">{suggestion.song.artist}</p>
                        <p className="song-details">
                          <span>{suggestion.song.album}</span>
                          {suggestion.song.genre ? (
                            <span
                              className="song-detail-sep"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                          ) : null}
                          {suggestion.song.genre ? (
                            <span>{suggestion.song.genre}</span>
                          ) : null}
                          <span className="song-detail-sep" aria-hidden="true">
                            ·
                          </span>
                          <span>{suggestion.song.year || "Unknown year"}</span>
                        </p>
                        <p className="discover-reason">{suggestion.reason}</p>
                      </div>
                      <div className="song-actions">
                        <button
                          type="button"
                          className="preview-button"
                          onClick={() => {
                            void handleTogglePlay(suggestion.song);
                          }}
                          disabled={!suggestion.song.previewUrl}
                          aria-label={
                            !suggestion.song.previewUrl
                              ? "Preview unavailable"
                              : activeSongId === suggestion.song.id && isPlaying
                                ? `Pause preview for ${suggestion.song.title}`
                                : `Play preview for ${suggestion.song.title}`
                          }
                          title={
                            suggestion.song.previewUrl
                              ? undefined
                              : "No preview available for this track"
                          }
                        >
                          <span
                            className="preview-button-icon"
                            aria-hidden="true"
                          >
                            {activeSongId === suggestion.song.id && isPlaying
                              ? "II"
                              : "▶"}
                          </span>
                          <span className="preview-button-text">
                            {!suggestion.song.previewUrl
                              ? "No preview"
                              : activeSongId === suggestion.song.id && isPlaying
                                ? "Pause"
                                : "Play"}
                          </span>
                        </button>
                        <RatingControl
                          songTitle={suggestion.song.title}
                          score={
                            ratingsStore.ratings[String(suggestion.song.id)]
                              ?.score
                          }
                          storageBlocked={storageBlocked}
                          onSave={(score) =>
                            handleSaveScore(suggestion.song, score)
                          }
                          onRemove={() => handleRemoveScore(suggestion.song.id)}
                        />
                        <button
                          type="button"
                          className="small-button small-button-muted"
                          onClick={() => handleSkipSuggestion(suggestion.song)}
                        >
                          Skip
                        </button>
                      </div>
                    </div>
                    <div className="song-progress" aria-hidden="true">
                      <div
                        className="song-progress-bar"
                        style={{
                          width: `${activeSongId === suggestion.song.id ? Math.max(0, Math.min(progress, 1)) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </main>

      <NowPlayingBar
        song={activeSongResolved}
        isPlaying={isPlaying}
        progress={progress}
        onTogglePlay={() => {
          if (activeSongResolved) void handleTogglePlay(activeSongResolved);
        }}
      />
    </div>
  );
}

export default App;
