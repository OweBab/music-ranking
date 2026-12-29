import { useEffect, useRef, useState } from 'react';
import SongRow from './components/SongRow.tsx';
import { normalizeQuery, searchSongs } from './lib/itunes.ts';
import {
  createEmptyStore,
  loadRatings,
  removeRating,
  restoreBackup,
  saveRatingsStore,
  upsertRating,
  type LoadRatingsResult,
} from './lib/ratings.ts';
import type { RatedSong, RatingsStore } from './types/rating.ts';
import type { Song } from './types/song.ts';

type SearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; songs: Song[]; term: string }
  | { status: 'error'; message: string; term: string };

type Tab = 'search' | 'my-songs';

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 500;

function sortedRatedSongs(store: RatingsStore): RatedSong[] {
  return Object.values(store.ratings).sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const updatedDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    return a.song.title.localeCompare(b.song.title);
  });
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function App() {
  const [query, setQuery] = useState('');
  const [searchState, setSearchState] = useState<SearchState>({ status: 'idle' });
  const [activeSongId, setActiveSongId] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [requestVersion, setRequestVersion] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>('search');
  const [ratingsStore, setRatingsStore] = useState<RatingsStore>(createEmptyStore());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [lastRemoved, setLastRemoved] = useState<RatedSong | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);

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
      setStorageError(`${loaded.error} A copy was kept${loaded.copyKey ? ` (${loaded.copyKey}).` : '.'}`);
      setRatingsStore(createEmptyStore());
    }
  }, []);

  useEffect(() => {
    activeSongIdRef.current = activeSongId;
  }, [activeSongId]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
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

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('error', handleError);

    return () => {
      audio.pause();
      audio.src = '';
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('error', handleError);
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setSearchState({ status: 'idle' });
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setSearchState({ status: 'loading' });
      try {
        const songs = await searchSongs(trimmed, controller.signal);
        setSearchState({ status: 'success', songs, term: normalizeQuery(trimmed) });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const message = error instanceof Error ? error.message : 'Search failed.';
        setSearchState({ status: 'error', message, term: normalizeQuery(trimmed) });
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
      audio.src = '';
      audio.currentTime = 0;
    }
    setActiveSongId(null);
    setIsPlaying(false);
    setProgress(0);
  };

  const handleTogglePlay = async (song: Song) => {
    const audio = audioRef.current;
    if (!audio || !song.previewUrl) {
      return;
    }

    if (activeSongId === song.id) {
      if (audio.paused) {
        try {
          await audio.play();
        } catch {
          setIsPlaying(false);
        }
      } else {
        audio.pause();
      }
      return;
    }

    audio.pause();
    audio.src = song.previewUrl;
    audio.currentTime = 0;
    setActiveSongId(song.id);
    setProgress(0);
    setIsPlaying(false);

    try {
      await audio.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setIsPlaying(false);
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
  };

  const retry = () => {
    setRequestVersion((value) => value + 1);
  };

  const handleSaveScore = (song: Song, score: number): { ok: true } | { ok: false; error: string } => {
    if (storageBlocked) {
      return { ok: false, error: 'Saving is unavailable because the existing ratings data could not be read.' };
    }

    const result = upsertRating(ratingsStore, song, score);
    if (!result.ok) {
      return result;
    }

    setRatingsStore(result.store);
    setLastRemoved(null);
    setNotice(null);
    return { ok: true };
  };

  const handleRemoveScore = (songId: number): { ok: true } | { ok: false; error: string } => {
    if (storageBlocked) {
      return { ok: false, error: 'Saving is unavailable because the existing ratings data could not be read.' };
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
    setNotice(`Removed "${existing.song.title}".`);
    return { ok: true };
  };

  const handleUndoRemove = (): void => {
    if (!lastRemoved || storageBlocked) {
      return;
    }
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
  };

  const handleDownloadBackup = () => {
    downloadJson('music-ranking-backup.json', ratingsStore);
  };

  const handleRestoreClick = () => {
    restoreInputRef.current?.click();
  };

  const handleRestoreFile = async (file: File | null) => {
    if (!file) {
      return;
    }
    setRestoreNotice(null);
    setNotice(null);

    if (storageBlocked) {
      setRestoreNotice('Restore is unavailable because the existing ratings data could not be read.');
      return;
    }

    try {
      const text = await file.text();
      const result = restoreBackup(ratingsStore, text);
      if (!result.ok) {
        setRestoreNotice(result.error);
        return;
      }
      setRatingsStore(result.store);
      setLastRemoved(null);
      setRestoreNotice(`Backup restored: ${result.added} added, ${result.updated} updated, ${result.skipped} unchanged.`);
    } catch {
      setRestoreNotice('Could not read the selected file.');
    }
  };

  const trimmed = query.trim();
  const showIdle = trimmed.length < MIN_QUERY_LENGTH;
  const ratedSongs = sortedRatedSongs(ratingsStore);
  const ratedCount = ratedSongs.length;

  return (
    <div className="app">
      <header className="top-bar">
        <div className="top-bar-inner top-bar-inner-main">
          <p className="app-name">Music ranking</p>

          <div className="tabs" role="tablist" aria-label="Views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'search'}
              className={`tab-button${activeTab === 'search' ? ' is-selected' : ''}`}
              onClick={() => switchTab('search')}
            >
              Search
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'my-songs'}
              className={`tab-button${activeTab === 'my-songs' ? ' is-selected' : ''}`}
              onClick={() => switchTab('my-songs')}
            >
              My songs <span className="tab-count">({ratedCount})</span>
            </button>
          </div>

          {activeTab === 'search' ? (
            <div className="search-input-wrap">
              <label className="search-label" htmlFor="song-search">
                Search
              </label>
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
          ) : (
            <div className="header-actions">
              <button type="button" className="small-button" onClick={handleDownloadBackup}>
                Download backup
              </button>
              <button type="button" className="small-button" onClick={handleRestoreClick}>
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
                  event.target.value = '';
                }}
              />
            </div>
          )}
        </div>
      </header>

      <main className="content">
        {storageError ? (
          <div className="state-block state-block-error storage-error" role="alert">
            <p className="state-title">Saved ratings could not be read.</p>
            <p className="state-note">{storageError}</p>
          </div>
        ) : null}

        {notice ? (
          <div className="inline-notice" role="status" aria-live="polite">
            <p className="inline-notice-text">{notice}</p>
            {lastRemoved ? (
              <button type="button" className="small-button small-button-muted" onClick={handleUndoRemove}>
                Undo
              </button>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'search' ? (
          <div aria-live="polite">
            {showIdle && (
              <div className="state-block">
                <p className="state-title">Search for a song to begin.</p>
                <p className="state-note">Type at least two characters.</p>
              </div>
            )}

            {!showIdle && searchState.status === 'loading' && (
              <div className="state-block">
                <p className="state-title">Searching.</p>
              </div>
            )}

            {!showIdle && searchState.status === 'error' && (
              <div className="state-block state-block-error" role="alert">
                <p className="state-title">Could not load results.</p>
                <p className="state-note">{searchState.message}</p>
                <button type="button" className="retry-button" onClick={retry}>
                  Try again
                </button>
              </div>
            )}

            {!showIdle && searchState.status === 'success' && searchState.songs.length === 0 && (
              <div className="state-block">
                <p className="state-title">No results for "{searchState.term}".</p>
                <p className="state-note">Try a different song or artist.</p>
              </div>
            )}

            {!showIdle && searchState.status === 'success' && searchState.songs.length > 0 && (
              <div className="results">
                <div className="results-header">
                  <p className="results-count">
                    {searchState.songs.length} {searchState.songs.length === 1 ? 'result' : 'results'}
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
        ) : (
          <div aria-live="polite">
            {restoreNotice ? <p className="inline-notice-text restore-notice" role="status">{restoreNotice}</p> : null}
            {ratedSongs.length === 0 ? (
              <div className="state-block">
                <p className="state-title">No rated songs yet.</p>
                <button type="button" className="retry-button" onClick={() => switchTab('search')}>
                  Go to search
                </button>
              </div>
            ) : (
              <div className="results">
                <div className="results-header results-header-row">
                  <p className="results-count">
                    {ratedCount} rated {ratedCount === 1 ? 'song' : 'songs'}
                  </p>
                </div>
                <ul className="song-list" aria-label="Rated songs">
                  {ratedSongs.map((ratedSong) => (
                    <SongRow
                      key={ratedSong.song.id}
                      song={ratedSong.song}
                      ratedSong={ratedSong}
                      isActive={activeSongId === ratedSong.song.id}
                      isPlaying={activeSongId === ratedSong.song.id && isPlaying}
                      progress={activeSongId === ratedSong.song.id ? progress : 0}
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
        )}
      </main>
    </div>
  );
}

export default App;
