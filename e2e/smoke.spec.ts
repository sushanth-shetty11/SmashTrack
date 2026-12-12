import { expect, test } from "@playwright/test";
import { addPlayer, createTestUser, expectNoHorizontalOverflow, nav, signIn } from "./support";

// Console noise from `next dev` / the service worker that is not an app defect.
const IGNORED_CONSOLE = [/fetching the script/i, /instant UI/i, /Could not validate `instant`/i, /Download the React DevTools/i];

test("main screens fit a 390px phone and raise no errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !IGNORED_CONSOLE.some((pattern) => pattern.test(message.text()))) {
      problems.push(`console: ${message.text()}`);
    }
  });

  await signIn(page, await createTestUser());
  await expectNoHorizontalOverflow(page, "Sessions");

  await nav(page, "Players").click();
  await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "Players");

  await nav(page, "Settle").click();
  await expectNoHorizontalOverflow(page, "Settle");

  expect(problems).toEqual([]);
});

test("a player added while offline is kept, stored, and synced after reload", async ({ page, context }) => {
  await signIn(page, await createTestUser());
  await nav(page, "Players").click();

  // Block the API without flipping navigator.onLine, like a flaky connection.
  await context.route("**/api/**", (route) => route.abort("failed"));
  await addPlayer(page, "Offline Olivia");

  await expect(page.locator("strong", { hasText: "Offline Olivia" })).toBeVisible();
  await expect(page.getByText(/changes are saved and will sync/i).first()).toBeVisible();
  const queued = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("smashtrack:sync-queue:")),
  );
  expect(queued).toHaveLength(1);

  // Back online, reload: the stored request replays and the queue empties.
  await context.unroute("**/api/**");
  await page.reload();
  await expect.poll(() => page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("smashtrack:sync-queue:")).length,
  )).toBe(0);

  // The server really has the player (not just local state).
  await page.reload();
  await nav(page, "Players").click();
  await expect(page.locator("strong", { hasText: "Offline Olivia" })).toBeVisible();
});
