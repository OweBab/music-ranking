import { test } from "@playwright/test";

const SONGS = [
  {
    trackId: 101,
    trackName: "Alpha Song",
    artistName: "Artist A",
    collectionName: "Album A",
    primaryGenreName: "Pop",
    releaseDate: "2020-01-01T00:00:00Z",
    artworkUrl100: "https://picsum.photos/seed/a/100/100",
    previewUrl: "https://example.com/a.m4a",
  },
  {
    trackId: 102,
    trackName: "Beta Song",
    artistName: "Artist B",
    collectionName: "Album B",
    primaryGenreName: "Rock",
    releaseDate: "1999-01-01T00:00:00Z",
    artworkUrl100: "https://picsum.photos/seed/b/100/100",
    previewUrl: "https://example.com/b.m4a",
  },
  {
    trackId: 103,
    trackName: "Gamma Song",
    artistName: "Artist A",
    collectionName: "Album C",
    primaryGenreName: "Pop",
    releaseDate: "2021-01-01T00:00:00Z",
    artworkUrl100: "https://picsum.photos/seed/c/100/100",
    previewUrl: "",
  },
];

function makeStore() {
  const now = "2026-01-01T00:00:00.000Z";
  const ratings: Record<string, unknown> = {};
  const items = [
    {
      id: 201,
      title: "Top One",
      artist: "Zed",
      album: "A",
      genre: "Pop",
      year: "2020",
      artworkUrl: "https://picsum.photos/seed/t1/600/600",
      previewUrl: "https://example.com/1.m4a",
      score: 95,
    },
    {
      id: 202,
      title: "Top Two",
      artist: "Alpha",
      album: "B",
      genre: "Rock",
      year: "1995",
      artworkUrl: "https://picsum.photos/seed/t2/600/600",
      previewUrl: "https://example.com/2.m4a",
      score: 90,
    },
    {
      id: 203,
      title: "Tie Also",
      artist: "Beta",
      album: "C",
      genre: "Rock",
      year: "1998",
      artworkUrl: "https://picsum.photos/seed/t3/600/600",
      previewUrl: "https://example.com/3.m4a",
      score: 90,
    },
    {
      id: 204,
      title: "Mid Song",
      artist: "Gamma",
      album: "D",
      genre: "Jazz",
      year: "2011",
      artworkUrl: "https://picsum.photos/seed/t4/600/600",
      previewUrl: "https://example.com/4.m4a",
      score: 75,
    },
    {
      id: 205,
      title: "Low Song",
      artist: "Delta",
      album: "E",
      genre: "Pop",
      year: "2001",
      artworkUrl: "https://picsum.photos/seed/t5/600/600",
      previewUrl: "https://example.com/5.m4a",
      score: 60,
    },
  ];
  for (const item of items) {
    ratings[String(item.id)] = {
      song: {
        id: item.id,
        title: item.title,
        artist: item.artist,
        album: item.album,
        genre: item.genre,
        year: item.year,
        artworkUrl: item.artworkUrl,
        previewUrl: item.previewUrl,
      },
      score: item.score,
      ratedAt: now,
      updatedAt: now,
    };
  }
  return { version: 1, ratings };
}

test("capture screenshots", async ({ page }) => {
  await page.addInitScript(() => {
    (
      window as unknown as { __MR_TEST_MIN_INTERVAL_MS__?: number }
    ).__MR_TEST_MIN_INTERVAL_MS__ = 0;
  });
  await page.route("**/api/search**", async (route) => {
    const url = new URL(route.request().url());
    const term = (url.searchParams.get("term") || "").toLowerCase().trim();
    const words = term.split(/\s+/).filter(Boolean);
    const results = SONGS.filter((s) =>
      words.every((w) =>
        `${s.trackName} ${s.artistName}`.toLowerCase().includes(w),
      ),
    );
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ resultCount: results.length, results }),
    });
  });
  await page.route("https://picsum.photos/**", async (route) => {
    const png = Buffer.from([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 64,
      0, 0, 0, 64, 8, 6, 0, 0, 0, 170, 105, 113, 222, 0, 0, 0, 6, 98, 75, 71,
      68, 0, 255, 0, 255, 0, 255, 160, 189, 167, 147, 0, 0, 0, 9, 112, 72, 89,
      115, 0, 0, 11, 19, 0, 0, 11, 19, 1, 0, 154, 156, 24, 0, 0, 0, 26, 73, 68,
      65, 84, 120, 156, 237, 193, 1, 1, 0, 0, 0, 130, 32, 255, 175, 110, 72, 64,
      1, 0, 0, 0, 0, 0, 0, 0, 0, 190, 3, 0, 1, 0, 0, 1, 0, 0, 0, 0, 73, 69, 78,
      68, 174, 66, 96, 130,
    ]);
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: png,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.route("**/api/deezer/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [] }),
    });
  });

  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.screenshot({
    path: "screenshots/01-search-empty.png",
    fullPage: true,
  });

  await page.getByLabel("Search").fill("Song");
  await page.getByText("Alpha Song").waitFor();
  await page.screenshot({
    path: "screenshots/02-search-results.png",
    fullPage: true,
  });

  await page.evaluate(
    (store) =>
      localStorage.setItem("music-ranking.ratings", JSON.stringify(store)),
    makeStore(),
  );
  await page.reload();
  await page.getByRole("tab", { name: /Ranking/ }).click();
  await page.screenshot({
    path: "screenshots/03-ranking-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "screenshots/04-ranking-phone.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByRole("tab", { name: "Discover" }).click();
  await page.screenshot({
    path: "screenshots/05-discover.png",
    fullPage: true,
  });
});
