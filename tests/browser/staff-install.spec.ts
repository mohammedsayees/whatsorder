import { expect, test } from "@playwright/test";

const card = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Install the staff app" });

test("Install app uses the browser's install prompt and hides once installed", async ({ page }) => {
  await page.goto("/?mode=staff-install");
  await expect(card(page)).toBeVisible();

  // Chrome fires beforeinstallprompt; fake one that the user accepts.
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };
    (window as unknown as { prompted: boolean }).prompted = false;
    event.prompt = async () => {
      (window as unknown as { prompted: boolean }).prompted = true;
    };
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
  });
  await card(page).getByRole("button", { name: "Install app" }).click();
  await expect(card(page)).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { prompted: boolean }).prompted)).toBe(true);
});

test("without a browser prompt it says How to install and shows the menu steps; Not now hides it after reload", async ({ page }) => {
  await page.goto("/?mode=staff-install");
  await expect(page.getByRole("button", { name: "Install app" })).toHaveCount(0);
  await page.getByRole("button", { name: "How to install" }).click();
  await expect(page.getByRole("status")).toContainText("Add to Home screen");

  await page.getByRole("button", { name: "Not now" }).click();
  await expect(card(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: /staff app/i })).toHaveCount(0);
});

test("iPhone gets Share → Add to Home Screen steps", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  });
  const page = await context.newPage();
  await page.goto("/?mode=staff-install");
  await expect(card(page)).toContainText("Add to Home Screen");
  await expect(page.getByRole("button", { name: /Install app|How to install/ })).toHaveCount(0);
  await context.close();
});

test("hidden when already opened as the installed app", async ({ page }) => {
  await page.emulateMedia({ media: "screen" });
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query === "(display-mode: standalone)" ? ({ matches: true } as MediaQueryList) : original(query);
  });
  await page.goto("/?mode=staff-install");
  await page.waitForTimeout(200);
  await expect(page.getByRole("heading", { name: /staff app/i })).toHaveCount(0);
});
