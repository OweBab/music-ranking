import { useEffect, useRef, useState } from "react";
import { buildCsv, getCsvFilename, selectTopN } from "../lib/export.ts";
import { canvasToPngBlob, renderRankingImage } from "../lib/exportImage.ts";
import type { RankedSong } from "../lib/ranking.ts";

type ExportPanelProps = {
  overallRanked: RankedSong[];
  displayedRanking: RankedSong[];
  filtersActive: boolean;
  onClose: () => void;
};

type IncludeOption = "all" | "filtered";
type TopNOption = 10 | 25 | 50;

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function todayLabel(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function ExportPanel({
  overallRanked,
  displayedRanking,
  filtersActive,
  onClose,
}: ExportPanelProps) {
  const [include, setInclude] = useState<IncludeOption>(
    filtersActive ? "filtered" : "all",
  );
  const [topN, setTopN] = useState<TopNOption>(10);
  const [title, setTitle] = useState("My ranking");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const selectedEntries =
    include === "filtered" ? displayedRanking : overallRanked;
  const imageEntries = selectTopN(overallRanked, topN);

  const clearPreview = () => {
    setPreviewUrl((old) => {
      if (old) {
        URL.revokeObjectURL(old);
      }
      return null;
    });
  };

  const handleDownloadCsv = () => {
    setExportError(null);
    const csv = buildCsv(selectedEntries);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    downloadBlob(getCsvFilename(), blob);
  };

  const createPreview = async (): Promise<string | null> => {
    setExportError(null);
    setPreviewBusy(true);
    try {
      const canvas = await renderRankingImage({
        title: title.trim() || "My ranking",
        dateLabel: todayLabel(),
        entries: imageEntries,
      });
      const blob = await canvasToPngBlob(canvas);
      const url = URL.createObjectURL(blob);
      setPreviewUrl((old) => {
        if (old) {
          URL.revokeObjectURL(old);
        }
        return url;
      });
      return url;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not create image.";
      setExportError(message);
      return null;
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleDownloadPng = async () => {
    const url = previewUrl ?? (await createPreview());
    if (!url) {
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.download = `music-ranking-${todayLabel()}.png`;
    document.body.append(link);
    link.click();
    link.remove();
  };

  return (
    <div
      className="export-panel"
      tabIndex={-1}
      ref={panelRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      aria-label="Export ranking"
    >
      <div className="export-panel-header">
        <p className="export-panel-title">Export</p>
        <button
          type="button"
          className="small-button small-button-muted"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="export-grid">
        <div className="export-section">
          <p className="export-section-title">Spreadsheet</p>
          <label className="filter-field">
            <span className="filter-label">Include</span>
            <select
              className="filter-select"
              value={include}
              onChange={(event) =>
                setInclude(event.target.value as IncludeOption)
              }
            >
              <option value="all">All rated songs</option>
              <option value="filtered">Current filtered view</option>
            </select>
          </label>
          <p className="export-note">
            {selectedEntries.length}{" "}
            {selectedEntries.length === 1 ? "song" : "songs"} in CSV.
          </p>
          <div className="export-actions">
            <button
              type="button"
              className="small-button"
              onClick={handleDownloadCsv}
              disabled={selectedEntries.length === 0}
            >
              Download CSV
            </button>
          </div>
        </div>

        <div className="export-section">
          <p className="export-section-title">Image</p>
          <label className="filter-field">
            <span className="filter-label">Top</span>
            <select
              className="filter-select"
              value={topN}
              onChange={(event) => {
                setTopN(Number(event.target.value) as TopNOption);
                clearPreview();
              }}
            >
              <option value={10}>Top 10</option>
              <option value={25}>Top 25</option>
              <option value={50}>Top 50</option>
            </select>
          </label>
          <label className="filter-field">
            <span className="filter-label">Title</span>
            <input
              className="filter-input"
              type="text"
              value={title}
              maxLength={60}
              onChange={(event) => {
                setTitle(event.target.value);
                clearPreview();
              }}
            />
          </label>
          <p className="export-note">
            {imageEntries.length} {imageEntries.length === 1 ? "song" : "songs"}{" "}
            in image.
          </p>
          <div className="export-actions">
            <button
              type="button"
              className="small-button"
              onClick={() => {
                void createPreview();
              }}
              disabled={imageEntries.length === 0 || previewBusy}
            >
              {previewBusy ? "Preparing..." : "Preview PNG"}
            </button>
            <button
              type="button"
              className="small-button"
              onClick={() => {
                void handleDownloadPng();
              }}
              disabled={imageEntries.length === 0 || previewBusy}
            >
              Download PNG
            </button>
          </div>
        </div>
      </div>

      {exportError ? (
        <p className="rating-error" role="alert">
          {exportError}
        </p>
      ) : null}

      {previewUrl ? (
        <div className="export-preview">
          <p className="filter-label">Preview</p>
          <img
            src={previewUrl}
            alt="Ranking export preview"
            className="export-preview-image"
          />
        </div>
      ) : null}
    </div>
  );
}
