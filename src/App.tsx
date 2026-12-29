import { useEffect, useRef, useState } from 'react';
import SongRow from './components/SongRow.tsx';
import { normalizeQuery, searchSongs } from './lib/itunes.ts';
import type { Song } from './types/song.ts';

type SearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; songs: Song[]; term: string }
  | { status: 'error'; message: string; term: string };

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 500;

function App() {
  const [query, setQuery] = useState('');
  const [searchState, setSearchState] = useState<SearchState>({ status: 'idle' });
  const [activeSongId, setActiveSongId] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [requestVersion, setRequestVersion] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeSongIdRef = useRef<number | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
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

  const retry = () => {
    setRequestVersion((value) => value + 1);
  };

  const trimmed = query.trim();
  const showIdle = trimmed.length < MIN_QUERY_LENGTH;

  return (
    <div className="app">
      <header className="top-bar">
        <div className="top-bar-inner">
          <p className="app-name">Music ranking</p>
          <label className="search-label" htmlFor="song-search">
            Search
          </label>
          <div className="search-input-wrap">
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
      </header>

      <main className="content" aria-live="polite">
        {showIdle && (
          <div className="state-block">
            <p className="state-title">Search for a song to begin.</p>
            <p className="state-note">Type at least two characters.</p>
          </div>
        )}

        {!showIdle && searchState.status === 'loading' && (
          <div className="state-block">
            <p className="state-title">Searching…</p>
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
            <p className="state-title">No results for “{searchState.term}”.</p>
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
                  isActive={activeSongId === song.id}
                  isPlaying={activeSongId === song.id && isPlaying}
                  progress={activeSongId === song.id ? progress : 0}
                  onTogglePlay={handleTogglePlay}
                />
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
