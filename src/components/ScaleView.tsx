import { useMemo } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import type { Song } from "../types/song.ts";

export type ScaleEntry = { song: Song; score: number };
type Props = {
  entries: ScaleEntry[];
  selectedSongId: number | null;
  onSelect: (songId: number) => void;
  onSaveScore: (
    song: Song,
    score: number,
  ) => { ok: true } | { ok: false; error: string };
};

export default function ScaleView({
  entries,
  selectedSongId,
  onSelect,
}: Props) {
  const grouped = useMemo(() => {
    const map = new Map<number, ScaleEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.score) ?? [];
      list.push(entry);
      map.set(entry.score, list);
    }
    for (const list of map.values())
      list.sort((a, b) => a.song.title.localeCompare(b.song.title));
    return [...map.entries()].sort((a, b) => b[0] - a[0]);
  }, [entries]);

  const handleKeyDown = (e: ReactKeyboardEvent, entry: ScaleEntry) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(entry.song.id);
    }
  };

  function renderShelf(score: number, shelfEntries: ScaleEntry[]) {
    return (
      <section
        key={score}
        className="score-shelf"
        data-score-target={score}
        aria-label={`Score ${score}`}
      >
        <div className="score-shelf-label">
          <span className="score-shelf-number">{score}</span>
        </div>
        <div className="score-shelf-items">
          {shelfEntries.map((entry) => {
            const selected = selectedSongId === entry.song.id;
            const big = entry.score >= 90;
            return (
              <article
                key={entry.song.id}
                className={`shelf-item${selected ? " is-selected" : ""}${big ? " is-big" : ""}`}
                data-song-id={entry.song.id}
              >
                <button
                  type="button"
                  className="shelf-cover-button"
                  onKeyDown={(e) => handleKeyDown(e, entry)}
                  onClick={() => onSelect(entry.song.id)}
                  aria-label={`${entry.song.title} by ${entry.song.artist}, score ${entry.score}. Open details to edit score.`}
                  aria-pressed={selected}
                  title={`${entry.song.title} - ${entry.song.artist} (${entry.score})`}
                >
                  {entry.song.artworkUrl ? (
                    <img
                      src={entry.song.artworkUrl}
                      alt=""
                      className="shelf-cover"
                      draggable={false}
                    />
                  ) : (
                    <span className="shelf-cover shelf-cover-empty" />
                  )}
                </button>
                <div className="shelf-meta">
                  <p className="shelf-title">{entry.song.title}</p>
                  <p className="shelf-artist">{entry.song.artist}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  function renderGap(from: number, to: number) {
    const count = from - to - 1;
    if (count <= 0) return null;
    const height = Math.min(72, 10 + count * 6);
    const label =
      count === 1 ? `no songs ${from - 1}` : `no songs ${to + 1}-${from - 1}`;
    return (
      <div
        className="score-gap"
        style={{ minHeight: height }}
        aria-label={label}
      >
        <span className="score-gap-label">{label}</span>
      </div>
    );
  }

  const shelves: ReactNode[] = [];
  for (let i = 0; i < grouped.length; i++) {
    const [score, shelfEntries] = grouped[i];
    shelves.push(renderShelf(score, shelfEntries));
    const next = grouped[i + 1];
    if (next) {
      const gap = renderGap(score, next[0]);
      if (gap) shelves.push(<div key={`gap-${score}-${next[0]}`}>{gap}</div>);
    }
  }

  return (
    <div className="shelves-wrap">
      <div className="shelves" aria-label="Score shelves">
        {shelves}
      </div>
    </div>
  );
}
