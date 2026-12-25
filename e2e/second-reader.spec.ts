import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { e2eFakeModelPort, e2eLlmBaseURL, e2eLlmRuntimeDir } from "./paths";
import { settle } from "./settle";

/**
 * The second reader's questions in the review, on the app instance whose model is the fake server in e2e/fake-vllm.ts.
 * CLAIMCHECK_SHOTS names a folder for screenshots; unset, none are taken.
 */
test.use({ baseURL: e2eLlmBaseURL });

const shots = process.env.CLAIMCHECK_SHOTS;
async function shot(page: Page, name: string, fullPage = false) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage, animations: "disabled" });
}

const fakeModel = `http://127.0.0.1:${e2eFakeModelPort}`;

test.beforeEach(async ({ page, request }) => {
  await request.get(`${fakeModel}/up`);
  rmSync(e2eLlmRuntimeDir, { recursive: true, force: true });
  await page.goto("/review");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/review");
});

async function checkScenario(page: Page, name: RegExp) {
  await page.getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Draft the email" }).click();
  await page.getByRole("button", { name: "Check every claim" }).click();
  await expect(page.getByLabel("Verdict summary")).toBeVisible();
}
const panel = (page: Page) => page.getByRole("region", { name: "Second reader" });
const axe = async (page: Page) => {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
};

test("a clean email: the question changes no result, blocks approval, and a reason settles it", async ({ page }) => {
  await checkScenario(page, /W holiday weekend — clean/);
  // Every claim still passes; the question stands beside them.
  await expect(page.getByLabel("Verdict summary")).toContainText(/0\s*clarify.*0\s*escalate/);
  await expect(page.getByTestId("second-reader-count")).toContainText(/1\s*question/);
  await expect(panel(page)).toContainText("It can't change a result.");
  await expect(panel(page).getByTestId("second-reader-question")).toContainText("Record may not apply on these dates");
  expect(await axe(page)).toEqual([]);

  await page.getByRole("button", { name: "Continue to approval" }).click();
  await page.getByRole("button", { name: /Act as Brand marketing reviewer/i }).click();
  await expect(page.getByText(/1 second-reader question unanswered, so approval/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve for send" })).toBeDisabled();
  await shot(page, "05-approval-locked-by-question");
  await page.getByRole("button", { name: "Back to check" }).click();

  await panel(page).getByRole("button", { name: /Dismiss with a reason/ }).click();
  const reason = panel(page).getByLabel("Why is this text right as it is?");
  await expect(reason).toBeFocused();
  await expect(panel(page).getByRole("button", { name: "Dismiss question" })).toBeDisabled();
  await reason.fill("The promotion covers stays through January 10, so every stay in this email earns it.");
  await panel(page).scrollIntoViewIfNeeded();
  await shot(page, "03-dismiss-form");
  expect(await axe(page)).toEqual([]);
  await panel(page).getByRole("button", { name: "Dismiss question" }).click();
  await expect(panel(page).getByRole("status")).toHaveText("Question dismissed, no questions left.");
  await expect(page.getByRole("heading", { name: "Second reader" })).toBeFocused();
  await expect(page.getByTestId("second-reader-count")).toContainText(/0\s*questions/);
  await shot(page, "04-dismissed");

  await page.getByRole("button", { name: "Continue to approval" }).click();
  await expect(page.getByTestId("dismissed-questions")).toContainText("Approving accepts this reason");
  await shot(page, "06-approval-with-dismissal");
  await page.getByRole("button", { name: "Approve for send" }).click();
  await expect(page.getByText(/Approved for send by/)).toBeVisible();

  // The reason is in the printable audit record and in the activity log.
  const printable = await page.getByRole("link", { name: /Printable audit/ }).getAttribute("href");
  await page.goto(printable!);
  await expect(page.getByRole("region", { name: "5. Second Reader (AI Opinion)" })).toContainText("The promotion covers stays through January 10");
  await page.locator("#sec-second-reader").scrollIntoViewIfNeeded();
  await shot(page, "07-audit-record");
  await page.goto("/inbox");
  await expect(page.getByText(/dismissed a second-reader question/).first()).toBeVisible();
});

test("an email with mistakes: it agrees on flagged claims, asks about others, and can be reopened", async ({ page }) => {
  await checkScenario(page, /W pool party — perk not offered/);
  await expect(page.getByLabel("Verdict summary")).toContainText(/1\s*clarify.*1\s*escalate/);
  await expect(panel(page).getByTestId("second-reader-question")).toHaveCount(3);
  await expect(panel(page)).toContainText("agreed with the check on 2 flagged statements");
  const flagged = page.getByRole("listitem").filter({ hasText: "free valet parking" }).first();
  await expect(flagged.getByTestId("second-reader-badge")).toHaveText("Second reader agrees");
  await shot(page, "01-check-step");
  await shot(page, "02-check-step-full", true);

  const first = panel(page).getByTestId("second-reader-question").first();
  await first.getByRole("button", { name: /Show the claim/ }).click();
  await expect(page.getByTestId("second-reader-badge").filter({ hasText: "Second reader asks" }).first()).toBeVisible();

  await first.getByRole("button", { name: /Dismiss with a reason/ }).click();
  await panel(page).getByLabel("Why is this text right as it is?").fill("The sessions start on November 7, the first Saturday.");
  await panel(page).getByRole("button", { name: "Dismiss question" }).click();
  await expect(page.getByTestId("second-reader-count")).toContainText(/2\s*questions/);
  // A re-check doesn't ask the answered question again.
  await page.getByRole("button", { name: "Re-check" }).click();
  await expect(page.getByTestId("second-reader-count")).toContainText(/2\s*questions/);
  await panel(page).getByRole("button", { name: /^Reopen/ }).click();
  await expect(panel(page).getByRole("status")).toHaveText("Question reopened, 3 questions left.");
  await expect(page.getByTestId("second-reader-count")).toContainText(/3\s*questions/);
});

test("the server goes down: the question asked before still blocks, and the screen says where it is from", async ({ page, request }) => {
  await checkScenario(page, /W holiday weekend — clean/);
  await expect(page.getByTestId("second-reader-count")).toContainText(/1\s*question/);
  await request.get(`${fakeModel}/down`);
  await page.getByRole("button", { name: "Re-check" }).click();
  await expect(panel(page).getByTestId("second-reader-unanswered")).toContainText("It didn't read the email at this check.");
  await expect(page.getByTestId("second-reader-count")).toContainText(/1\s*question/);
  await expect(page.getByText(/The question from the last check of this text still stands/)).toBeVisible();
  await panel(page).scrollIntoViewIfNeeded();
  await shot(page, "11-server-down-question-kept");
  expect(await axe(page)).toEqual([]);
});

test("after an edit elsewhere an answered question is open again, with the old reason ready to confirm", async ({ page }) => {
  await checkScenario(page, /W holiday weekend — clean/);
  const why = "The promotion covers stays through January 10.";
  await panel(page).getByRole("button", { name: /Dismiss with a reason/ }).click();
  await panel(page).getByLabel("Why is this text right as it is?").fill(why);
  await panel(page).getByRole("button", { name: "Dismiss question" }).click();
  await expect(page.getByTestId("second-reader-count")).toContainText(/0\s*questions/);

  await page.getByRole("button", { name: "Edit draft" }).first().click();
  await page.getByLabel("Subject").fill("A holiday weekend at W Riverton");
  await page.getByRole("button", { name: "Check every claim" }).click();
  await expect(page.getByTestId("second-reader-count")).toContainText(/1\s*question/);
  await expect(panel(page).getByTestId("earlier-answer")).toContainText(why);
  await panel(page).getByRole("button", { name: /Dismiss with a reason/ }).click();
  await expect(panel(page).getByLabel("Why is this text right as it is?")).toHaveValue(why);
  await panel(page).scrollIntoViewIfNeeded();
  await shot(page, "12-reopened-with-old-reason");
  expect(await axe(page)).toEqual([]);
  await panel(page).getByRole("button", { name: "Dismiss question" }).click();
  await expect(page.getByTestId("second-reader-count")).toContainText(/0\s*questions/);
});

test("the co-signer sees the questions nobody answered", async ({ page }) => {
  await checkScenario(page, /W pool party — perk not offered/);
  await page.getByRole("button", { name: "Continue to approval" }).click();
  await page.getByRole("button", { name: /Act as Brand marketing reviewer/i }).click();
  await page.getByLabel("Override with written justification").check();
  await page.locator("#justification").fill("The general manager confirmed both by phone today.");
  await page.getByRole("button", { name: "Approve with override" }).click();
  await expect(page.getByText("Sent for co-sign: a second reviewer must confirm the override in the review queue")).toBeVisible();
  await page.getByRole("button", { name: /Acting as:/ }).click();
  await page.getByRole("button", { name: "Brand marketing lead" }).click();
  await expect(page.getByRole("button", { name: /Acting as:.*Brand marketing lead/ })).toBeVisible();
  await page.goto("/queue");
  await expect(page.getByTestId("override-open-questions").getByRole("listitem")).toHaveCount(3);
  await shot(page, "13-co-sign-open-questions", true);
  expect(await axe(page)).toEqual([]);
});

test("on a phone nothing overflows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await checkScenario(page, /W pool party — perk not offered/);
  await panel(page).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await shot(page, "08-phone");
});
