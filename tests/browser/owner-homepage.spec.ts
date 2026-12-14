import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Exercise the same static fragments used by the Next landing route in the
// existing browser suite, without an account or a connection to Supabase.
const source = readFileSync("src/app/page.tsx", "utf8");
function fragment(name: string) {
  const start = source.split("const " + name + " = String.raw\u0060")[1];
  if (!start) throw new Error("Missing landing fragment " + name);
  return start.split("\u0060;")[0];
}

for (const width of [375, 1440]) {
  test("owner homepage at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setContent("<!doctype html><style>" + fragment("landingStyles") +
      "</style><body>" + fragment("landingMarkup") + "</body>");
    await page.addScriptTag({ content: fragment("landingScript") });
    await expect(page.locator(".hero-cta a").first()).toHaveAttribute("href", "/try?src=home");
    await expect(page.locator("#pricing")).toContainText("AED 99");
    await expect(page.locator("#pricing")).toContainText("4 staff accounts");
    for (const lang of ["en", "ar", "ml"]) {
      await page.locator('[data-lang="' + lang + '"]').first().evaluate((el) => (el as HTMLElement).click());
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
      await expect(page.locator(".hero h1")).toContainText(
        lang === "en" ? "Run your restaurant" : lang === "ar" ? "مطعمك" : "ഒരിടത്തുനിന്ന്"
      );
      for (const selector of [".hero h1", ".wo-board", ".wo-report", ".wo-proof .container"]) {
        const box = await page.locator(selector).boundingBox();
        expect(box, selector).toBeTruthy();
        expect(box!.x).toBeGreaterThanOrEqual(-1);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      }
      for (const key of ["team", "finance", "close", "orders"]) {
        await page.locator("#tab-" + key).click();
        await expect(page.locator("#panel-" + key)).toBeVisible();
        await expect(page.locator("#featSwitch .panel:visible")).toHaveCount(1);
      }
    }
  });
}
