import type { Song } from "../types/song.ts";
import type { RatedSong } from "../types/rating.ts";
import RatingControl from "./RatingControl.tsx";

type SongRowProps = {
  song: Song;
  ratedSong: RatedSong | undefined;
  isActive: boolean;
  isPlaying: boolean;
  progress: number;
  onTogglePlay: (song: Song) => void;
  onSaveScore: (
    song: Song,
    score: number,
  ) => { ok: true } | { ok: false; error: string };
  onRemoveScore: (
    songId: number,
  ) => { ok: true } | { ok: false; error: string };
  storageBlocked: boolean;
};

function formatYear(year: string): string {
  return year || "Unknown year";
}

export default function SongRow({
  song,
  ratedSong,
  isActive,
  isPlaying,
  progress,
  onTogglePlay,
  onSaveScore,
  onRemoveScore,
  storageBlocked,
}: SongRowProps) {
  const hasPreview = Boolean(song.previewUrl);
  const buttonLabel = !hasPreview
    ? "Preview unavailable"
    : isPlaying
      ? `Pause preview for ${song.title}`
      : `Play preview for ${song.title}`;
  const buttonText = !hasPreview ? "No preview" : isPlaying ? "Pause" : "Play";

  return (
    <li className={`song-row${isActive ? " is-active" : ""}`}>
      <div className="song-artwork-wrap">
        {song.artworkUrl ? (
          <img
            className="song-artwork"
            src={song.artworkUrl}
            alt=""
            width={64}
            height={64}
            loading="lazy"
          />
        ) : (
          <div className="song-artwork song-artwork-empty" aria-hidden="true" />
        )}
      </div>

      <div className="song-main">
        <div className="song-meta">
          <p className="song-title">{song.title}</p>
          <p className="song-artist">{song.artist}</p>
          <p className="song-details">
            <span>{song.album}</span>
            {song.genre ? (
              <span className="song-detail-sep" aria-hidden="true">
                ·
              </span>
            ) : null}
            {song.genre ? <span>{song.genre}</span> : null}
            <span className="song-detail-sep" aria-hidden="true">
              ·
            </span>
            <span>{formatYear(song.year)}</span>
          </p>
          {song.appleMusicUrl ? (
            <a className="apple-link" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
              Listen on Apple Music
            </a>
          ) : null}
        </div>

        <div className="song-actions">
          <button
            type="button"
            className="preview-button"
            onClick={() => onTogglePlay(song)}
            disabled={!hasPreview}
            aria-label={buttonLabel}
            title={
              hasPreview ? undefined : "No preview available for this track"
            }
          >
            <span className="preview-button-icon" aria-hidden="true">
              {isPlaying ? "II" : "▶"}
            </span>
            <span className="preview-button-text">{buttonText}</span>
          </button>

          <RatingControl
            songTitle={song.title}
            score={ratedSong?.score}
            storageBlocked={storageBlocked}
            onSave={(score) => onSaveScore(song, score)}
            onRemove={() => onRemoveScore(song.id)}
          />
        </div>
      </div>

      <div className="song-progress" aria-hidden="true">
        <div
          className="song-progress-bar"
          style={{ width: `${Math.max(0, Math.min(progress, 1)) * 100}%` }}
        />
      </div>
    </li>
  );
}
