import { expect, test } from "@playwright/test";

test("a refused close stays on the form, and a saved one opens the report", async ({ page }) => {
  const replies = [
    { error: "Settle rider cash before closing the shift" },
    { success: "Shift closed. Opening the report…", reportUrl: "/admin/shifts/shift-a/report?print=thermal" }
  ];
  await page.route("**/__vendors", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(replies.shift()) }));
  await page.goto("/?mode=shift-close");
  await page.getByLabel("Cash counted").fill("100");
  await page.getByLabel("Card terminal total").fill("0");
  const close = page.getByRole("button", { name: "Close shift" });
  await close.click();
  await expect(page.getByText("Settle rider cash before closing the shift")).toBeVisible();
  await expect(close).toBeEnabled();
  await close.click();
  await page.waitForURL("**/admin/shifts/shift-a/report?print=thermal");
});
