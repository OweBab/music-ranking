import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import type { Song } from '../types/song.ts';

export type ScaleEntry = { song: Song; score: number };
type Props = {
  entries: ScaleEntry[];
  selectedSongId: number | null;
  onSelect: (songId: number) => void;
  onSaveScore: (song: Song, score: number) => { ok: true } | { ok: false; error: string };
};

function clamp(n: number, min: number, max: number) { return Math.min(max, Math.max(min, n)); }

export default function ScaleView({ entries, selectedSongId, onSelect, onSaveScore }: Props) {
  const [drag, setDrag] = useState<{ songId: number; fromScore: number; overScore: number | null; x: number; y: number; moved: boolean } | null>(null);
  const [liveMessage, setLiveMessage] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(drag);
  const suppressClickRef = useRef(false);
  dragRef.current = drag;

  const grouped = useMemo(() => {
    const map = new Map<number, ScaleEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.score) ?? [];
      list.push(entry);
      map.set(entry.score, list);
    }
    for (const list of map.values()) list.sort((a,b) => a.song.title.localeCompare(b.song.title));
    return [...map.entries()].sort((a,b) => b[0]-a[0]);
  }, [entries]);

  // auto-scroll while dragging
  useEffect(() => {
    if (!drag) return;
    let raf = 0;
    const tick = () => {
      const d = dragRef.current;
      if (!d) return;
      const margin = 70;
      const speed = 18;
      const y = d.y;
      if (y < margin) window.scrollBy(0, -speed);
      else if (y > window.innerHeight - margin) window.scrollBy(0, speed);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [Boolean(drag)]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const target = el?.closest<HTMLElement>('[data-score-target]');
      const over = target ? Number(target.dataset.scoreTarget) : null;
      setDrag((prev) => {
        if (!prev) return prev;
        const moved = prev.moved || Math.abs(e.clientX - prev.x) > 4 || Math.abs(e.clientY - prev.y) > 4;
        const next = { ...prev, x: e.clientX, y: e.clientY, overScore: Number.isFinite(over) ? over : prev.overScore, moved };
        dragRef.current = next;
        return next;
      });
    };
    const onUp = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const target = el?.closest<HTMLElement>('[data-score-target]');
      const over = target ? Number(target.dataset.scoreTarget) : null;
      const prev = dragRef.current;
      if (prev) {
        if (prev.moved) suppressClickRef.current = true;
        const entry = entries.find((en) => en.song.id === prev.songId);
        if (entry && over !== null && Number.isFinite(over) && over !== entry.score) {
          onSaveScore(entry.song, clamp(over, 1, 100));
          setLiveMessage(`${entry.song.title} moved to ${over}`);
        }
      }
      setDrag(null);
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [entries, onSaveScore]);

  const startDrag = (e: ReactPointerEvent, entry: ScaleEntry) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
    onSelect(entry.song.id);
    const next = { songId: entry.song.id, fromScore: entry.score, overScore: entry.score, x: e.clientX, y: e.clientY, moved: false };
    dragRef.current = next;
    setDrag(next);
  };

  const handleKeyDown = (e: ReactKeyboardEvent, entry: ScaleEntry) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? 1 : -1;
      const next = clamp(entry.score + delta, 1, 100);
      if (next !== entry.score) {
        onSaveScore(entry.song, next);
        setLiveMessage(`${entry.song.title} score ${next}`);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(entry.song.id);
    }
  };

  const draggingEntry = drag ? entries.find((e) => e.song.id === drag.songId) ?? null : null;
  const allScores = Array.from({ length: 100 }, (_, i) => 100 - i);

  function renderShelf(score: number, shelfEntries: ScaleEntry[]) {
    const isTarget = drag?.overScore === score;
    return (
      <section
        key={score}
        className={`score-shelf${isTarget ? ' is-drop-target' : ''}${drag ? ' is-dragging-active' : ''}`}
        data-score-target={score}
        aria-label={`Score ${score}`}
      >
        <div className="score-shelf-label">
          <span className="score-shelf-number">{score}</span>
        </div>
        <div className="score-shelf-items">
          {shelfEntries.map((entry) => {
            const selected = selectedSongId === entry.song.id;
            const dragging = drag?.songId === entry.song.id;
            const big = entry.score >= 90;
            return (
              <article key={entry.song.id} className={`shelf-item${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}${big ? ' is-big' : ''}`} data-song-id={entry.song.id}>
                <button
                  type="button"
                  className="shelf-cover-button"
                  onPointerDown={(e) => startDrag(e, entry)}
                  onMouseDown={(e) => { if (!dragRef.current) startDrag(e as unknown as ReactPointerEvent, entry); }}
                  onKeyDown={(e) => handleKeyDown(e, entry)}
                  onClick={() => { if (!suppressClickRef.current) onSelect(entry.song.id); }}
                  aria-label={`${entry.song.title} by ${entry.song.artist}, score ${entry.score}. Drag to another score shelf.`}
                  aria-pressed={selected}
                  title={`${entry.song.title} - ${entry.song.artist} (${entry.score})`}
                >
                  {entry.song.artworkUrl ? (
                    <img src={entry.song.artworkUrl} alt="" className="shelf-cover" draggable={false} />
                  ) : <span className="shelf-cover shelf-cover-empty" />}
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
    // gap from `from` down to `to` exclusive of endpoints that exist
    const count = from - to - 1;
    if (count <= 0) return null;
    const height = Math.min(72, 10 + count * 6);
    const label = count === 1 ? `no songs ${from - 1}` : `no songs ${to + 1}-${from - 1}`;
    return (
      <div className="score-gap" style={{ minHeight: height }} aria-label={label}>
        <span className="score-gap-label">{label}</span>
      </div>
    );
  }

  const shelves: ReactNode[] = [];
  if (drag) {
    // show all scores 1-100 as drop targets
    for (const score of allScores) {
      const shelfEntries = grouped.find(([s]) => s === score)?.[1] ?? [];
      shelves.push(renderShelf(score, shelfEntries));
    }
  } else {
    for (let i = 0; i < grouped.length; i++) {
      const [score, shelfEntries] = grouped[i];
      shelves.push(renderShelf(score, shelfEntries));
      const next = grouped[i + 1];
      if (next) {
        const gap = renderGap(score, next[0]);
        if (gap) shelves.push(<div key={`gap-${score}-${next[0]}`}>{gap}</div>);
      }
    }
  }

  return (
    <div className="shelves-wrap" ref={scrollRef}>
      <div className="sr-only" aria-live="polite">{liveMessage}</div>
      {drag && draggingEntry ? (
        <div className="drag-hud" aria-hidden="true">
          <span className="drag-hud-title">{draggingEntry.song.title}</span>
          <span className="drag-hud-score">{drag.overScore ?? drag.fromScore}</span>
        </div>
      ) : null}
      <div className="shelves" aria-label="Score shelves">
        {shelves}
      </div>
    </div>
  );
}
