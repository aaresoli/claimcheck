import path from "node:path";
import { expect, test } from "@playwright/test";

/** /model: reached from the evaluation page, honest about what failed, readable on a phone. */
const shots = process.env.CLAIMCHECK_SHOTS;

test("the evaluation page links to the model card, which shows its failed first round and its second", async ({ page }) => {
  await page.goto("/evaluate");
  await page.getByRole("main").getByRole("link", { name: "its own page" }).click();
  await expect(page).toHaveURL(/\/model$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What fine-tuning did for source linking");
  await expect(page.getByRole("heading", { name: "Round 1: answers without reasoning" })).toBeVisible();
  await expect(page.getByText("Change −29.1 points, 95% range −33.8 to −24.1.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Round 2: short worked steps, then the answer" })).toBeVisible();
  await expect(page.getByText("Change +1.8 points, 95% range +0.6 to +3.3.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Whole checker scores by model" })).toBeVisible();
  if (shots) await page.screenshot({ path: path.join(shots, "09-model-card.png"), fullPage: true });
});

test("the model card fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/model");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: path.join(shots, "10-model-card-phone.png"), fullPage: true });
});
