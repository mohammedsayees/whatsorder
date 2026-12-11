import { expect, test } from "@playwright/test";

const installCard = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "Install the dashboard app" });
const alertsCard = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "New order alerts" });

test("Install app uses the browser's install prompt and hides once installed", async ({ page }) => {
  await page.goto("/?mode=dashboard-app");
  await expect(installCard(page)).toBeVisible();

  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };
    (window as unknown as { prompted: boolean }).prompted = false;
    event.prompt = async () => {
      (window as unknown as { prompted: boolean }).prompted = true;
    };
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
  });
  await installCard(page).getByRole("button", { name: "Install app" }).click();
  await expect(installCard(page)).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { prompted: boolean }).prompted)).toBe(true);
});

test("without a browser prompt it says How to install and shows phone and computer steps; Not now is remembered", async ({ page }) => {
  await page.goto("/?mode=dashboard-app");
  await expect(installCard(page).getByRole("button", { name: "Install app" })).toHaveCount(0);
  await installCard(page).getByRole("button", { name: "How to install" }).click();
  await expect(installCard(page).getByRole("status")).toContainText("address bar");

  await installCard(page).getByRole("button", { name: "Not now" }).click();
  await expect(installCard(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Get the dashboard app" })).toHaveCount(0);
  // The staff card's "Not now" is separate.
  expect(await page.evaluate(() => window.localStorage.getItem("staff-install-dismissed-at"))).toBeNull();
});

test("new order alerts: offered with Turn on, and Not now hides it", async ({ page }) => {
  // Headless Chromium reports "denied"; a real browser starts at "default".
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
  });
  await page.goto("/?mode=dashboard-app");
  await expect(alertsCard(page)).toBeVisible();
  await expect(alertsCard(page).getByRole("button", { name: "Turn on alerts" })).toBeVisible();

  await alertsCard(page).getByRole("button", { name: "Not now" }).click();
  await expect(alertsCard(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Get the dashboard app" })).toBeVisible();
  await expect(alertsCard(page)).toHaveCount(0);
});

test("blocked notifications explain how to allow them", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "denied" });
  });
  await page.goto("/?mode=dashboard-app");
  await expect(alertsCard(page)).toContainText("Notifications are blocked");
  await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
});

test("iPhone in Safari (not installed) is told to add it to the home screen first", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  });
  const page = await context.newPage();
  // Safari outside a home-screen app has no Web Push.
  await page.addInitScript(() => {
    delete (window as unknown as { PushManager?: unknown }).PushManager;
  });
  await page.goto("/?mode=dashboard-app");
  await expect(installCard(page)).toContainText("Add to Home Screen");
  await expect(alertsCard(page)).toContainText("Add to Home Screen");
  await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
  await context.close();
});

test("both cards stay out of the way when opened as the installed app with alerts unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query === "(display-mode: standalone)" ? ({ matches: true } as MediaQueryList) : original(query);
    delete (window as unknown as { PushManager?: unknown }).PushManager;
  });
  await page.goto("/?mode=dashboard-app");
  await page.waitForTimeout(200);
  await expect(page.getByRole("heading", { name: "Get the dashboard app" })).toHaveCount(0);
  await expect(alertsCard(page)).toHaveCount(0);
});

test("inside WhatsApp's built-in browser it says to open the page in Chrome first", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.25"
  });
  const page = await context.newPage();
  await page.goto("/?mode=dashboard-app");
  await expect(installCard(page)).toContainText("Open in Chrome");
  await expect(installCard(page).getByRole("button", { name: /Install app|How to install/ })).toHaveCount(0);
  await context.close();
});

test("inside an iPhone app's built-in browser it says to open the page in Safari", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]"
  });
  const page = await context.newPage();
  await page.goto("/?mode=dashboard-app");
  await expect(installCard(page)).toContainText("Open in Safari");
  await context.close();
});

test("already installed: says to open it from the home screen; a fresh prompt brings Install back", async ({ page }) => {
  await page.addInitScript(() => {
    (navigator as unknown as { getInstalledRelatedApps: () => Promise<unknown[]> }).getInstalledRelatedApps = async () => [
      { platform: "webapp", url: "/manifest.webmanifest" }
    ];
  });
  await page.goto("/?mode=dashboard-app");
  await expect(installCard(page)).toContainText("Already installed");
  await expect(installCard(page)).toContainText("Open WhatsOrder");
  await expect(installCard(page).getByRole("button", { name: /Install app|How to install/ })).toHaveCount(0);

  // Uninstalled meanwhile: Chrome offers the prompt again.
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };
    event.prompt = async () => undefined;
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
  });
  await expect(installCard(page).getByRole("button", { name: "Install app" })).toBeVisible();
});
