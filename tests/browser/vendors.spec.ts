import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

const id = (n: number) => `4a000000-0000-4000-8000-00000000000${n}`;

/** Answers each save in turn and records what was sent. */
async function answer(page: Page, ...replies: object[]) {
  const sent: Array<Record<string, string>> = [];
  await page.route("**/__vendors", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(replies[sent.length - 1] ?? {}) });
  });
  return sent;
}

test("a paid-out can go to a listed vendor, and a refused save keeps the form", async ({ page }) => {
  const sent = await answer(page, { duplicateWarning: "Is this a different payment?" }, { success: "Paid-out recorded." });
  await page.goto("/?mode=vendor-paid-out");
  await page.getByLabel("Amount").fill("180");
  await page.getByRole("combobox").click();
  await expect(page.getByText("Paid recently")).toBeVisible();
  await page.getByRole("option", { name: "Al Noor Vegetables" }).click();
  await page.getByLabel("Note").fill("invoice 1043");
  await page.getByRole("button", { name: "Record paid-out" }).click();
  await expect(page.getByRole("alert")).toContainText("Is this a different payment?");
  await expect(page.getByRole("combobox")).toHaveValue("Al Noor Vegetables");
  await expect(page.getByLabel("Amount")).toHaveValue("180");
  await page.getByLabel("Yes, this is").check();
  await page.getByRole("button", { name: "Record paid-out" }).click();
  await expect(page.getByLabel("Amount")).toHaveValue("");
  expect(sent[1]).toMatchObject({
    action: "cash", payee: "vendor", vendor_id: id(1), vendor_name: "", vendor_note: "invoice 1043", confirm_duplicate: "on"
  });
});

test("a new vendor is offered only when no name matches, old names included", async ({ page }) => {
  const sent = await answer(page, { success: "Paid-out recorded." });
  await page.goto("/?mode=vendor-paid-out");
  await page.getByLabel("Amount").fill("20");
  await page.getByRole("combobox").fill("noor  SHOP");
  await expect(page.getByRole("option")).toHaveText(["Al Noor Vegetables"]);
  await page.getByRole("combobox").fill("Al Noor Meat");
  await expect(page.getByText("Similar vendors")).toBeVisible();
  await page.getByRole("option", { name: /Add “Al Noor Meat”/ }).click();
  await page.getByRole("button", { name: "Record paid-out" }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ vendor_id: "", vendor_name: "Al Noor Meat" });
});

test("old payments get a vendor in one save, without the unticked ones", async ({ page }) => {
  const sent = await answer(page, { error: "Vendor not found" }, { success: "City Gas set on 6 payments." });
  await page.goto("/?mode=vendor-untagged");
  await expect(page.getByRole("checkbox")).toHaveCount(5);
  await page.getByRole("button", { name: "Show 2 more" }).click();
  await page.getByRole("checkbox").nth(1).uncheck();
  await page.getByRole("combobox").fill("city");
  await page.getByRole("option", { name: "City Gas" }).click();
  await expect(page.getByText("6 payments, AED 180.60")).toBeVisible();
  await page.getByRole("button", { name: "Set vendor" }).click();
  await expect(page.getByRole("alert")).toHaveText("Vendor not found");
  await expect(page.getByRole("checkbox").nth(1)).not.toBeChecked();
  await expect(page.getByRole("combobox")).toHaveValue("City Gas");
  await page.getByRole("button", { name: "Set vendor" }).click();
  await expect(page.getByRole("status")).toHaveText("City Gas set on 6 payments.");
  expect(sent[1]).toMatchObject({ action: "tidy", intent: "set", payee: "vendor", vendor_id: id(2) });
  expect(sent[1].cash_ids.split(",")).toEqual([0, 2, 3, 4, 5].map((n) => `4b000000-0000-4000-8000-00000000000${n}`));
  expect(sent[1].card_ids).toBe("4b000000-0000-4000-8000-000000000006");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("a text can be hidden as not a vendor and shown again", async ({ page }) => {
  const sent = await answer(page, { success: "“petrol” is hidden." }, { success: "“petrol” is back in the list." });
  await page.goto("/?mode=vendor-untagged");
  await page.getByRole("button", { name: "Not a vendor: petrol" }).click();
  await expect(page.getByRole("status")).toHaveText("“petrol” is hidden.");
  await page.goto("/?mode=vendor-untagged&hidden=1");
  await page.getByRole("button", { name: "Show again: petrol" }).click();
  await expect(page.getByRole("status")).toHaveText("“petrol” is back in the list.");
  expect(sent.map(({ intent, text }) => [intent, text])).toEqual([["hide", "petrol"], ["show", "petrol"]]);
});

test("merging shows what moves, and which vendor is kept", async ({ page }) => {
  const sent = await answer(page, { error: "This vendor was already merged into another one" });
  await page.goto("/?mode=vendor-merge");
  await expect(page.getByText("42 payments, AED 6,310, will move to Al Noor Vegetables.")).toBeVisible();
  await expect(page.getByText("This can’t be undone here.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Keep the other one/ }))
    .toHaveAttribute("href", `/admin/shifts/vendors/merge?from=${id(1)}&into=${id(3)}`);
  await page.getByRole("button", { name: "Merge vendors" }).click();
  await expect(page.getByRole("alert")).toHaveText("This vendor was already merged into another one");
  expect(sent[0]).toMatchObject({ action: "merge", duplicate_id: id(3), kept_id: id(1) });
});
