# Music Ranking

<p><img src="public/logo.svg" alt="Music Ranking logo" width="96" height="96"></p>

A local-first music rating app for searching songs, scoring them from 1 to 100, and building a personal ranking.

Live site: https://owebab.github.io/music-ranking/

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

## API / hosting notes

- In local development, the app uses Vite dev-server proxy endpoints (`/api/search`, `/api/deezer/*`, `/api/artwork`).
- In the static GitHub Pages build, search uses the iTunes API directly (CORS/JSONP support), Discover uses Deezer JSONP, and artwork/PNG export uses direct image loading where CORS allows. No keys or paid services are used.

## Limitations

- Search/preview/discovery depend on third-party API availability and rate limits.
- iTunes preview clips are not available for every track.
- Discovery suggestions are heuristic (based on your ratings) and may not always be a good match.
- Browser localStorage can be cleared by the user/browser settings.
- No authentication or multi-device sync.

## License

MIT (see `LICENSE`).
