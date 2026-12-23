import { expect, test, type Page } from "@playwright/test";

/** The time desk: the checker runs in the browser tab, so these specs drive it without any demo state. */
const says = (page: Page) => page.locator("[aria-live=polite]").first();
const sendDate = (page: Page) => page.getByRole("slider", { name: "Send date" });
const ready = (page: Page) => expect(page.getByText(/claims? checked against \d+ records/)).toBeVisible();

test("the front page's email turns from wrong to right on the day its headline names", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await expect(says(page)).toHaveText("9 of 11 claims can’t go out on Tue, Nov 24.");
  await page.getByRole("button", { name: "Move the send date to Fri, Nov 27" }).click();
  await expect(says(page)).toHaveText("All 11 claims hold on Fri, Nov 27.");
  await expect(sendDate(page)).toHaveAttribute("aria-valuetext", "Friday, Nov 27, 2026");
  await expect(page.getByText("They hold from Nov 27 to Dec 1.")).toBeVisible();
});

test("the send date moves by keyboard and by dragging, and stops when booking closes", async ({ page }) => {
  await page.goto("/desk");
  await ready(page);
  await sendDate(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await expect(says(page)).toHaveText("All 11 claims hold on Fri, Nov 27.");
  await page.keyboard.press("ArrowLeft");
  await expect(says(page)).toHaveText("9 of 11 claims can’t go out on Thu, Nov 26.");
  await page.keyboard.press("End");
  await expect(sendDate(page)).toHaveAttribute("aria-valuetext", /Tuesday, Dec 1, 2026/);

  const box = (await sendDate(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 220, box.y + 10, { steps: 12 });
  await page.mouse.up();
  await expect(says(page)).toContainText("9 of 11 claims can’t go out");
});

test("editing is checked as it is typed, in the page: nothing goes over the network", async ({ page }) => {
  await page.goto("/desk");
  await ready(page);
  await page.waitForLoadState("networkidle");
  expect(page.workers().length).toBeGreaterThan(0);
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));

  const body = page.getByRole("textbox", { name: "Body" });
  await body.click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.type("Wonderful King rooms are $199 per night. ");
  await expect(page.getByRole("button", { name: /\$199 per night/ })).toBeVisible();
  await page.getByRole("button", { name: /\$199 per night/ }).click();
  await expect(page.getByRole("region", { name: "The selected claim" })).toContainText("$199 per night");
  await page.getByRole("button", { name: "Put the original back" }).click();
  await expect(says(page)).toHaveText("9 of 11 claims can’t go out on Tue, Nov 24.");
  expect(requests).toEqual([]);
});

test("a suggested fix, a withdrawn record and an amount change each change the verdicts", async ({ page }) => {
  await page.goto("/desk");
  await ready(page);
  await page.getByLabel("Email", { exact: true }).selectOption({ label: "W elite perks: same email, two audiences" });
  await expect(says(page)).toContainText("3 of 6 claims can’t go out");
  await expect(page.getByText("No send date fixes them")).toBeVisible();

  // The same email to the audience the perks are for.
  await page.getByLabel("Sent to").selectOption({ label: "Gold Elite and above" });
  await expect(says(page)).toContainText("All 6 claims hold");
  await page.getByLabel("Sent to").selectOption({ label: "Marriott Bonvoy members" });
  await expect(says(page)).toContainText("3 of 6 claims can’t go out");
  await page.getByRole("button", { name: /Escalate: room upgrade/ }).click();
  await page.getByRole("button", { name: "Use the approved wording" }).click();
  await expect(page.getByRole("textbox", { name: "Body" })).toHaveValue(/room upgrade for Gold Elite members and above/);
  // One qualifier limits the whole sentence, so the perk beside it passes too.
  await expect(says(page)).toContainText("All 6 claims hold");

  await page.getByRole("button", { name: /\$289 per night/ }).click();
  await page.getByLabel("Approved amount").first().fill("319");
  await expect(page.getByText(/Trying out 1 change/)).toBeVisible();
  await expect(page.getByRole("button", { name: /(Escalate|Clarify): \$289 per night/ })).toBeVisible();
  await page.getByRole("button", { name: "Undo it" }).click();
  await expect(page.getByRole("button", { name: /Pass: \$289 per night/ })).toBeVisible();
  await page.getByRole("button", { name: "Withdraw it" }).first().click();
  await expect(page.getByRole("button", { name: /(Escalate|Clarify): \$289 per night/ })).toBeVisible();
});

test("true claims are not enough: the desk says what the email itself still lacks", async ({ page }) => {
  await page.goto("/desk");
  await ready(page);
  await page.getByLabel("Email", { exact: true }).selectOption({ label: "Franchise template without an opt-out" });
  await expect(says(page)).toHaveText("All 9 claims hold on Tue, Oct 20, but the email isn’t ready.");
  await expect(page.getByRole("listitem").filter({ hasText: /missing\./ })).toHaveCount(1);
  await page.getByLabel("Email", { exact: true }).selectOption({ label: "Ambassador-only perk without segment" });
  await expect(page.getByText("Audience: not set.")).toBeVisible();
  await page.getByLabel("Sent to").selectOption({ label: "Marriott Bonvoy members" });
  // The sentence limits the perk itself, so once an audience is set nothing is left open.
  await expect(page.getByText("Audience: not set.")).toHaveCount(0);
  await expect(says(page)).toHaveText("All 3 claims hold on Tue, Nov 10.");
});

test("a desk travels in its link, and the map moves the campaign to dates that work", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/desk");
  await ready(page);
  await page.getByRole("textbox", { name: "Subject" }).fill("Our sale: 30% off winter");
  await sendDate(page).focus();
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("button", { name: "Copy a link to this desk" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const other = await context.newPage();
  await other.goto(link);
  await expect(other.getByRole("textbox", { name: "Subject" })).toHaveValue("Our sale: 30% off winter");
  await expect(sendDate(other)).toHaveAttribute("aria-valuetext", /Monday, Nov 23, 2026/);

  await other.getByRole("button", { name: "Map every send and stay date" }).click();
  await other.getByRole("button", { name: "Move to those dates" }).click();
  await expect(says(other)).toContainText("hold on Fri, Nov 27.");
  await expect(other.getByText("The dates you have now work.")).toBeVisible();
});

test("the front page hands its email, as edited, to the full desk", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByRole("textbox", { name: "Subject" }).fill("Black Friday Flash Sale, edited");
  await page.getByRole("button", { name: "Open this email on the full desk" }).click();
  await expect(page).toHaveURL(/\/desk#desk=/);
  await expect(page.getByRole("textbox", { name: "Subject" })).toHaveValue("Black Friday Flash Sale, edited");
});

test("a blank desk says what to do, and a damaged link is ignored", async ({ page }) => {
  await page.goto("/desk#desk=not-a-desk");
  await ready(page);
  await expect(says(page)).toHaveText("9 of 11 claims can’t go out on Tue, Nov 24.");
  await page.getByLabel("Email", { exact: true }).selectOption({ label: "Start with a blank email" });
  await expect(says(page)).toContainText("No claims yet.");
  await page.getByRole("textbox", { name: "Body" }).fill("The rooftop pool is open all year.");
  await expect(says(page)).toContainText("The one claim holds on");
});

test("the desk fits a phone, and its strips can be read as a table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByText("Show the strips as a table").click();
  await expect(page.getByRole("row", { name: /rooftop pool/ })).toContainText("passes");
});
