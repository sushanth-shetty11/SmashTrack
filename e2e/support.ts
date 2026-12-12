import { expect, type Page } from "@playwright/test";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export type TestUser = { email: string; password: string };

/** Create a throwaway user on the local Supabase stack (email confirmation is off locally). */
export async function createTestUser(): Promise<TestUser> {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set for e2e tests.");
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(supabaseUrl)) {
    throw new Error(`Refusing to create e2e users on a non-local Supabase: ${supabaseUrl}`);
  }
  const user = {
    email: `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`,
    password: `E2e-${Math.random().toString(36).slice(2, 12)}-Aa1`,
  };
  const response = await fetch(`${supabaseUrl}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(user),
  });
  if (!response.ok) throw new Error(`Could not create e2e user: ${response.status} ${await response.text()}`);
  return user;
}

export async function signIn(page: Page, user: TestUser) {
  // The `next dev` badge floats over the bottom nav; it does not exist in production builds.
  await page.context().addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(style);
    });
  });
  await page.goto("/");
  await page.getByPlaceholder("you@example.com").fill(user.email);
  await page.getByPlaceholder("At least 6 characters").fill(user.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sessions" })).toBeVisible();
}

export function nav(page: Page, label: "Sessions" | "Players" | "Settle") {
  return page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: label });
}

export async function addPlayer(page: Page, name: string) {
  await page.getByRole("button", { name: "Add player" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Type a name").fill(name);
  await dialog.getByRole("button", { name: "Add player" }).click();
  await expect(dialog).toBeHidden();
}

/** Fail on horizontal overflow: the SPEC requires scrollWidth <= innerWidth at 390px. */
export async function expectNoHorizontalOverflow(page: Page, where: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `horizontal overflow on ${where}`).toBeLessThanOrEqual(innerWidth);
}
