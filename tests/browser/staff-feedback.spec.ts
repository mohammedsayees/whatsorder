import { expect, test } from "@playwright/test";

test("staff can send feedback without their name and see the honesty note first", async ({ page }) => {
  let submitted: Record<string, string> | null = null;
  await page.route("**/__feedback", async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ success: "Sent without your name. You can follow it below." }) });
  });
  await page.goto("/?mode=staff-feedback");
  await page.getByRole("button", { name: "Send an idea or feedback" }).click();

  await page.getByLabel("What is it about?").selectOption("complaint");
  await page.getByLabel("Your message").fill("Fryer oil is changed too late on weekends.");
  await expect(page.getByText("What you write can still give you away", { exact: false })).toHaveCount(0);
  await page.getByLabel("Send without my name").check();
  await expect(page.getByText("What you write can still give you away", { exact: false })).toBeVisible();
  await page.getByLabel("Only the owner can read this").check();
  await page.getByRole("button", { name: "Send", exact: true }).click();

  await expect(page.getByRole("status")).toHaveText("Sent without your name. You can follow it below.");
  expect(submitted).toMatchObject({
    token: "staffTokenAAAAAAAAAAAAAAAAAAAAAAAA",
    category: "complaint",
    message: "Fryer oil is changed too late on weekends.",
    anonymous: "on",
    owner_only: "on"
  });
  // Ready for the next message, with the anonymous choice reset.
  await page.getByRole("button", { name: "Send an idea or feedback" }).click();
  await expect(page.getByLabel("Send without my name")).not.toBeChecked();
});

test("an error keeps the form open with the message", async ({ page }) => {
  await page.route("**/__feedback", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ error: "You can send up to 5 messages a day. Please try again tomorrow." }) })
  );
  await page.goto("/?mode=staff-feedback");
  await page.getByRole("button", { name: "Send an idea or feedback" }).click();
  await page.getByLabel("What is it about?").selectOption("process");
  await page.getByLabel("Your message").fill("Another idea");
  await page.getByLabel("Send without my name").check();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("You can send up to 5 messages a day. Please try again tomorrow.");
  await expect(page.getByLabel("Your message")).toHaveValue("Another idea");
  await expect(page.getByLabel("What is it about?")).toHaveValue("process");
  await expect(page.getByLabel("Send without my name")).toBeChecked();
});
