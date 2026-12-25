import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { PRODUCTION_APP_URL } from "@/lib/public-app-url";

const root = fileURLToPath(new URL("../../", import.meta.url));

// whatsorder.app is not ours. A default pointing there would send customers,
// or riders sharing their location, to someone else's site.
it("never uses whatsorder.app as an address", () => {
  const sources = readdirSync(`${root}src`, { recursive: true, encoding: "utf8" })
    .filter((path) => /\.(ts|tsx)$/.test(path) && !/\.test\.tsx?$/.test(path))
    .map((path) => `src/${path}`);
  const offenders = [...sources, "mobile/rider-app/capacitor.config.ts"].filter((path) =>
    /(?:\/\/|@)whatsorder\.app/i.test(readFileSync(root + path, "utf8"))
  );
  expect(offenders).toEqual([]);
});

it("points the rider app at our live site", () => {
  expect(readFileSync(`${root}mobile/rider-app/capacitor.config.ts`, "utf8")).toContain(
    `"${PRODUCTION_APP_URL}/rider-app"`
  );
});
