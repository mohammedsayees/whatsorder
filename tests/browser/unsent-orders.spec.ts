import { expect, test } from "@playwright/test";

async function queueOrders(page: import("@playwright/test").Page, count: number) {
  await page.context().setOffline(true);
  for (let index = 1; index <= count; index += 1) {
    await page.getByRole("button", { name: "Queue ticket" }).click();
    await expect(page.getByTestId("queue-count")).toHaveText(String(index));
  }
  await page.goto("about:blank");
  await page.context().setOffline(false);
}

test("any dashboard page sends orders saved offline, once, even with two tabs open", async ({ page, context }) => {
  const ids: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await context.route("**/__staff", async (route) => {
    ids.push(route.request().postDataJSON().clientOrderId);
    await held;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ success: "Saved", order: { id: "saved" } }) });
  });
  await page.goto("/?mode=queue");
  await queueOrders(page, 2);

  await page.goto("/?mode=unsent-notice");
  await expect(page.getByText("Sending 2 orders saved offline on this device…")).toBeVisible();
  const second = await context.newPage();
  await second.goto("/?mode=unsent-notice");
  await expect(second.getByText(/2 orders saved offline on this device, waiting to send/)).toBeVisible();
  release();
  await expect(page.getByText("All orders saved offline have been sent.")).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
});

test("an order the server refuses stays and asks staff to check it", async ({ page }) => {
  await page.route("**/__staff", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ error: "Item unavailable" }) })
  );
  await page.goto("/?mode=queue");
  await queueOrders(page, 1);
  await page.goto("/?mode=unsent-notice");
  await expect(page.getByText(/1 order saved offline could not be sent and needs checking/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Check orders" })).toHaveAttribute("href", "/admin/orders/new");
});
