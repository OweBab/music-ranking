import { useEffect, useState } from "react";
import type { Song } from "../types/song.ts";

type Props = {
  song: Song | null;
  isPlaying: boolean;
  progress: number;
  onTogglePlay: () => void;
};

function toProxyUrl(url: string): string {
  if (!url) return url;
  // In dev, use the local proxy to avoid CORS/canvas taint issues.
  // In static builds (GitHub Pages) there is no proxy; load directly.
  if (import.meta.env.DEV) return `/api/artwork?url=${encodeURIComponent(url)}`;
  return url;
}

function rgbToTint(r: number, g: number, b: number): string {
  // mix heavily with warm off-white (#F6F3EE) for a very soft tint
  const mix = 0.12;
  const br = 246,
    bg = 243,
    bb = 238;
  const nr = Math.round(r * mix + br * (1 - mix));
  const ng = Math.round(g * mix + bg * (1 - mix));
  const nb = Math.round(b * mix + bb * (1 - mix));
  return `rgb(${nr}, ${ng}, ${nb})`;
}

async function sampleColor(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 8;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, 8, 8);
        const data = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0,
          g = 0,
          b = 0,
          count = 0;
        for (let i = 0; i < data.length; i += 4) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count++;
        }
        if (!count) {
          resolve(null);
          return;
        }
        resolve(
          rgbToTint(
            Math.round(r / count),
            Math.round(g / count),
            Math.round(b / count),
          ),
        );
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = toProxyUrl(url);
  });
}

export default function NowPlayingBar({
  song,
  isPlaying,
  progress,
  onTogglePlay,
}: Props) {
  const [tint, setTint] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!song?.artworkUrl) {
      setTint(null);
      return;
    }
    sampleColor(song.artworkUrl).then((color) => {
      if (!cancelled) setTint(color);
    });
    return () => {
      cancelled = true;
    };
  }, [song?.artworkUrl, song?.id]);

  if (!song) return null;

  return (
    <div
      className="now-playing"
      style={tint ? { backgroundColor: tint } : undefined}
      role="region"
      aria-label="Now playing"
    >
      <div className="now-playing-inner">
        {song.artworkUrl ? (
          <img
            className="now-playing-art"
            src={song.artworkUrl}
            alt=""
            width={44}
            height={44}
          />
        ) : (
          <div
            className="now-playing-art now-playing-art-empty"
            aria-hidden="true"
          />
        )}
        <div className="now-playing-meta">
          <p className="now-playing-title">{song.title}</p>
          <p className="now-playing-artist">{song.artist}</p>
          {song.appleMusicUrl ? (
            <a className="apple-link apple-link-compact" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
              Listen on Apple Music
            </a>
          ) : null}
        </div>
        <div className="now-playing-controls">
          <button
            type="button"
            className="small-button"
            onClick={onTogglePlay}
            aria-label={
              isPlaying ? `Pause ${song.title}` : `Play ${song.title}`
            }
          >
            {isPlaying ? "Pause" : "Play"}
          </button>
        </div>
      </div>
      <div className="now-playing-progress" aria-hidden="true">
        <div
          className="now-playing-progress-bar"
          style={{ width: `${Math.max(0, Math.min(progress, 1)) * 100}%` }}
        />
      </div>
    </div>
  );
}
