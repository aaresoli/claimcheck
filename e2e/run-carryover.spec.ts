import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { e2eRuntimeDir, e2eStudyDir } from "./paths";

// Nothing from one run, or from an earlier version of the email, may show up on the next one.

test.beforeEach(async ({ page }) => {
  rmSync(e2eRuntimeDir, { recursive: true, force: true });
  await page.goto("/review");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto("/review");
});

const summary = (page: Page) => page.getByLabel("Verdict summary");
const steps = (page: Page) => page.getByRole("navigation", { name: "Review steps" });

async function draftAndCheck(page: Page, scenario: RegExp) {
  await page.getByRole("button", { name: scenario }).click();
  await page.getByRole("button", { name: "Draft the email" }).click();
  await page.getByRole("button", { name: "Check every claim" }).click();
  await expect(summary(page)).toBeVisible();
}

async function actAsBrandReviewer(page: Page) {
  const act = page.getByRole("button", { name: /Act as Brand marketing reviewer/i });
  if (await act.isVisible()) await act.click();
  await expect(page.getByRole("button", { name: /Acting as:.*Brand marketing reviewer/ })).toBeVisible();
}

test("an override sent for co-sign does not lock approval in the next run", async ({ page }) => {
  await draftAndCheck(page, /W elite perks: same email, two audiences/);
  await page.getByRole("button", { name: "Continue to approval" }).click();
  await actAsBrandReviewer(page);
  await page.getByLabel("Override with written justification").check();
  await page.locator("#justification").fill("Approved by Brand VP exception for local marketing pilot.");
  await page.getByRole("button", { name: "Approve with override" }).click();
  await expect(page.getByText("Sent for co-sign: a second reviewer must confirm the override in the review queue")).toBeVisible();

  await page.getByRole("button", { name: "Start over" }).click();
  await draftAndCheck(page, /W holiday weekend — clean/);
  await expect(summary(page)).toContainText(/0\s*escalate/i);
  await page.getByRole("button", { name: "Continue to approval" }).click();
  await expect(page.getByText(/Sent for co-sign/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approve for send" })).toBeEnabled();
});

test("an approval stops showing once the email is edited, and the new text can be approved again", async ({ page }) => {
  await draftAndCheck(page, /W holiday weekend — clean/);
  await page.getByRole("button", { name: "Continue to approval" }).click();
  await actAsBrandReviewer(page);
  await page.getByRole("button", { name: "Approve for send" }).click();
  await expect(page.getByText(/Approved for send by/).first()).toBeVisible();

  await steps(page).getByRole("button", { name: /Draft/ }).click();
  const body = page.getByLabel("Body");
  await body.fill(`${await body.inputValue()}\nEnjoy free valet parking for every guest.`);
  await steps(page).getByRole("button", { name: /Approve/ }).click();
  await expect(page.getByText(/Approved for send by/)).toHaveCount(0);
  await expect(page.getByText(/Changed after approval\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve for send" })).toBeDisabled(); // stale until re-checked

  // Undo the edit: the approval covers this exact text again.
  await steps(page).getByRole("button", { name: /Draft/ }).click();
  await body.fill((await body.inputValue()).replace("\nEnjoy free valet parking for every guest.", ""));
  await steps(page).getByRole("button", { name: /Approve/ }).click();
  await expect(page.getByText(/Approved for send by/).first()).toBeVisible();
});

test("the 'applied safe fixes' summary does not carry into the next run", async ({ page }) => {
  await draftAndCheck(page, /W November rooms — destination fee missing/);
  await page.getByRole("button", { name: /Apply all safe fixes/ }).click();
  await expect(page.getByText(/Applied safe fix/).first()).toBeVisible();

  await page.getByRole("button", { name: "Start over" }).click();
  await draftAndCheck(page, /W holiday weekend — clean/);
  await expect(page.getByText(/Applied safe fix/)).toHaveCount(0);
});

test("a franchise submission banner does not follow the reviewer to another scenario", async ({ page }) => {
  await page.getByRole("button", { name: /December rates not set/ }).click();
  await page.getByRole("button", { name: /Act as Property marketer/i }).click();
  await page.getByRole("button", { name: "Draft the email" }).click();
  await page.getByRole("button", { name: "Check every claim" }).click();
  await expect(summary(page)).toBeVisible();
  await page.getByRole("button", { name: "Continue to approval" }).click();
  await page.getByRole("button", { name: "Submit for brand review" }).click();
  await expect(page.getByText("Franchise submission Rev 1 (Pending)")).toBeVisible();

  await steps(page).getByRole("button", { name: /Campaign/ }).click();
  await expect(page.getByRole("button", { name: "Start over" })).toHaveCount(0); // Step 1
  await page.getByRole("button", { name: /Courtyard Airport: Park, Sleep & Fly/ }).click();
  await expect(page.getByRole("button", { name: "Start over" })).toBeVisible(); // Step 2 of the new scenario
  await expect(page.getByText("Franchise submission Rev 1 (Pending)")).toHaveCount(0);
});

test("back from the owner inbox, the results and the sources reflect the owner's approval", async ({ page }) => {
  await page.getByRole("button", { name: /December rates not set/ }).click();
  await page.getByRole("button", { name: /Act as Property marketer/i }).click();
  const heading = page.getByText(/In-scope approved sources \(\d+\)/);
  await expect(heading).toBeVisible();
  const before = Number((await heading.textContent())!.match(/\((\d+)\)/)![1]);
  await page.getByRole("button", { name: "Draft the email" }).click();
  await page.getByRole("button", { name: "Check every claim" }).click();
  await expect(summary(page)).toContainText(/2\s*clarify/i);
  await page.getByRole("button", { name: "Request clarification" }).first().click();
  await page.getByRole("button", { name: "Send to owner inbox" }).click();
  await expect(page.getByText("Clarification sent").first()).toBeVisible();

  await page.goto("/inbox");
  await page.getByRole("button", { name: /Act as Owner.s Revenue Manager/i }).first().click();
  await page.getByRole("button", { name: "Approve draft source & resolve" }).click();
  await page.getByRole("link", { name: /Back to the review to re-check/ }).click();

  // No Re-check click: the unchanged text is checked again against the registry as it is now.
  await expect(summary(page)).toContainText(/0\s*clarify/i);
  await expect(summary(page)).toContainText(/0\s*escalate/i);
  await steps(page).getByRole("button", { name: /Sources/ }).click();
  await expect(page.getByText(`In-scope approved sources (${before + 1})`)).toBeVisible();
});

test.describe("human study", () => {
  const ids: string[] = [];
  const session = () => {
    const id = randomUUID();
    ids.push(id);
    mkdirSync(e2eStudyDir, { recursive: true });
    writeFileSync(
      path.join(e2eStudyDir, `${id}.json`),
      JSON.stringify({
        version: 2,
        id,
        participantIndex: 9998,
        participantCode: "REUSED",
        block: 2499,
        consentAt: new Date().toISOString(),
        assignments: [{ emailId: "HV-01", set: "holdout-v2", condition: "manual", order: 1, block: 2499 }],
        responses: [],
      }),
    );
    return id;
  };
  test.afterEach(() => {
    for (const id of ids.splice(0)) rmSync(path.join(e2eStudyDir, `${id}.json`), { force: true });
  });

  test("a new session with a reused participant code starts with empty answers", async ({ page }) => {
    const first = session();
    await page.goto(`/evaluate/study?session=${first}`);
    await page.getByLabel("Decision note").fill("Left unfinished in the first session");
    await expect.poll(() => page.evaluate(() => Object.values(localStorage).some((v) => v.includes("Left unfinished")))).toBe(true);

    const second = session();
    await page.goto(`/evaluate/study?session=${second}`);
    await expect(page.getByLabel("Decision note")).toHaveValue("");
    await page.goto(`/evaluate/study?session=${first}`);
    await expect(page.getByLabel("Decision note")).toHaveValue("Left unfinished in the first session");
  });
});
