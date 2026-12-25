import { expect, test } from "@playwright/test";

test("offline New order saves the sale, prints it, and returns to the live screen when the site is back", async ({ page }) => {
  await page.addInitScript(() => {
    const printed: string[] = [];
    (window as unknown as { printed: string[] }).printed = printed;
    const srcdoc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "srcdoc")!;
    Object.defineProperty(HTMLIFrameElement.prototype, "srcdoc", {
      get() { return srcdoc.get!.call(this); },
      set(value: string) { printed.push(value); srcdoc.set!.call(this, value); }
    });
  });
  await page.clock.install();
  let online = false;
  let sent = 0;
  // Wi-Fi is up but the internet isn't: navigator.onLine stays true.
  await page.route("**/manifest.json", (route) => (online ? route.fulfill({ status: 200 }) : route.abort()));
  await page.route("**/__staff", (route) => { sent += 1; return route.abort(); });
  await page.route("**/admin/orders/new", (route) => route.fulfill({ contentType: "text/html", body: "live screen" }));

  await page.goto("/?mode=offline-pos");
  await expect(page.getByRole("heading", { name: "New order · offline" })).toBeVisible();
  await page.getByRole("button", { name: /Test tea/ }).click();
  await page.getByRole("button", { name: /^Pay AED/ }).click();
  await page.getByLabel("Print customer bill").check();
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await expect(page.getByText(/1 order saved on this/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reprint KOT" })).toBeVisible();
  const printed = await page.evaluate(() => (window as unknown as { printed: string[] }).printed);
  expect(printed).toHaveLength(1);
  expect(printed[0]).toContain("PROVISIONAL BILL");
  expect(printed[0]).toContain("KOT / KITCHEN COPY");

  // A bill in progress is never interrupted.
  await page.getByRole("button", { name: /Test tea/ }).click();
  await expect(page.getByText("Draft saved on this device")).toBeVisible();
  online = true;
  await page.clock.runFor(35_000);
  await expect(page.getByRole("heading", { name: "New order · internet is back" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reconnect now" })).toBeVisible();
  expect(sent).toBe(0);

  await page.getByRole("button", { name: "Send KOT" }).first().click();
  await expect(page.getByText(/2 orders saved on this/)).toBeVisible();
  await expect.poll(async () => {
    await page.clock.runFor(10_000).catch(() => {});
    return page.url();
  }).toContain("/admin/orders/new");
});
