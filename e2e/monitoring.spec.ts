import { rmSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("approve an email, view valid-until on /approved, and run monitoring", async ({ page }) => {
  rmSync(path.join(process.cwd(), ".runtime"), { recursive: true, force: true });
  await page.goto("/review");
  await page.evaluate(() => localStorage.clear());

  // Step 1: Pick clean demo scene and proceed through check
  await page.getByRole("button", { name: /W holiday weekend — clean/ }).click();
  await page.getByRole("button", { name: "Draft the email →" }).click();
  await page.getByRole("button", { name: "Check every claim →" }).click();

  // Step 2: Go to approval step and approve as reviewer
  await page.getByRole("button", { name: "Approval →" }).click();
  await page.getByRole("button", { name: /Act as Brand marketing reviewer/i }).click();
  await page.getByRole("button", { name: "Approve for send" }).click();

  // Verify approval outcome shows valid-until in review workspace
  await expect(page.getByText(/Approval valid until/i)).toBeVisible();
  await expect(page.getByText(/Dec 15, 2026/).first()).toBeVisible();

  // Step 3: Open /approved and verify valid-until date is visible
  await page.goto("/approved");
  await expect(page.getByText(/Valid until/i).first()).toBeVisible();
  await expect(page.getByText(/Dec 15, 2026/).first()).toBeVisible();

  // Step 4: Click "Run monitoring now" and see the run recorded
  await page.getByRole("button", { name: "Run monitoring now" }).click();
  await expect(page.getByText(/Last monitoring run:/)).toBeVisible();
});
