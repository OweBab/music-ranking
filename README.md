# Music Ranking

A local-first music rating app for searching songs, scoring them from 1 to 100, and building a personal ranking.

This project uses the iTunes Search API and the Deezer API for music lookup/discovery. It is not affiliated with, endorsed by, or sponsored by Apple or Deezer.

## What it does

- Search songs (iTunes Search API) with previews when available.
- Rate songs on a 1-100 scale, edit scores, remove ratings, and undo recent changes.
- View ratings as a score-shelf ranking (or list view), with filtering/sorting.
- Export rankings as CSV or PNG.
- Get discovery suggestions based on your existing ratings (Deezer seeds + iTunes matching).
- Back up and restore ratings/skips as JSON.

## Tech

- Vite + React + TypeScript
- Plain CSS
- Vitest (unit tests) + Playwright (browser tests)

## Setup

```bash
npm install
```

## Run locally

```bash
npm run dev
```

The app runs on `http://127.0.0.1:5173` (port is fixed in Vite config).

On Windows, you can also use `Start Music Ranking.cmd`.

## Commands

```bash
npm run dev          # Start local dev server
npm run build        # Typecheck and production build
npm run preview      # Preview production build
npm run test         # Run unit tests (Vitest)
npm run lint         # Run oxlint
npm run format       # Format with Prettier
npm run format:check # Check formatting
```

## How data is stored

- Ratings are stored in browser `localStorage` (local to your browser/profile).
- Skipped Discover suggestions are stored separately in `localStorage`.
- Backup/restore uses a JSON file you download/upload yourself.
- No server database is included.

## API / hosting limitation

The app calls local `/api/*` endpoints that are proxied by the Vite dev server:

- `/api/search` -> iTunes Search API
- `/api/deezer/*` -> Deezer API
- `/api/artwork` -> Apple artwork image proxy (used for PNG export)

Because of this, a static hosted build will need its own backend/proxy for those endpoints.

## Limitations

- Search/preview/discovery depend on third-party API availability and rate limits.
- iTunes preview clips are not available for every track.
- Discovery suggestions are heuristic (based on your ratings) and may not always be a good match.
- Browser localStorage can be cleared by the user/browser settings.
- No authentication or multi-device sync.

## License

MIT (see `LICENSE`).
