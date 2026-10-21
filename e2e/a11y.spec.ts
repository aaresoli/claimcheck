import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Automated accessibility pass (WCAG 2.1 A/AA rules) on every page and on the review check step. */
const ROUTES = ["/", "/review", "/sources", "/inbox", "/evaluate", "/evaluate?set=holdout", "/evaluate?set=holdout-b", "/evaluate?set=v2", "/evaluate?set=holdout-v2", "/evaluate/blind?seed=7", "/evaluate/rubric", "/how-it-works", "/why", "/brand", "/data-sources"];

for (const route of ROUTES) {
  test(`no serious accessibility violations: ${route}`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  });
}

test("no serious accessibility violations: review check step", async ({ page }) => {
  await page.goto("/review");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/review");
  await page.getByRole("button", { name: /W pool party — perk not offered/ }).click();
  await page.getByRole("button", { name: "Draft the email →" }).click();
  await page.getByRole("button", { name: "Check every claim →" }).click();
  await expect(page.getByLabel("Verdict summary")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
});
