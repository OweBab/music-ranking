import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";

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
    previewUrl: "https://example.com/c.m4a",
  },
  {
    trackId: 104,
    trackName: "Delta Song",
    artistName: "Artist C",
    collectionName: "Album D",
    primaryGenreName: "Jazz",
    releaseDate: "2010-01-01T00:00:00Z",
    artworkUrl100: "https://picsum.photos/seed/d/100/100",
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

async function mockApis(page: Page) {
  await page.route("**/api/search**", async (route) => {
    const url = new URL(route.request().url());
    const term = (url.searchParams.get("term") || "").toLowerCase().trim();
    const words = term.split(/\s+/).filter(Boolean);
    const results = SONGS.filter((s) => {
      const hay = `${s.trackName} ${s.artistName}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ resultCount: results.length, results }),
    });
  });
  await page.route("https://example.com/*.m4a", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "audio/mp4",
      body: Buffer.from("fake"),
    });
  });
  await page.route("https://picsum.photos/**", async (route) => {
    const png = Buffer.from([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1,
      0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84,
      120, 156, 99, 248, 15, 0, 0, 1, 1, 0, 5, 0, 250, 175, 0, 0, 0, 0, 73, 69,
      78, 68, 174, 66, 96, 130,
    ]);
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: png,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.route("**/api/deezer/search/artist**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [{ id: 77, name: "Zed" }] }),
    });
  });
  await page.route("**/api/deezer/artist/77/related**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [{ id: 88, name: "Artist A" }] }),
    });
  });
  await page.route("**/api/deezer/artist/77/top**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [{ id: 1, title: "Top One", artist: { name: "Zed" } }],
      }),
    });
  });
  await page.route("**/api/deezer/artist/88/top**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [
          { id: 2, title: "Alpha Song", artist: { name: "Artist A" } },
          { id: 3, title: "Gamma Song", artist: { name: "Artist A" } },
        ],
      }),
    });
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (
      window as unknown as { __MR_TEST_MIN_INTERVAL_MS__?: number }
    ).__MR_TEST_MIN_INTERVAL_MS__ = 0;
    class FakeAudio extends EventTarget {
      src = "";
      currentTime = 0;
      duration = 30;
      preload = "";
      paused = true;
      play() {
        this.paused = false;
        this.dispatchEvent(new Event("play"));
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
        this.dispatchEvent(new Event("pause"));
      }
    }
    // @ts-ignore
    window.Audio = FakeAudio;
  });
  await mockApis(page);
});

test("search, rate, edit, remove, undo, and reload persistence", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByLabel("Search");
  await expect(search).toBeFocused();
  await search.fill("Song");
  await expect(page.getByText("Alpha Song")).toBeVisible();
  await page
    .getByRole("button", { name: "Play preview for Alpha Song" })
    .click();
  await expect(
    page.getByRole("button", { name: "Pause preview for Alpha Song" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Play preview for Beta Song" })
    .click();
  await expect(
    page.getByRole("button", { name: "Pause preview for Beta Song" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Play preview for Alpha Song" }),
  ).toBeVisible();

  await page
    .locator("li", { hasText: "Alpha Song" })
    .getByRole("button", { name: "Rate" })
    .click();
  const scoreInput = page.getByLabel("Score for Alpha Song");
  await expect(scoreInput).toBeFocused();
  await scoreInput.fill("88");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("button", { name: "Edit score 88 for Alpha Song" }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Edit score 88 for Alpha Song" })
    .click();
  await page.getByLabel("Score for Alpha Song").fill("91");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Edit score 91 for Alpha Song" }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Edit score 91 for Alpha Song" })
    .click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText('Removed "Alpha Song".')).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("button", { name: "Edit score 91 for Alpha Song" }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole("tab", { name: /Ranking/ }).click();
  await expect(page.getByText("Alpha Song")).toBeVisible();
  await page.getByRole("button", { name: "List" }).click();
  await expect(
    page.getByRole("button", { name: "Edit score 91 for Alpha Song" }),
  ).toBeVisible();
});

test("ranking ties, filters, summary, and no sideways scroll at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate((store) => {
    localStorage.setItem("music-ranking.ratings", JSON.stringify(store));
  }, makeStore());
  await page.reload();
  await page.getByRole("tab", { name: /Ranking/ }).click();
  await expect(page.getByText("5 songs rated")).toBeVisible();
  await expect(page.getByText(/Average 82/)).toBeVisible();
  await expect(page.getByText(/Most rated genre: Pop/)).toBeVisible();
  // Scale is default; switch to List for rank assertions
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.locator(".ranking-rank-number").nth(1)).toHaveText("2");
  await expect(page.locator(".ranking-rank-number").nth(2)).toHaveText("2");
  await expect(page.locator(".ranking-rank-number").nth(3)).toHaveText("4");

  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Genre").selectOption("Rock");
  await expect(page.getByText("2 of 5 songs")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("2 of 5 songs")).not.toBeVisible();

  const hasSidewaysScroll = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 2,
  );
  expect(hasSidewaysScroll).toBeFalsy();
});

test("backup restore, CSV and PNG export", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((store) => {
    localStorage.setItem("music-ranking.ratings", JSON.stringify(store));
  }, makeStore());
  await page.reload();
  await page.getByRole("tab", { name: /Ranking/ }).click();

  const [backupDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download backup" }).click(),
  ]);
  const backupPath = test.info().outputPath("backup.json");
  await backupDownload.saveAs(backupPath);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("tab", { name: /Ranking/ }).click();
  await expect(page.getByText("No rated songs yet.")).toBeVisible();
  const [fileChooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Restore backup", exact: true }).click(),
  ]);
  await fileChooser.setFiles(backupPath);
  await expect(page.getByText(/Backup restored/)).toBeVisible();
  await expect(page.getByText("Top One")).toBeVisible();

  await page.getByRole("button", { name: "Export" }).click();
  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  const csvPath = test.info().outputPath("ranking.csv");
  await csvDownload.saveAs(csvPath);
  const csvText = fs.readFileSync(csvPath, "utf8");
  expect(csvText).toContain(
    "Rank,Score,Title,Artist,Album,Genre,Year,Date rated,Artwork URL",
  );
  expect(csvText).toContain("Top One");

  await page.getByRole("button", { name: "Preview PNG" }).click();
  const preview = page.getByAltText("Ranking export preview");
  await expect(preview).toBeVisible();
  const width = await preview.evaluate(
    (img) => (img as HTMLImageElement).naturalWidth,
  );
  expect(width).toBe(1080);

  const [pngDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download PNG" }).click(),
  ]);
  const pngPath = test.info().outputPath("ranking.png");
  await pngDownload.saveAs(pngPath);
  const pngStat = fs.statSync(pngPath);
  expect(pngStat.size).toBeGreaterThan(1000);
});

test("discover new batch, rate and skip", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((store) => {
    localStorage.setItem("music-ranking.ratings", JSON.stringify(store));
  }, makeStore());
  await page.reload();
  await page.getByRole("tab", { name: "Discover" }).click();
  await page.getByRole("button", { name: "New batch" }).click();
  await expect(page.getByText("Alpha Song").first()).toBeVisible({
    timeout: 30000,
  });
  const cards = page.locator("li.discover-row");
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);

  // rate first suggestion
  const first = cards.first();
  await first.getByRole("button", { name: "Rate" }).click();
  await first.getByLabel(/Score for/).fill("77");
  await first.getByRole("button", { name: "Save" }).click();
  await expect(cards).toHaveCount(count - 1);

  // skip remaining first
  if ((await cards.count()) > 0) {
    await cards.first().getByRole("button", { name: "Skip" }).click();
    await expect(cards).toHaveCount(count - 2 < 0 ? 0 : count - 2);
  }
});
