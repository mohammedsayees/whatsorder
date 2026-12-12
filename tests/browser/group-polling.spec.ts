import { test, expect } from "@playwright/test";

for (const [status, message] of [
  ["ordered", "Sam has placed the group order."],
  ["expired", "This group order has expired."],
  ["missing", "This group link isn't valid any more."]
]) {
  test(`a locked cart keeps polling until ${status}`, async ({ page }) => {
    let calls = 0;
    await page.route("**/api/group-orders/test-group", route => {
      calls++;
      if (calls > 1 && status === "missing") return route.fulfill({ status: 404 });
      return route.fulfill({ json: {
        status: calls === 1 ? "locked" : status, organiserName: "Sam", lines: [], participantCount: 0
      } });
    });
    await page.clock.install();
    await page.goto("/?mode=group");
    await expect(page.getByText("Sam is placing the order now.")).toBeVisible();
    await page.clock.runFor(6500);
    await expect(page.getByText(message)).toBeVisible();
    await page.clock.runFor(24000);
    expect(calls).toBe(2);
  });
}
