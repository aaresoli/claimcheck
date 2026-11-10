import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { e2eStudyDir } from "./paths";

let studyId: string;
const studyDir = e2eStudyDir;
test.beforeEach(() => {
  studyId = randomUUID();
  mkdirSync(studyDir, { recursive: true });
  writeFileSync(
    path.join(studyDir, `${studyId}.json`),
    JSON.stringify({
      version: 2,
      id: studyId,
      participantIndex: 9999,
      participantCode: "E2E",
      block: 2499,
      consentAt: new Date().toISOString(),
      assignments: [{ emailId: "HV-01", set: "holdout-v2", condition: "manual", order: 1, block: 2499 }],
      responses: [],
    }),
  );
});
test.afterEach(() => rmSync(path.join(studyDir, `${studyId}.json`), { force: true }));

test("manual study shows a printable source packet, timer and CSV export", async ({ page, request }) => {
  await page.goto(`/evaluate/study?session=${studyId}`);
  await expect(page.getByRole("heading", { name: "Source packet" })).toBeVisible();
  await expect(page.getByRole("timer", { name: "Review timer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Print source packet" })).toBeVisible();
  await page.getByLabel("Problem phrase").fill("breakfast is included");
  await page.getByRole("button", { name: "Add mark" }).click();
  await page.getByLabel("Decision note").fill("Registry exception applies");
  await page.getByRole("button", { name: "Record decision" }).click();
  await expect(page.getByRole("heading", { name: "Study complete" })).toBeVisible();
  const response = await request.get("/api/study?format=csv");
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("text/csv");
  expect(await response.text()).toContain(studyId);
});
