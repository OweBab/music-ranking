import type { RatedSong } from "../types/rating.ts";
import type { Song } from "../types/song.ts";
import RatingControl from "./RatingControl.tsx";

type RankingRowProps = {
  rank: number;
  ratedSong: RatedSong;
  isActive: boolean;
  isPlaying: boolean;
  progress: number;
  variant: "feature" | "compact";
  lead?: boolean;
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

export default function RankingRow({
  rank,
  ratedSong,
  isActive,
  isPlaying,
  progress,
  variant,
  lead = false,
  onTogglePlay,
  onSaveScore,
  onRemoveScore,
  storageBlocked,
}: RankingRowProps) {
  const { song } = ratedSong;
  const hasPreview = Boolean(song.previewUrl);
  const buttonLabel = !hasPreview
    ? "Preview unavailable"
    : isPlaying
      ? `Pause preview for ${song.title}`
      : `Play preview for ${song.title}`;
  const buttonText = !hasPreview ? "No preview" : isPlaying ? "Pause" : "Play";
  const isFeature = variant === "feature";

  return (
    <li
      className={`ranking-row ranking-row-${variant}${lead ? " is-lead" : ""}${isActive ? " is-active" : ""}`}
    >
      <div className="ranking-rank" aria-label={`Rank ${rank}`}>
        <span className="ranking-rank-number">{rank}</span>
      </div>

      <div className={`ranking-artwork-wrap ranking-artwork-wrap-${variant}`}>
        {song.artworkUrl ? (
          <img
            className={`ranking-artwork ranking-artwork-${variant}`}
            src={song.artworkUrl}
            alt=""
            loading="lazy"
          />
        ) : (
          <div
            className={`ranking-artwork ranking-artwork-${variant} ranking-artwork-empty`}
            aria-hidden="true"
          />
        )}
      </div>

      <div className="ranking-main">
        <div className="ranking-meta">
          <p className={isFeature ? "feature-title" : "song-title"}>
            {song.title}
          </p>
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

        <div className="ranking-actions">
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
            score={ratedSong.score}
            storageBlocked={storageBlocked}
            onSave={(score) => onSaveScore(song, score)}
            onRemove={() => onRemoveScore(song.id)}
          />
        </div>

        <div className="ranking-progress" aria-hidden="true">
          <div
            className="song-progress-bar"
            style={{ width: `${Math.max(0, Math.min(progress, 1)) * 100}%` }}
          />
        </div>
      </div>
    </li>
  );
}
