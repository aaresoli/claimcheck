import { rmSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  rmSync(path.join(process.cwd(), ".runtime"), { recursive: true, force: true });
  await page.goto("/review");
  await page.evaluate(() => localStorage.clear());
});

const summary = (page: Page) => page.getByLabel("Verdict summary");

test("audience sweep card allows switching to an eligible segment so perks pass", async ({ page }) => {
  // 1. Load the W elite-perks scene
  await page.getByRole("group", { name: /Demo path/ }).getByRole("button", { name: /W elite perks: same email, two audiences/i }).click();
  await page.getByRole("button", { name: "Draft the email →" }).click();

  // 2. Check it
  await page.getByRole("button", { name: "Check every claim →" }).click();

  // With members audience, the Gold-level upgrade and late-checkout claims escalate
  await expect(summary(page)).toContainText(/[1-9]\d*\s*escalate/i);

  // 3. Open the audience card
  const card = page.locator("#audience-sweep-card");
  await page.locator("summary", { hasText: "Who can receive this email?" }).click();
  await expect(card.getByRole("table", { name: /Audience eligibility by segment/i })).toBeVisible();

  // 4. Click "Use this segment" on Gold
  const goldRow = card.getByRole("row").filter({ has: page.getByRole("cell", { name: /^Gold Elite/i }) });
  await expect(goldRow).toContainText("Safe");
  await goldRow.getByRole("button", { name: "Use this segment" }).click();

  // The check goes stale
  await expect(page.getByText(/Stale: re-check needed/i)).toBeVisible();

  // 5. Re-check
  await page.getByRole("button", { name: "Re-check now" }).click();

  // 6. See the perks pass
  await expect(summary(page)).toContainText(/0\s*clarify.*0\s*escalate/i);
});
