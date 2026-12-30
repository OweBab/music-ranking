import type { RankedSong } from "./ranking.ts";

export type ImageExportOptions = {
  title: string;
  dateLabel: string;
  entries: RankedSong[];
};

type LoadedImage = HTMLImageElement | null;

const WIDTH = 1080;
const MARGIN = 56;
const BG = "#F6F3EE";
const TEXT = "#1B1A18";
const MUTED = "#5F5A55";
const BORDER = "#D9D3CB";
const BORDER_LIGHT = "#E4DFD8";
const PLACEHOLDER = "#E7E2DB";

function isAppleArtworkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "mzstatic.com" ||
        url.hostname.endsWith(".mzstatic.com"))
    );
  } catch {
    return false;
  }
}

function proxiedArtworkUrl(value: string): string {
  return `/api/artwork?url=${encodeURIComponent(value)}`;
}

function loadImage(
  src: string,
  crossOrigin?: "anonymous" | "use-credentials",
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (crossOrigin) {
      image.crossOrigin = crossOrigin;
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image failed to load"));
    image.src = src;
  });
}

export async function loadArtworkImage(url: string): Promise<LoadedImage> {
  if (!url) {
    return null;
  }

  try {
    return await loadImage(url, "anonymous");
  } catch {
    // Try proxied URL for Apple artwork hosts (dev proxy / local).
  }

  if (import.meta.env.DEV && isAppleArtworkUrl(url)) {
    try {
      return await loadImage(proxiedArtworkUrl(url), "anonymous");
    } catch {
      return null;
    }
  }

  return null;
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  const ellipsis = "...";
  let trimmed = text.trim();
  while (trimmed.length > 0) {
    trimmed = trimmed.slice(0, -1);
    const candidate = `${trimmed.trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      return candidate;
    }
  }
  return ellipsis;
}

function drawPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  ctx.fillStyle = PLACEHOLDER;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = BORDER_LIGHT;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

function drawArtwork(
  ctx: CanvasRenderingContext2D,
  image: LoadedImage,
  x: number,
  y: number,
  size: number,
): void {
  if (!image) {
    drawPlaceholder(ctx, x, y, size);
    return;
  }
  try {
    ctx.drawImage(image, x, y, size, size);
  } catch {
    drawPlaceholder(ctx, x, y, size);
  }
}

function drawDivider(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.strokeStyle = BORDER_LIGHT;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y + 0.5);
  ctx.lineTo(WIDTH - MARGIN, y + 0.5);
  ctx.stroke();
}

async function waitForFonts(): Promise<void> {
  if ("fonts" in document) {
    await document.fonts.ready;
  }
}

export async function renderRankingImage(
  options: ImageExportOptions,
): Promise<HTMLCanvasElement> {
  await waitForFonts();

  const images = await Promise.all(
    options.entries.map((entry) =>
      loadArtworkImage(entry.ratedSong.song.artworkUrl),
    ),
  );

  const lead = options.entries[0];
  const rest = options.entries.slice(1);
  const leadHeight = lead ? 220 : 0;
  const rowHeight = 96;
  const headerHeight = 168;
  const footerHeight = 40;
  const height =
    headerHeight +
    (lead ? leadHeight : 0) +
    rest.length * rowHeight +
    footerHeight +
    (lead && rest.length > 0 ? 16 : 0);

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = Math.max(height, 360);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not available.");
  }

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header
  ctx.fillStyle = TEXT;
  ctx.font = "600 44px Fraunces, Georgia, serif";
  ctx.fillText(
    truncateText(ctx, options.title || "My ranking", WIDTH - MARGIN * 2),
    MARGIN,
    72,
  );

  ctx.fillStyle = MUTED;
  ctx.font = "400 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(options.dateLabel, MARGIN, 104);

  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, 132.5);
  ctx.lineTo(WIDTH - MARGIN, 132.5);
  ctx.stroke();

  let y = headerHeight;

  if (lead) {
    const image = images[0] ?? null;
    const artSize = 160;
    const rankX = MARGIN;
    const artX = MARGIN + 56;
    const textX = artX + artSize + 28;
    const scoreX = WIDTH - MARGIN;

    ctx.fillStyle = TEXT;
    ctx.font = "600 42px Fraunces, Georgia, serif";
    ctx.fillText(String(lead.rank), rankX, y + 42);

    drawArtwork(ctx, image, artX, y, artSize);

    ctx.fillStyle = TEXT;
    ctx.font = "600 34px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    const titleMax = scoreX - textX - 120;
    ctx.fillText(
      truncateText(ctx, lead.ratedSong.song.title, titleMax),
      textX,
      y + 40,
    );

    ctx.fillStyle = MUTED;
    ctx.font = "400 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(
      truncateText(ctx, lead.ratedSong.song.artist, titleMax),
      textX,
      y + 76,
    );

    const meta = [lead.ratedSong.song.album, lead.ratedSong.song.year || ""]
      .filter((v) => v.trim() !== "")
      .join(" · ");
    ctx.fillStyle = MUTED;
    ctx.font = "400 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(truncateText(ctx, meta, titleMax), textX, y + 108);

    ctx.fillStyle = TEXT;
    ctx.font = "600 52px Fraunces, Georgia, serif";
    const scoreText = String(lead.ratedSong.score);
    const scoreWidth = ctx.measureText(scoreText).width;
    ctx.fillText(scoreText, scoreX - scoreWidth, y + 56);

    y += leadHeight;
    drawDivider(ctx, y - 16);
  }

  rest.forEach((entry, index) => {
    const image = images[index + 1] ?? null;
    const rowY = y + index * rowHeight;
    const rankX = MARGIN;
    const artX = MARGIN + 52;
    const artSize = 56;
    const textX = artX + artSize + 20;
    const scoreX = WIDTH - MARGIN;

    ctx.fillStyle = MUTED;
    ctx.font = "600 24px Fraunces, Georgia, serif";
    ctx.fillText(String(entry.rank), rankX, rowY + 36);

    drawArtwork(ctx, image, artX, rowY + 12, artSize);

    ctx.fillStyle = TEXT;
    ctx.font = "600 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    const titleMax = scoreX - textX - 90;
    ctx.fillText(
      truncateText(ctx, entry.ratedSong.song.title, titleMax),
      textX,
      rowY + 36,
    );

    ctx.fillStyle = MUTED;
    ctx.font = "400 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(
      truncateText(ctx, entry.ratedSong.song.artist, titleMax),
      textX,
      rowY + 62,
    );

    ctx.fillStyle = TEXT;
    ctx.font = "600 34px Fraunces, Georgia, serif";
    const scoreText = String(entry.ratedSong.score);
    const scoreWidth = ctx.measureText(scoreText).width;
    ctx.fillText(scoreText, scoreX - scoreWidth, rowY + 44);

    drawDivider(ctx, rowY + rowHeight - 8);
  });

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not create image file."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}
