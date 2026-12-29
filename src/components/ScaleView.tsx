import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Song } from '../types/song.ts';

export type ScaleEntry = { song: Song; score: number; };
type Props = { entries: ScaleEntry[]; selectedSongId: number | null; onSelect: (songId: number) => void; onSaveScore: (song: Song, score: number) => { ok: true } | { ok: false; error: string }; };
type Positioned = ScaleEntry & { x: number; y: number; w: number; h: number };

function clamp(n: number, min: number, max: number) { return Math.min(max, Math.max(min, n)); }

function overlaps(a: Positioned, b: Positioned) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function layout(entries: ScaleEntry[], width: number, minScore: number, maxScore: number, pxPerPoint: number, cover: number, showLabel: boolean): { items: Positioned[]; height: number } {
  const range = Math.max(1, maxScore - minScore);
  const topPad = 14;
  const bottomPad = 14;
  const usable = Math.max(120, range * pxPerPoint);
  const height = usable + topPad + bottomPad + cover;
  const itemW = showLabel ? cover + 150 : cover + 30;
  const itemH = cover;
  const sorted = [...entries].sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title));
  const placed: Positioned[] = [];
  const leftBound = 8;
  const rightBound = Math.max(leftBound + itemW, width - 8);
  const step = itemW + 6;

  for (const entry of sorted) {
    const baseY = topPad + ((maxScore - entry.score) / range) * usable;
    let placedItem: Positioned | null = null;
    // try exact y first, then small y nudges down to preserve "near score" while avoiding overlap
    const yTries = [0, 4, -4, 8, -8, 12, -12, 16, 20, 24, 28, 32];
    outer: for (const dy of yTries) {
      const y = clamp(baseY + dy, topPad, height - itemH - bottomPad);
      for (let lane = 0; lane < 500; lane++) {
        const tryX = leftBound + lane * step;
        if (tryX + itemW > rightBound) {
          for (let scan = leftBound; scan <= rightBound - itemW; scan += 6) {
            const c2: Positioned = { ...entry, x: scan, y, w: itemW, h: itemH };
            if (!placed.some((p) => overlaps(c2, p))) { placedItem = c2; break outer; }
          }
          continue;
        }
        const candidate: Positioned = { ...entry, x: tryX, y, w: itemW, h: itemH };
        if (!placed.some((p) => overlaps(candidate, p))) { placedItem = candidate; break outer; }
      }
    }
    if (!placedItem) {
      // place below everything as last resort
      const bottom = placed.length ? Math.max(...placed.map((p) => p.y + p.h)) + 4 : baseY;
      placedItem = { ...entry, x: leftBound, y: bottom, w: itemW, h: itemH };
    }
    placed.push(placedItem);
  }
  return { items: placed, height: Math.max(height, ...placed.map((p) => p.y + p.h + bottomPad)) };
}

export default function ScaleView({ entries, selectedSongId, onSelect, onSaveScore }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(false);
  const [width, setWidth] = useState(900);
  const [drag, setDrag] = useState<{ id: number; score: number; startY: number; originScore: number; pointerId: number } | null>(null);
  const [liveMessage, setLiveMessage] = useState('');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scores = entries.map((e) => e.score);
  const rawMin = scores.length ? Math.min(...scores) : 70;
  const rawMax = scores.length ? Math.max(...scores) : 100;
  const pad = 3;
  const minScore = clamp(rawMin - pad, 0, 100);
  const maxScore = clamp(rawMax + pad, 0, 100);
  const isPhone = width < 560;
  const dense = entries.length > 40;
  const veryDense = entries.length > 120;
  const cover = isPhone ? 40 : (veryDense ? 26 : dense ? 44 : 64);
  const showLabel = isPhone ? true : !veryDense;
  const pxPerPoint = isPhone
    ? 0 // not used in phone layout
    : (entries.length > 120 ? 40 : entries.length > 40 ? 20 : 14);
  const { items, height } = useMemo(() => {
    if (isPhone) {
      // single-column scale: sorted by score desc, no overlaps, score label acts as scale
      const sorted = [...entries].sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title));
      const rowH = 52;
      const list: Positioned[] = sorted.map((entry, i) => ({ ...entry, x: 8, y: 8 + i * rowH, w: Math.max(120, width - 16), h: rowH - 4 }));
      return { items: list, height: Math.max(120, list.length * rowH + 16) };
    }
    return layout(entries, width, minScore, maxScore, pxPerPoint, cover, showLabel);
  }, [entries, width, minScore, maxScore, pxPerPoint, cover, showLabel, isPhone]);

  const scoreFromY = (clientY: number) => {
    const el = containerRef.current;
    if (!el) return minScore;
    const rect = el.getBoundingClientRect();
    const topPad = 14;
    const usable = Math.max(120, (maxScore - minScore) * pxPerPoint);
    const y = clientY - rect.top - topPad - cover / 2;
    const ratio = clamp(y / Math.max(1, usable), 0, 1);
    return clamp(Math.round(maxScore - ratio * (maxScore - minScore)), 0, 100);
  };

  const beginDrag = (e: ReactPointerEvent, entry: ScaleEntry) => {
    if (isPhone) return;
    if (e.button !== 0) return;
    movedRef.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: entry.song.id, score: entry.score, startY: e.clientY, originScore: entry.score, pointerId: e.pointerId });
    onSelect(entry.song.id);
  };

  const moveDrag = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (Math.abs(e.clientY - drag.startY) > 3) movedRef.current = true;
    const next = scoreFromY(e.clientY);
    if (next !== drag.score) {
      setDrag({ ...drag, score: next });
      setLiveMessage(`${next}`);
    }
  };

  const endDrag = (e: ReactPointerEvent, entry: ScaleEntry) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const next = scoreFromY(e.clientY);
    const didMove = movedRef.current;
    setDrag(null);
    if (didMove && next !== entry.score) onSaveScore(entry.song, next);
  };

  const handleKeyDown = (e: ReactKeyboardEvent, entry: ScaleEntry) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? 1 : -1;
      const next = clamp(entry.score + delta, 1, 100);
      onSaveScore(entry.song, next);
      setLiveMessage(`${entry.song.title} score ${next}`);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(entry.song.id);
    }
  };

  const yForScore = (score: number) => {
    const range = Math.max(1, maxScore - minScore);
    const topPad = 14;
    const usable = Math.max(120, range * pxPerPoint);
    return topPad + ((maxScore - score) / range) * usable;
  };

  const ticks: number[] = [];
  for (let t = Math.ceil(minScore / 10) * 10; t <= maxScore; t += 10) ticks.push(t);
  const fineTicks: number[] = [];
  for (let t = Math.ceil(minScore / 5) * 5; t <= maxScore; t += 5) if (t % 10 !== 0) fineTicks.push(t);

  return (
    <div className={`scale-wrap${isPhone ? ' is-phone' : ''}`}>
      <div className="sr-only" aria-live="polite">{liveMessage}</div>
      {!isPhone ? (
        <div className="scale-ruler" aria-hidden="true" style={{ height }}>
          {ticks.map((t) => (
            <div key={t} className="scale-tick scale-tick-major" style={{ top: yForScore(t) + cover / 2 }}>
              <span className="scale-tick-label">{t}</span>
              <span className="scale-tick-line" />
            </div>
          ))}
          {fineTicks.map((t) => (
            <div key={t} className="scale-tick scale-tick-minor" style={{ top: yForScore(t) + cover / 2 }}>
              <span className="scale-tick-line" />
            </div>
          ))}
        </div>
      ) : <div className="scale-ruler scale-ruler-hidden" aria-hidden="true" />}
      <div className="scale-plot" ref={containerRef} style={{ height }}>
        {!isPhone ? ticks.map((t) => <div key={t} className="scale-gridline" style={{ top: yForScore(t) + cover / 2 }} />) : null}
        {items.map((entry) => {
          const isDragging = drag?.id === entry.song.id;
          const shownScore = isDragging ? drag.score : entry.score;
          const y = isDragging ? yForScore(drag.score) : entry.y;
          const selected = selectedSongId === entry.song.id;
          const labelVisible = showLabel || selected || isPhone;
          return (
            <div
              key={entry.song.id}
              className={`scale-item${selected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${labelVisible ? '' : ' is-compact'}`}
              style={{ transform: `translate(${entry.x}px, ${y}px)`, width: labelVisible ? cover + (isPhone ? 108 : 150) : cover + 42, zIndex: isDragging ? 30 : selected ? 20 : 1 }}
            >
              <button
                type="button"
                className="scale-cover-button"
                style={{ width: cover, height: cover }}
                onPointerDown={(e) => beginDrag(e, entry)}
                onPointerMove={moveDrag}
                onPointerUp={(e) => endDrag(e, entry)}
                onPointerCancel={(e) => { if (drag?.pointerId === e.pointerId) setDrag(null); }}
                onKeyDown={(e) => handleKeyDown(e, entry)}
                onClick={() => { if (!movedRef.current) onSelect(entry.song.id); }}
                aria-label={`${entry.song.title} by ${entry.song.artist}, score ${shownScore}. Click to open details.`}
                aria-pressed={selected}
                title={`${entry.song.title} — ${entry.song.artist} (${shownScore})`}
              >
                {entry.song.artworkUrl ? (
                  <img src={entry.song.artworkUrl} alt="" className="scale-cover" width={cover} height={cover} draggable={false} />
                ) : <span className="scale-cover scale-cover-empty" />}
              </button>
              <div className="scale-meta">
                <span className="scale-score">{shownScore}</span>
                {labelVisible ? <span className="scale-title">{entry.song.title}</span> : null}
                {labelVisible ? <span className="scale-artist">{entry.song.artist}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
