import { expect, test } from "@playwright/test";

/** The overview's scorecard of the five committed targets (lib/eval/targets.ts); the e2e study folder is empty. */
test("overview lists the five committed targets, each with an honest status", async ({ page }) => {
  await page.goto("/");
  const heading = page.getByRole("heading", { name: "The five targets the team committed to" });
  await expect(heading).toBeVisible();
  const items = heading.locator("xpath=..").getByRole("listitem");
  await expect(items).toHaveCount(5);
  await expect(items.filter({ hasText: "Planted mistakes caught" })).toContainText("Not shown to be met");
  await expect(items.filter({ hasText: "Planted mistakes caught" })).toContainText("84.3% rules only");
  await expect(items.filter({ hasText: "Results showing source and owner" })).toContainText("Met");
  for (const label of ["Reviewers tell W from Courtyard", "Time to review one email", "Reviewer usefulness rating"]) {
    await expect(items.filter({ hasText: label })).toContainText("Not measured yet");
  }
});
