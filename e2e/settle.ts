import type { Page } from "@playwright/test";

/**
 * Wait for colour fades to end. A control that was just clicked or enabled fades to its new colours, and axe reads whatever
 * colour is on screen, so a scan during the fade reports a contrast problem that nobody sees.
 */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished));
  });
}
