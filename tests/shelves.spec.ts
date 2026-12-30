import { test, expect } from "@playwright/test";

const ART = [
  "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/a8/2e/b4/a82eb490-f30a-a321-461a-0383c88fec95/00602537257607.rgb.jpg/600x600bb.jpg",
  "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/16/31/df/1631dfa3-6f2a-729e-1fd8-45fab54d5701/06UMGIM15532.rgb.jpg/600x600bb.jpg",
  "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/9b/61/f5/9b61f5e3-1add-7a2f-4e43-4b3a12e2f1da/190295978075.jpg/600x600bb.jpg",
  "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/13/7b/36/137b3634-9f03-12e9-cdb4-4d6d0a8a7d31/190295978082.jpg/600x600bb.jpg",
];

function makeStore(count: number) {
  const now = "2026-01-01T00:00:00.000Z";
  const ratings: Record<string, unknown> = {};
  for (let i = 0; i < count; i++) {
    const score =
      count <= 5
        ? ([100, 95, 88, 82, 70][i] ?? 70)
        : Math.min(100, 60 + (i % 41));
    const id = 1000 + i;
    ratings[String(id)] = {
      song: {
        id,
        title: `Song ${i + 1}`,
        artist: `Artist ${i % 7}`,
        album: `Album ${i % 5}`,
        genre: ["Pop", "Rock", "Jazz"][i % 3],
        year: String(2000 + (i % 20)),
        artworkUrl: ART[i % ART.length],
        previewUrl: "",
      },
      score,
      ratedAt: now,
      updatedAt: now,
    };
  }
  return { version: 1, ratings };
}

async function assertShelves(
  page: import("@playwright/test").Page,
  count: number,
) {
  // number shown equals number of songs
  await expect(page.locator(".shelf-item")).toHaveCount(count);

  // every song is on the shelf matching its score
  const mismatches = await page.evaluate(() => {
    const bad: string[] = [];
    for (const item of document.querySelectorAll<HTMLElement>(".shelf-item")) {
      const shelf = item.closest<HTMLElement>(".score-shelf");
      const shelfScore = Number(shelf?.dataset.scoreTarget);
      const label =
        item.getAttribute("aria-label") ||
        item.querySelector(".shelf-cover-button")?.getAttribute("aria-label") ||
        "";
      const m = label.match(/score (\d+)/);
      const score = m ? Number(m[1]) : NaN;
      if (!shelf || shelfScore !== score)
        bad.push(`${label} -> shelf ${shelfScore}`);
    }
    return bad;
  });
  expect(mismatches).toEqual([]);

  // no overlaps and none outside window
  const metrics = await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>(".shelf-item")];
    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        w: r.width,
        h: r.height,
      };
    });
    let overlaps = 0;
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i],
          b = rects[j];
        const ox = Math.max(
          0,
          Math.min(a.right, b.right) - Math.max(a.left, b.left),
        );
        const oy = Math.max(
          0,
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
        );
        if (ox > 2 && oy > 2) overlaps++;
      }
    }
    const doc = document.documentElement;
    const outside = rects.filter(
      (r) => r.left < -1 || r.right > doc.clientWidth + 1,
    ).length;
    return {
      overlaps,
      outside,
      clientWidth: doc.clientWidth,
      scrollWidth: doc.scrollWidth,
    };
  });
  expect(metrics.overlaps).toBe(0);
  expect(metrics.outside).toBe(0);
}

for (const size of [
  { name: "2560x1400", width: 2560, height: 1400 },
  { name: "1400x900", width: 1400, height: 900 },
  { name: "390x844", width: 390, height: 844 },
]) {
  for (const count of [3, 5, 14, 200]) {
    test(`shelves layout ${count} songs at ${size.name}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.addInitScript(
        (store) =>
          localStorage.setItem("music-ranking.ratings", JSON.stringify(store)),
        makeStore(count),
      );
      await page.goto("/");
      await page.getByRole("tab", { name: /Ranking/ }).click();
      await page.waitForTimeout(count === 200 ? 500 : 200);
      await assertShelves(page, count);
    });
  }
}

test("score is changed manually (no drag-to-rate)", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.addInitScript(
    (store) =>
      localStorage.setItem("music-ranking.ratings", JSON.stringify(store)),
    makeStore(5),
  );
  await page.goto("/");
  await page.getByRole("tab", { name: /Ranking/ }).click();

  const source = page
    .locator(".shelf-item")
    .filter({ hasText: "Song 3" })
    .locator(".shelf-cover-button");
  const targetShelf = page.locator('.score-shelf[data-score-target="100"]');
  await expect(source).toBeVisible();
  await source.scrollIntoViewIfNeeded();
  const sBox = await source.boundingBox();
  const tBox = await targetShelf.boundingBox();
  if (!sBox || !tBox) throw new Error("missing boxes");

  // Attempt drag: score should NOT change
  await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(tBox.x + tBox.width / 2, tBox.y + 10, { steps: 20 });
  await page.mouse.up();
  await expect(
    page
      .locator('.score-shelf[data-score-target="88"]')
      .locator(".shelf-item")
      .filter({ hasText: "Song 3" }),
  ).toBeVisible();

  // Manual edit via side panel
  await source.click();
  await expect(
    page.getByRole("button", { name: "Edit score 88 for Song 3" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit score 88 for Song 3" }).click();
  await page.getByLabel("Score for Song 3").fill("100");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page
      .locator('.score-shelf[data-score-target="100"]')
      .locator(".shelf-item")
      .filter({ hasText: "Song 3" }),
  ).toBeVisible();
});
