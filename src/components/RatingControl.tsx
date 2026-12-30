import { useEffect, useId, useRef, useState } from "react";
import { parseScoreInput } from "../lib/ratings.ts";

type RatingControlProps = {
  songTitle: string;
  score: number | undefined;
  storageBlocked: boolean;
  onSave: (score: number) => { ok: true } | { ok: false; error: string };
  onRemove: () => { ok: true } | { ok: false; error: string };
};

function clampScore(value: number): number {
  return Math.min(100, Math.max(1, value));
}

export default function RatingControl({
  songTitle,
  score,
  storageBlocked,
  onSave,
  onRemove,
}: RatingControlProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(score ? String(score) : "75");
  const [sliderValue, setSliderValue] = useState(score ?? 75);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlId = useId();

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const openEditor = () => {
    const initial = score ?? 75;
    setDraft(String(initial));
    setSliderValue(initial);
    setError(null);
    setIsEditing(true);
  };

  const closeEditor = () => {
    setIsEditing(false);
    setError(null);
    setDraft(score ? String(score) : "75");
    setSliderValue(score ?? 75);
  };

  const commit = () => {
    const parsed = parseScoreInput(draft);
    if (parsed === null) {
      setError("Enter a whole number from 1 to 100.");
      return;
    }
    const result = onSave(parsed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setIsEditing(false);
    setError(null);
  };

  const handleRemove = () => {
    const result = onRemove();
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setIsEditing(false);
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (/^\d+$/.test(value.trim())) {
      const numeric = Number(value.trim());
      if (numeric >= 1 && numeric <= 100) {
        setSliderValue(numeric);
      }
    }
  };

  const handleSliderChange = (value: string) => {
    const numeric = clampScore(Number(value));
    setSliderValue(numeric);
    setDraft(String(numeric));
    setError(null);
  };

  if (storageBlocked) {
    return (
      <div className="rating-control">
        {score !== undefined ? (
          <span className="score-display" aria-label={`Score ${score}`}>
            {score}
          </span>
        ) : (
          <span className="rating-blocked">Unavailable</span>
        )}
      </div>
    );
  }

  if (isEditing) {
    return (
      <div className="rating-control rating-control-editing">
        <div className="rating-editor">
          <label className="rating-label" htmlFor={`${controlId}-score`}>
            Score
          </label>
          <div className="rating-input-row">
            <input
              ref={inputRef}
              id={`${controlId}-score`}
              className="score-input"
              type="number"
              min={1}
              max={100}
              step={1}
              inputMode="numeric"
              value={draft}
              onChange={(event) => handleDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commit();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  closeEditor();
                }
              }}
              aria-label={`Score for ${songTitle}`}
            />
            <input
              className="score-slider"
              type="range"
              min={1}
              max={100}
              step={1}
              value={sliderValue}
              onChange={(event) => handleSliderChange(event.target.value)}
              aria-label={`Score slider for ${songTitle}`}
            />
          </div>
          {error ? (
            <p className="rating-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="rating-editor-actions">
            <button type="button" className="small-button" onClick={commit}>
              Save
            </button>
            <button
              type="button"
              className="small-button small-button-muted"
              onClick={closeEditor}
            >
              Cancel
            </button>
            {score !== undefined ? (
              <button
                type="button"
                className="small-button small-button-danger"
                onClick={handleRemove}
              >
                Remove
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (score !== undefined) {
    return (
      <div className="rating-control rating-control-scored">
        <button
          type="button"
          className="score-display-button"
          onClick={openEditor}
          aria-label={`Edit score ${score} for ${songTitle}`}
          title="Edit score"
        >
          <span className="score-display">{score}</span>
          <span className="score-edit-hint">Edit</span>
        </button>
        <button
          type="button"
          className="small-button small-button-quiet"
          onClick={handleRemove}
          aria-label={`Remove rating for ${songTitle}`}
        >
          Remove
        </button>
      </div>
    );
  }

  return (
    <div className="rating-control">
      <button type="button" className="small-button" onClick={openEditor}>
        Rate
      </button>
    </div>
  );
}
